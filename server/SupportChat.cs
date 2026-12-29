using System.Globalization;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record ChatMessage(string Id, string Kind, string Role, string Author, string? Text, DateTimeOffset At, bool Mine);
internal sealed record ChatView(ChatMessage[] Messages, bool Exists, string Status, bool HelpOn, bool CanPost);
internal sealed record ChatSummary(Guid QuizId, DateTimeOffset? LastUtc, string? LastKind, string? LastRole, string? LastAuthor,
    string? Snippet, bool Unread, bool Resolved);
internal sealed record ChatRequested(ChatView Chat, SavedQuiz Saved);
internal sealed record ThreadMeta(Guid Id, string Owner, string Status, DateTimeOffset StartedUtc, DateTimeOffset? LastUtc,
    string? LastKind, string? LastRole, string? LastAuthor, string? LastSnippet, DateTimeOffset? OwnerReadUtc, DateTimeOffset? AdminReadUtc)
{
    public ChatSummary Summary(string viewer) => new(Id, LastUtc, LastKind, LastRole, LastAuthor, LastSnippet,
        SupportChatRules.Unread(viewer, LastRole, LastUtc, viewer == SupportChatRules.Owner ? OwnerReadUtc : AdminReadUtc),
        Status == SupportChatRules.Resolved);
}

// The conversation between a quizmaster and the administrators about one quiz. One partition per quiz holds the messages in time
// order; a single row in the "thread" partition holds the state (open or resolved, who wrote last, who has read it). Who may read
// or write is decided by SupportChatDesk from the flag on the quiz itself, never by anything stored here.
internal sealed class SupportChatStore(TableClient table)
{
    private const string ThreadPartition = "thread";

    public async Task<ThreadMeta?> Meta(Guid id, string owner, CancellationToken ct)
    {
        var found = await table.GetEntityIfExistsAsync<TableEntity>(ThreadPartition, id.ToString("N"), cancellationToken: ct);
        return found.HasValue && ReadMeta(found.Value!) is { } meta && meta.Owner == owner ? meta : null;
    }

    public async Task<Dictionary<Guid, ThreadMeta>> Metas(CancellationToken ct)
    {
        var metas = new Dictionary<Guid, ThreadMeta>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {ThreadPartition}"), cancellationToken: ct))
            if (ReadMeta(entity) is { } meta) metas[meta.Id] = meta;
        return metas;
    }

    public async Task<ThreadMeta[]> MetasOf(string owner, CancellationToken ct)
    {
        var metas = new List<ThreadMeta>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {ThreadPartition} and Owner eq {owner}"), cancellationToken: ct))
            if (ReadMeta(entity) is { } meta) metas.Add(meta);
        return [.. metas];
    }

    public async Task<ChatMessage[]> Messages(Guid id, DateTimeOffset? after, string role, string viewerKey, CancellationToken ct)
    {
        var from = SupportChatRules.RowKeyAfter(after);
        var messages = new List<ChatMessage>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {id.ToString("N")} and RowKey ge {from}"), cancellationToken: ct))
        {
            var writer = entity.GetString("Role") ?? SupportChatRules.Admin;
            var at = entity.GetDateTimeOffset("At") ?? (SupportChatRules.TryTime(entity.RowKey, out var keyed) ? keyed : DateTimeOffset.MinValue);
            messages.Add(new(entity.RowKey, entity.GetString("Kind") ?? SupportChatRules.Message, writer,
                entity.GetString("Author") ?? "", entity.GetString("Text"), at,
                writer == role && entity.GetString("AuthorKey") == viewerKey));
        }
        return [.. messages];
    }

    // The limits are checked here so they hold for every way a message gets in. A system event past the row cap is dropped.
    public async Task EnsureRoom(Guid id, string authorKey, CancellationToken ct) => await Room(id, authorKey, true, ct);

    public async Task<ThreadMeta?> Append(Guid id, string owner, string kind, string role, string author, string authorKey,
        string? text, CancellationToken ct)
    {
        var user = SupportChatRules.IsText(kind);
        if (!await Room(id, authorKey, user, ct)) return null;
        var now = DateTimeOffset.UtcNow;
        var key = SupportChatRules.RowKey(now, Guid.NewGuid());
        await table.AddEntityAsync(new TableEntity(id.ToString("N"), key)
        {
            ["Kind"] = kind, ["Role"] = role, ["Author"] = SupportChatRules.CleanName(author), ["AuthorKey"] = authorKey,
            ["Text"] = text, ["At"] = now,
        }, ct);
        var existing = await Meta(id, owner, ct);
        var status = kind switch
        {
            SupportChatRules.Resolved => SupportChatRules.Resolved,
            SupportChatRules.Reopened or SupportChatRules.Requested => SupportChatRules.Open,
            _ => existing?.Status ?? SupportChatRules.Open,
        };
        var meta = new TableEntity(ThreadPartition, id.ToString("N"))
        {
            ["Owner"] = owner, ["Status"] = status, ["LastUtc"] = now, ["LastKind"] = kind, ["LastRole"] = role,
            ["LastAuthor"] = SupportChatRules.CleanName(author), ["LastSnippet"] = text is null ? "" : SupportChatRules.Snippet(text),
        };
        if (existing is null) meta["StartedUtc"] = now;
        await table.UpsertEntityAsync(meta, TableUpdateMode.Merge, ct);
        return (await Meta(id, owner, ct))!;
    }

    // Reading as of when the request started, so a message that arrives while the reply is on its way stays unread.
    public async Task MarkRead(ThreadMeta meta, string role, DateTimeOffset at, CancellationToken ct)
    {
        var read = role == SupportChatRules.Owner ? meta.OwnerReadUtc : meta.AdminReadUtc;
        if (!SupportChatRules.Unread(role, meta.LastRole, meta.LastUtc, read)) return;
        await table.UpsertEntityAsync(new TableEntity(ThreadPartition, meta.Id.ToString("N"))
        {
            [role == SupportChatRules.Owner ? "OwnerReadUtc" : "AdminReadUtc"] = at,
        }, TableUpdateMode.Merge, ct);
    }

    public async Task Clear(Guid id, CancellationToken ct)
    {
        try { await table.DeleteEntityAsync(ThreadPartition, id.ToString("N"), ETag.All, ct); }
        catch (RequestFailedException error) when (error.Status == 404) { }
        var partition = id.ToString("N");
        var keys = new List<string>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {partition}"), select: ["RowKey"], cancellationToken: ct))
            keys.Add(entity.RowKey);
        foreach (var batch in keys.Chunk(100))
            try
            {
                await table.SubmitTransactionAsync(batch.Select(key =>
                    new TableTransactionAction(TableTransactionActionType.Delete, new TableEntity(partition, key), ETag.All)), ct);
            }
            catch (RequestFailedException error) when (error.Status == 404) { }
    }

    public async Task DeleteOwned(string owner, CancellationToken ct)
    {
        foreach (var meta in await MetasOf(owner, ct)) await Clear(meta.Id, ct);
    }

    private async Task<bool> Room(Guid id, string authorKey, bool user, CancellationToken ct)
    {
        var rows = new List<(string Kind, string AuthorKey, string RowKey)>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {id.ToString("N")}"), select: ["RowKey", "Kind", "AuthorKey"],
            cancellationToken: ct))
            rows.Add((entity.GetString("Kind") ?? "", entity.GetString("AuthorKey") ?? "", entity.RowKey));
        if (!user) return rows.Count < SupportChatRules.MaxRows;
        if (rows.Count(row => SupportChatRules.IsText(row.Kind)) >= SupportChatRules.MaxMessages)
            throw new GameError(400, "Dit gesprek zit vol. Stop de hulp en wis het gesprek om opnieuw te beginnen.");
        if (SupportChatRules.Bursting(rows.Where(row => SupportChatRules.IsText(row.Kind)).Select(row => (row.AuthorKey, row.RowKey)),
            authorKey, DateTimeOffset.UtcNow))
            throw new GameError(429, "Je verstuurt te snel berichten. Wacht even en probeer het opnieuw.");
        return rows.Count < SupportChatRules.MaxRows;
    }

    private static ThreadMeta? ReadMeta(TableEntity entity) => Guid.TryParseExact(entity.RowKey, "N", out var id)
        ? new(id, entity.GetString("Owner") ?? "", entity.GetString("Status") == SupportChatRules.Resolved
                ? SupportChatRules.Resolved : SupportChatRules.Open,
            entity.GetDateTimeOffset("StartedUtc") ?? entity.GetDateTimeOffset("LastUtc") ?? DateTimeOffset.MinValue,
            entity.GetDateTimeOffset("LastUtc"), entity.GetString("LastKind"), entity.GetString("LastRole"),
            entity.GetString("LastAuthor"), entity.GetString("LastSnippet"), entity.GetDateTimeOffset("OwnerReadUtc"),
            entity.GetDateTimeOffset("AdminReadUtc"))
        : null;
}

// Who may do what in a conversation. The quizmaster owns the quiz and so the conversation; administrators join while the quizmaster
// has help switched on, and every call checks that on the stored quiz itself. Assistmate has no access to any of this.
internal sealed class SupportChatDesk(HostAccountStore accounts, QuizStore quizzes, SupportDesk support, SupportChatStore chats)
{
    public async Task<ChatView> OwnerView(string owner, Guid id, string? after, CancellationToken ct)
    {
        var saved = await quizzes.GetOwned(owner, id, ct);
        return await View(id, owner, Enabled(saved), SupportChatRules.Owner, owner, after, ct);
    }

    public async Task<ChatView> OwnerPost(string owner, string? account, Guid id, string? text, CancellationToken ct)
    {
        var clean = SupportChatRules.Clean(text);
        var saved = await quizzes.GetOwned(owner, id, ct);
        if (!Enabled(saved)) throw new GameError(409, "De hulp van beheerders staat uit. Vraag eerst opnieuw hulp.");
        var meta = await chats.Meta(id, owner, ct);
        if (meta?.Status == SupportChatRules.Resolved) throw new GameError(409, "Dit gesprek is opgelost. Heropen het om verder te praten.");
        await chats.Append(id, owner, SupportChatRules.Message, SupportChatRules.Owner,
            await OwnerName(owner, account, ct), owner, clean, ct);
        return await View(id, owner, true, SupportChatRules.Owner, owner, null, ct);
    }

    // Asking for help is switching it on and saying why in one step. Asking again while help is on is simply another message.
    public async Task<ChatRequested> Request(string owner, string? account, Guid id, string? text, CancellationToken ct)
    {
        var clean = SupportChatRules.Clean(text);
        var saved = await quizzes.GetOwned(owner, id, ct);
        await chats.EnsureRoom(id, owner, ct);
        // The hook of SetHelp notes the request in an existing conversation; the first request starts the conversation itself.
        var first = !Enabled(saved) && await chats.Meta(id, owner, ct) is null;
        if (!Enabled(saved)) saved = await support.SetHelp(owner, account, id, true, null, ct);
        var meta = await chats.Meta(id, owner, ct);
        var name = await OwnerName(owner, account, ct);
        if (first) await chats.Append(id, owner, SupportChatRules.Requested, SupportChatRules.Owner, "", owner, null, ct);
        if (meta?.Status == SupportChatRules.Resolved)
            await chats.Append(id, owner, SupportChatRules.Reopened, SupportChatRules.Owner, name, owner, null, ct);
        await chats.Append(id, owner, SupportChatRules.Message, SupportChatRules.Owner, name, owner, clean, ct);
        return new(await View(id, owner, true, SupportChatRules.Owner, owner, null, ct), saved);
    }

    public async Task<ChatView> OwnerStatus(string owner, string? account, Guid id, string? status, CancellationToken ct)
    {
        var saved = await quizzes.GetOwned(owner, id, ct);
        if (!Enabled(saved)) throw new GameError(409, "De hulp van beheerders staat uit.");
        await SetStatus(id, owner, SupportChatRules.Owner, await OwnerName(owner, account, ct), owner, status, ct);
        return await View(id, owner, true, SupportChatRules.Owner, owner, null, ct);
    }

    public async Task Clear(string owner, Guid id, CancellationToken ct)
    {
        var saved = await quizzes.GetOwned(owner, id, ct);
        if (Enabled(saved)) throw new GameError(409, "Stop eerst de hulp van beheerders om het gesprek te wissen.");
        await chats.Clear(id, ct);
    }

    public async Task<ChatSummary[]> OwnerSummaries(string owner, CancellationToken ct) =>
        [.. (await chats.MetasOf(owner, ct)).Select(meta => meta.Summary(SupportChatRules.Owner))];

    public async Task<ChatView> AdminView(string? name, Guid id, string actor, string? after, CancellationToken ct)
    {
        var owner = await Shared(name, id, ct);
        return await View(id, owner, true, SupportChatRules.Admin, actor, after, ct);
    }

    public async Task<ChatView> AdminPost(string? name, Guid id, string actor, string? author, string? text, CancellationToken ct)
    {
        var clean = SupportChatRules.Clean(text);
        var owner = await Shared(name, id, ct);
        var meta = await chats.Meta(id, owner, ct);
        if (meta?.Status == SupportChatRules.Resolved) throw new GameError(409, "Dit gesprek is opgelost. Heropen het om te antwoorden.");
        await chats.Append(id, owner, SupportChatRules.Message, SupportChatRules.Admin, author ?? "", actor, clean, ct);
        return await View(id, owner, true, SupportChatRules.Admin, actor, null, ct);
    }

    public async Task<ChatView> AdminStatus(string? name, Guid id, string actor, string? author, string? status, CancellationToken ct)
    {
        var owner = await Shared(name, id, ct);
        await SetStatus(id, owner, SupportChatRules.Admin, author ?? "", actor, status, ct);
        return await View(id, owner, true, SupportChatRules.Admin, actor, null, ct);
    }

    private async Task<string> Shared(string? name, Guid id, CancellationToken ct)
    {
        var (_, owner, _) = await accounts.ActiveAccount(name, ct);
        await quizzes.GetFlagged(owner, id, ct);
        return owner;
    }

    private async Task SetStatus(Guid id, string owner, string role, string author, string authorKey, string? status, CancellationToken ct)
    {
        if (status is not (SupportChatRules.Open or SupportChatRules.Resolved)) throw new GameError(400, "Kies open of opgelost.");
        var meta = await chats.Meta(id, owner, ct) ?? throw new GameError(404, "Er is nog geen gesprek voor deze quiz.");
        if (meta.Status == status) return;
        await chats.Append(id, owner, status == SupportChatRules.Resolved ? SupportChatRules.Resolved : SupportChatRules.Reopened, role,
            author, authorKey, null, ct);
    }

    private async Task<ChatView> View(Guid id, string owner, bool helpOn, string role, string viewerKey, string? after, CancellationToken ct)
    {
        var started = DateTimeOffset.UtcNow;
        var meta = await chats.Meta(id, owner, ct);
        if (meta is null) return new([], false, SupportChatRules.Open, helpOn, helpOn);
        var since = DateTimeOffset.TryParse(after, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed)
            ? parsed : (DateTimeOffset?)null;
        var messages = await chats.Messages(id, since, role, viewerKey, ct);
        await chats.MarkRead(meta, role, started, ct);
        return new(messages, true, meta.Status, helpOn, helpOn && meta.Status == SupportChatRules.Open);
    }

    private async Task<string> OwnerName(string owner, string? account, CancellationToken ct)
    {
        try { return (await accounts.Profile(account, owner, ct)).DisplayName; }
        catch (GameError) { return ""; }
    }

    private static bool Enabled(SavedQuiz saved) => saved.AdminHelp is { Enabled: true };
}

internal static class SupportChatEndpoints
{
    public static void Map(RouteGroupBuilder host)
    {
        // The quizmaster's side: only the owner of the quiz, and administrators never act as owner.
        host.MapGet("/quizzes/{id:guid}/support-chat", async (Guid id, string? after, HttpContext http, HostAccess access,
            SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.OwnerView(Owner(http, access), id, after, ct))).RequireRateLimiting("supportchat");
        host.MapPost("/quizzes/{id:guid}/support-chat", async (Guid id, ChatText request, HttpContext http, HostAccess access,
            SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.OwnerPost(Owner(http, access), http.User.Identity?.Name, id, request.Text, ct)))
            .RequireRateLimiting("supportchat");
        host.MapPost("/quizzes/{id:guid}/support-chat/request", async (Guid id, ChatText request, HttpContext http, HostAccess access,
            SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.Request(Owner(http, access), http.User.Identity?.Name, id, request.Text, ct)))
            .RequireRateLimiting("supportchat");
        host.MapPut("/quizzes/{id:guid}/support-chat/status", async (Guid id, ChatStatus request, HttpContext http, HostAccess access,
            SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.OwnerStatus(Owner(http, access), http.User.Identity?.Name, id, request.Status, ct)))
            .RequireRateLimiting("hostmanage");
        host.MapDelete("/quizzes/{id:guid}/support-chat", async (Guid id, HttpContext http, HostAccess access, SupportChatDesk desk,
            CancellationToken ct) =>
        {
            await desk.Clear(Owner(http, access), id, ct);
            return Results.NoContent();
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/support-chats", async (HttpContext http, HostAccess access, SupportChatDesk desk, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            return Results.Ok(access.IsAdministratorOwner(owner) ? [] : await desk.OwnerSummaries(owner, ct));
        }).RequireRateLimiting("supportchat");

        // The administrator's side: each call proves again that the quizmaster still shares the quiz.
        host.MapGet("/admin/support/{name}/{id:guid}/chat", async (string name, Guid id, string? after, HttpContext http,
            HostAccess access, SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.AdminView(name, id, access.RequireAdministrator(http), after, ct))).RequireRateLimiting("supportchat");
        host.MapPost("/admin/support/{name}/{id:guid}/chat", async (string name, Guid id, ChatText request, HttpContext http,
            HostAccess access, SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.AdminPost(name, id, access.RequireAdministrator(http), access.AdministratorName(http), request.Text, ct)))
            .RequireRateLimiting("supportchat");
        host.MapPut("/admin/support/{name}/{id:guid}/chat/status", async (string name, Guid id, ChatStatus request, HttpContext http,
            HostAccess access, SupportChatDesk desk, CancellationToken ct) =>
            Results.Ok(await desk.AdminStatus(name, id, access.RequireAdministrator(http), access.AdministratorName(http),
                request.Status, ct))).RequireRateLimiting("hostmanage");
    }

    private static string Owner(HttpContext http, HostAccess access)
    {
        var owner = access.RequireOwner(http);
        if (access.IsAdministratorOwner(owner)) throw new GameError(400, "Beheerders delen hun quizzen niet met zichzelf.");
        return owner;
    }

    private sealed record ChatText(string? Text);
    private sealed record ChatStatus(string? Status);
}
