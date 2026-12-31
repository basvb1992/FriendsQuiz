using System.Globalization;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record SupportState(string Owner, string Status, DateTimeOffset? OpenedUtc, string? OpenedBy, string? OpenedVia);
internal sealed record SupportAuditRow(DateTimeOffset OccurredUtc, Guid QuizId, string Owner, string Account, string Title,
    string Action, string Via, string Actor);

// One quiz in the support queue, as the administrator sees it: setup facts and work state, never players or results.
internal sealed record SupportItem(Guid Id, string Owner, string OwnerName, string Title, string Language, bool Draft, int Rounds,
    int Questions, bool Complete, DateTimeOffset UpdatedUtc, DateTimeOffset? SharedUtc, string? Note, DateTimeOffset? OpenedUtc,
    bool OpenedByMe, DateTimeOffset? EditedUtc, string Status, ChatSummary? Chat = null);
internal sealed record SupportQuiz(string Owner, string OwnerName, string Status, SavedQuiz Saved);
internal sealed record SupportEvent(DateTimeOffset OccurredUtc, string Action, string Title, string Account, string Via, bool ByMe);
// What the quizmaster may see about administrators' visits: when, never who.
internal sealed record AdminHelpActivity(bool Enabled, string? Note, DateTimeOffset? SinceUtc, DateTimeOffset? EditedUtc,
    DateTimeOffset? OpenedUtc);

// The work state per quiz that administrators may help with, plus a trail of what they did. Only ids, titles, account names and
// timestamps are kept here, never quiz content. Whether an administrator can open a quiz is decided by the flag on the quiz
// itself (see QuizStore), never by these rows.
internal sealed class SupportStore(TableClient table)
{
    public const string Open = "open";
    public const string Done = "done";
    private const string StatePartition = "state";
    private const string AuditPartition = "audit";
    private static readonly TimeSpan SameVisit = TimeSpan.FromMinutes(10);

    public async Task<Dictionary<Guid, SupportState>> States(CancellationToken ct)
    {
        var states = new Dictionary<Guid, SupportState>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {StatePartition}"), cancellationToken: ct))
            if (Guid.TryParseExact(entity.RowKey, "N", out var id)) states[id] = ReadState(entity);
        return states;
    }

    public async Task<SupportState?> State(Guid id, CancellationToken ct)
    {
        var found = await table.GetEntityIfExistsAsync<TableEntity>(StatePartition, id.ToString("N"), cancellationToken: ct);
        return found.HasValue ? ReadState(found.Value!) : null;
    }

    // Written before an administrator gets to read the quiz, so a setup is never read without it showing in the trail. Opening the
    // same quiz through the same door again within a few minutes counts as one visit.
    public async Task Opened(Guid id, string owner, string account, string title, string actor, string via, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var current = await State(id, ct);
        if (current is { OpenedUtc: { } at, OpenedBy: { } visitor, OpenedVia: { } door } && visitor == actor && door == via &&
            now - at < SameVisit)
            return;
        await Append(id, owner, account, title, "opened", actor, via, now, ct);
        await Upsert(id, owner, entity =>
        {
            entity["LastOpenedUtc"] = now;
            entity["LastOpenedBy"] = actor;
            entity["LastOpenedVia"] = via;
        }, ct);
    }

    public Task Saved(Guid id, string owner, string account, string title, string actor, CancellationToken ct) =>
        Append(id, owner, account, title, "saved", actor, "editor", DateTimeOffset.UtcNow, ct);

    public async Task SetStatus(Guid id, string owner, string account, string title, string status, string actor, CancellationToken ct)
    {
        await Upsert(id, owner, entity => entity["Status"] = status, ct);
        await Append(id, owner, account, title, status == Done ? "done" : "reopened", actor, "editor", DateTimeOffset.UtcNow, ct);
    }

    // The quizmaster switching help on or off, so the trail also explains why a quiz appeared in or vanished from the queue.
    public Task Shared(Guid id, string owner, string account, string title, bool enabled, CancellationToken ct) =>
        Append(id, owner, account, title, enabled ? "granted" : "revoked", owner, "owner", DateTimeOffset.UtcNow, ct);

    public async Task Clear(Guid id, CancellationToken ct)
    {
        try { await table.DeleteEntityAsync(StatePartition, id.ToString("N"), ETag.All, ct); }
        catch (RequestFailedException error) when (error.Status == 404) { }
    }

    public async Task<SupportAuditRow[]> Recent(int count, CancellationToken ct)
    {
        var rows = new List<SupportAuditRow>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {AuditPartition}"), maxPerPage: count, cancellationToken: ct))
        {
            rows.Add(new(entity.GetDateTimeOffset("OccurredUtc") ?? DateTimeOffset.MinValue,
                Guid.TryParseExact(entity.GetString("QuizId"), "N", out var id) ? id : Guid.Empty,
                entity.GetString("Owner") ?? "", entity.GetString("Account") ?? "", entity.GetString("Title") ?? "",
                entity.GetString("Action") ?? "", entity.GetString("Via") ?? "", entity.GetString("Actor") ?? ""));
            if (rows.Count == count) break;
        }
        return [.. rows];
    }

    // Work states end with the account's access; the trail stays for the administrators.
    public Task ClearOwned(string owner, CancellationToken ct) => DeleteWhere(StatePartition, owner, ct);

    public async Task DeleteOwned(string owner, CancellationToken ct)
    {
        await DeleteWhere(StatePartition, owner, ct);
        await DeleteWhere(AuditPartition, owner, ct);
    }

    private async Task DeleteWhere(string partition, string owner, CancellationToken ct)
    {
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {partition} and Owner eq {owner}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, ETag.All, ct);
    }

    private Task Upsert(Guid id, string owner, Action<TableEntity> change, CancellationToken ct)
    {
        var entity = new TableEntity(StatePartition, id.ToString("N")) { ["Owner"] = owner };
        change(entity);
        return table.UpsertEntityAsync(entity, TableUpdateMode.Merge, ct);
    }

    private Task Append(Guid id, string owner, string account, string title, string action, string actor, string via,
        DateTimeOffset now, CancellationToken ct)
    {
        var reverseTicks = (DateTime.MaxValue.Ticks - now.UtcTicks).ToString("D19", CultureInfo.InvariantCulture);
        return table.AddEntityAsync(new TableEntity(AuditPartition, $"{reverseTicks}_{Guid.NewGuid():N}")
        {
            ["QuizId"] = id.ToString("N"), ["Owner"] = owner, ["Account"] = account,
            ["Title"] = title.Length > 70 ? title[..70] : title,
            ["Action"] = action, ["Actor"] = actor, ["Via"] = via, ["OccurredUtc"] = now,
        }, ct);
    }

    private static SupportState ReadState(TableEntity entity) => new(entity.GetString("Owner") ?? "",
        entity.GetString("Status") is Done ? Done : Open, entity.GetDateTimeOffset("LastOpenedUtc"),
        entity.GetString("LastOpenedBy"), entity.GetString("LastOpenedVia"));
}

// Everything an administrator can do with a quiz that its quizmaster shared with administrators. Each call checks the quizmaster's
// consent on the stored quiz itself, so unticking the switch ends access at once, also for someone who still has the editor open.
internal sealed class SupportDesk(HostAccountStore accounts, QuizStore quizzes, SupportStore support, SupportChatStore chats,
    ILogger<SupportDesk> logger)
{
    public async Task<SupportItem[]> List(string actor, CancellationToken ct)
    {
        var flaggedTask = quizzes.Flagged(ct);
        var directoryTask = accounts.Directory(ct);
        var statesTask = support.States(ct);
        var threadsTask = chats.Metas(ct);
        await Task.WhenAll(flaggedTask, directoryTask, statesTask, threadsTask);
        // Only accounts that can still sign in: help that was granted by a revoked account is not offered to anyone.
        var active = directoryTask.Result.Where(account => account.State == "active").ToDictionary(account => account.Owner);
        var states = statesTask.Result;
        var threads = threadsTask.Result;
        return [.. flaggedTask.Result.Where(item => active.ContainsKey(item.Owner))
            .Select(item => Describe(item.Saved, active[item.Owner].Name, active[item.Owner].DisplayName,
                states.GetValueOrDefault(item.Saved.Id), actor,
                threads.GetValueOrDefault(item.Saved.Id) is { } thread && thread.Owner == item.Owner
                    ? thread.Summary(SupportChatRules.Admin) : null))
            .OrderByDescending(item => item.SharedUtc ?? item.UpdatedUtc)];
    }

    public async Task<SupportQuiz> Open(string? name, Guid id, string actor, string via, CancellationToken ct)
    {
        var (username, owner, display) = await accounts.ActiveAccount(name, ct);
        var saved = await quizzes.GetFlagged(owner, id, ct);
        await support.Opened(id, owner, username, saved.Quiz.Title, actor, via, ct);
        return new(username, display, (await support.State(id, ct))?.Status ?? SupportStore.Open, saved);
    }

    // The quiz as stored, for a check that does not hand its content to anyone: used before the assistant works on a working copy.
    public async Task<(string Owner, string OwnerName, SavedQuiz Saved)> Verify(string? name, Guid id, CancellationToken ct)
    {
        var (_, owner, display) = await accounts.ActiveAccount(name, ct);
        return (owner, display, await quizzes.GetFlagged(owner, id, ct));
    }

    public async Task<SavedQuiz> Save(string? name, Guid id, Quiz quiz, string? version, string actor, CancellationToken ct)
    {
        var (username, owner, _) = await accounts.ActiveAccount(name, ct);
        var saved = await quizzes.UpdateFlagged(owner, id, quiz, version, ct);
        await BestEffort("saved", () => support.Saved(id, owner, username, saved.Quiz.Title, actor, ct));
        return saved;
    }

    public async Task<SupportItem> SetStatus(string? name, Guid id, string? status, string actor, CancellationToken ct)
    {
        if (status is not (SupportStore.Open or SupportStore.Done)) throw new GameError(400, "Kies open of klaar.");
        var (username, owner, display) = await accounts.ActiveAccount(name, ct);
        var saved = await quizzes.GetFlagged(owner, id, ct);
        var current = await support.State(id, ct);
        if ((current?.Status ?? SupportStore.Open) != status)
            await support.SetStatus(id, owner, username, saved.Quiz.Title, status, actor, ct);
        return Describe(saved, username, display, await support.State(id, ct), actor,
            (await chats.Meta(id, owner, ct))?.Summary(SupportChatRules.Admin));
    }

    public async Task<SupportEvent[]> Audit(string actor, CancellationToken ct) =>
        [.. (await support.Recent(50, ct)).Select(row => new SupportEvent(row.OccurredUtc, row.Action, row.Title, row.Account,
            row.Via, row.Actor == actor))];

    public async Task<SavedQuiz> SetHelp(string owner, string? account, Guid id, bool enabled, string? note, CancellationToken ct)
    {
        var (saved, changed) = await quizzes.SetAdminHelp(owner, id, enabled, note, ct);
        // The switch has already taken effect; bookkeeping around it must not turn that into an error.
        if (changed)
            await BestEffort(enabled ? "granted" : "revoked", async () =>
            {
                await support.Clear(id, ct);
                await support.Shared(id, owner, account ?? owner, saved.Quiz.Title, enabled, ct);
            });
        if (changed)
            await BestEffort("chat", async () =>
            {
                if (await chats.Meta(id, owner, ct) is not null)
                    await chats.Append(id, owner, enabled ? SupportChatRules.Requested : SupportChatRules.Stopped,
                        SupportChatRules.Owner, "", owner, null, ct);
            });
        return saved;
    }

    public async Task<AdminHelpActivity> Activity(string owner, Guid id, CancellationToken ct)
    {
        var saved = await quizzes.GetOwned(owner, id, ct);
        var help = saved.AdminHelp ?? new(false);
        var state = help.Enabled ? await support.State(id, ct) : null;
        return new(help.Enabled, help.Note, help.SinceUtc, help.EditedUtc, state?.OpenedUtc);
    }

    private async Task BestEffort(string action, Func<Task> write)
    {
        try { await write(); }
        catch (Exception error) when (error is RequestFailedException or GameError)
        {
            logger.LogWarning("The support trail could not record {Action}.", action);
        }
    }

    private static SupportItem Describe(SavedQuiz saved, string name, string displayName, SupportState? state, string actor,
        ChatSummary? chat)
    {
        var quiz = saved.Quiz;
        return new(saved.Id, name, displayName, quiz.Title, quiz.Language ?? "nl", quiz.Draft, quiz.Rounds.Length,
            quiz.Rounds.Sum(round => round.Questions.Length), Complete(quiz), saved.UpdatedUtc, saved.AdminHelp?.SinceUtc,
            saved.AdminHelp?.Note, state?.OpenedUtc, state?.OpenedBy == actor, saved.AdminHelp?.EditedUtc,
            state?.Status ?? SupportStore.Open, chat);
    }

    // Whether the quiz could be published as it stands. A draft that cannot be checked simply counts as unfinished.
    private static bool Complete(Quiz quiz)
    {
        try
        {
            QuizRules.Validate(quiz with { Draft = false }, quiz);
            return true;
        }
        catch (Exception)
        {
            return false;
        }
    }
}

internal static class SupportEndpoints
{
    public static void Map(RouteGroupBuilder host)
    {
        // The quizmaster's side: the owner alone decides whether administrators may help with a quiz.
        host.MapGet("/quizzes/{id:guid}/admin-help", async (Guid id, HttpContext http, HostAccess access, SupportDesk desk,
            CancellationToken ct) => Results.Ok(await desk.Activity(access.RequireOwner(http), id, ct)))
            .RequireRateLimiting("hostmanage");
        host.MapPut("/quizzes/{id:guid}/admin-help", async (Guid id, AdminHelpRequest request, HttpContext http, HostAccess access,
            SupportDesk desk, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            if (access.IsAdministratorOwner(owner))
                throw new GameError(400, "Beheerders delen hun quizzen niet met zichzelf.");
            return Results.Ok(await desk.SetHelp(owner, http.User.Identity?.Name, id, request.Enabled, request.Note, ct));
        }).RequireRateLimiting("hostmanage");

        // The administrator's side. Nothing here can reach a quiz that is not shared with administrators, and nothing reaches
        // players, answers, results or the room of a quiz.
        host.MapGet("/admin/support", async (HttpContext http, HostAccess access, SupportDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.List(access.RequireAdministrator(http), ct))).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/support/audit", async (HttpContext http, HostAccess access, SupportDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.Audit(access.RequireAdministrator(http), ct))).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/support/{name}/{id:guid}", async (string name, Guid id, HttpContext http, HostAccess access,
            SupportDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.Open(name, id, access.RequireAdministrator(http), "editor", ct))).RequireRateLimiting("hostmanage");
        host.MapPut("/admin/support/{name}/{id:guid}", async (string name, Guid id, Quiz quiz, HttpContext http, HostAccess access,
            SupportDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.Save(name, id, quiz, http.Request.Headers.IfMatch, access.RequireAdministrator(http), ct)))
            .RequireRateLimiting("hostmanage");
        host.MapPut("/admin/support/{name}/{id:guid}/status", async (string name, Guid id, SupportStatusRequest request,
            HttpContext http, HostAccess access, SupportDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.SetStatus(name, id, request.Status, access.RequireAdministrator(http), ct)))
            .RequireRateLimiting("hostmanage");
    }

    private sealed record AdminHelpRequest(bool Enabled, string? Note = null);
    private sealed record SupportStatusRequest(string? Status);
}
