using System.Globalization;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record SavedNotice(SiteNotice Notice, string Version);

// The announcement and the maintenance mode in table FriendsQuizSettings, partition "site", row "notice": one ETag-guarded row like the
// site settings, with an audit row per change in the same transaction. The audit trail never carries the announcement text.
internal sealed class SiteNoticeStore(TableClient table, ILogger<SiteNoticeStore> logger)
{
    public const string Row = "notice";

    public async Task<SavedNotice> Read(CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(SiteSettingsStore.Partition, Row, cancellationToken: ct);
        if (!candidate.HasValue) return new(SiteNotice.None, "new");
        var entity = candidate.Value ?? throw new InvalidDataException("Site notice entity is missing.");
        return new(NoticeStorage.Parse(entity.GetString("Notice")), entity.ETag.ToString());
    }

    // Brings the in-memory copy up to date. It never throws: when storage is unavailable the last known notice stays in force.
    public async Task Refresh(CancellationToken ct)
    {
        try
        {
            Notices.Publish((await Read(ct)).Notice);
        }
        catch (Exception error) when (error is RequestFailedException or InvalidDataException or JsonException or IOException)
        {
            logger.LogWarning("The site notice could not be read; the last known notice stays in force.");
        }
    }

    public Task<SavedNotice> Publish(NoticeAnnouncement announcement, string? version, string actor, CancellationToken ct) =>
        Save(notice => notice with { Announcement = announcement }, version, actor, ct);

    public Task<SavedNotice> StartMaintenance(DateTimeOffset? until, string? version, string actor, CancellationToken ct) =>
        Save(notice => notice with { Maintenance = new(notice.ActiveMaintenance(DateTimeOffset.UtcNow)?.SinceUtc ?? DateTimeOffset.UtcNow, until) }, version, actor, ct);

    // The one stop button: withdraws the announcement and ends maintenance. It needs no version, so it works however recently
    // something else changed; it only retries when a change lands between its read and its write.
    public async Task<SavedNotice> StopAll(string actor, CancellationToken ct)
    {
        for (var attempt = 0; ; attempt += 1)
        {
            var stored = await Read(ct);
            try
            {
                return await Save(_ => SiteNotice.None, stored.Version, actor, ct);
            }
            catch (GameError error) when (error.Code == "notice-conflict" && attempt < 3)
            {
            }
        }
    }

    private async Task<SavedNotice> Save(Func<SiteNotice, SiteNotice> change, string? version, string actor, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(version) || version == "*" || version.Length > 128)
            throw new GameError(400, "Vernieuw de aankondiging voordat je wijzigingen opslaat.", "notice-version");
        var stored = await Read(ct);
        if (stored.Version != version) throw Conflict();
        var next = change(stored.Notice);
        var changes = NoticeStorage.Changes(stored.Notice, next);
        if (changes.Count == 0) return stored;

        var now = DateTimeOffset.UtcNow;
        var entity = new TableEntity(SiteSettingsStore.Partition, Row) { ["Notice"] = NoticeStorage.Serialize(next) };
        var actions = new List<TableTransactionAction>
        {
            version == "new" ? new(TableTransactionActionType.Add, entity) : new(TableTransactionActionType.UpdateReplace, entity, new ETag(version)),
        };
        actions.AddRange(changes.Select(item => SiteSettingsStore.AuditAction(now, actor, "notice", item.Section, item.Key, item.Old, item.New)));
        Response<IReadOnlyList<Response>> response;
        try
        {
            response = await table.SubmitTransactionAsync(actions, ct);
        }
        catch (TableTransactionFailedException error) when (error.Status is 409 or 412)
        {
            throw Conflict();
        }
        catch (RequestFailedException error) when (error.Status is 409 or 412)
        {
            throw Conflict();
        }
        Notices.Publish(next);
        return new(next, (response.Value[0].Headers.ETag ?? throw new InvalidDataException("Site notice save did not return a version.")).ToString());
    }

    private static GameError Conflict() => new(409, "De aankondiging is gewijzigd. Laad de nieuwste versie voordat je opslaat.", "notice-conflict");

    public static void Register(IServiceCollection services, TableClient settingsTable)
    {
        services.AddSingleton(provider => new SiteNoticeStore(settingsTable, provider.GetRequiredService<ILogger<SiteNoticeStore>>()));
        services.AddHostedService<SiteNoticeRefresh>();
    }
}

// Keeps every instance's copy of the notice fresh, so starting or stopping maintenance reaches the other instances within seconds.
internal sealed class SiteNoticeRefresh(SiteNoticeStore store) : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromSeconds(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Every);
        do await store.Refresh(stoppingToken);
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
