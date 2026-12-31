using System.Globalization;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record SavedSiteSettings(IReadOnlyDictionary<string, object> Overrides, string Version);

// One line of the trail of changes: who changed what and when. Values are settings (numbers, switches, option names), never personal
// data or secrets; the announcement text itself is not copied here.
internal sealed record SiteAuditEntry(DateTimeOffset OccurredUtc, string Actor, string Kind, string Section, string Field, string Old, string New);

// The site settings in table FriendsQuizSettings, partition "site": one row with the overrides (ETag-guarded like the appearance) and
// one audit row per change, written in the same transaction as the change. Reading goes through Site, which is refreshed here.
internal sealed class SiteSettingsStore(TableClient table, ILogger<SiteSettingsStore> logger)
{
    public const string Partition = "site";
    public const string SettingsRow = "settings";
    public const string AuditPrefix = "audit_";
    private const int AuditLimit = 200;

    public async Task<SavedSiteSettings> Read(CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(Partition, SettingsRow, cancellationToken: ct);
        if (!candidate.HasValue) return new(new Dictionary<string, object>(), "new");
        var entity = candidate.Value ?? throw new InvalidDataException("Site settings entity is missing.");
        return new(SiteSettings.ParseStored(entity.GetString("Settings")), entity.ETag.ToString());
    }

    // Brings the in-memory copy up to date. It never throws: when storage is unavailable the last known settings stay in force.
    public async Task Refresh(CancellationToken ct)
    {
        try
        {
            Site.Publish((await Read(ct)).Overrides);
        }
        catch (Exception error) when (error is RequestFailedException or InvalidDataException or JsonException or IOException)
        {
            logger.LogWarning("The site settings could not be read; the last known settings stay in force.");
        }
    }

    // Saves the changes of one section (a null value resets a field to its default) if nothing changed since the version was read.
    // The audit rows land in the same transaction, so a saved change is always in the trail.
    public async Task<SavedSiteSettings> Save(string section, IReadOnlyDictionary<string, JsonElement> changes, string? version,
        string actor, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(version) || version == "*" || version.Length > 128)
            throw new GameError(400, "Vernieuw de instellingen voordat je wijzigingen opslaat.", "setting-version");
        if (changes.Count == 0) throw new GameError(400, "Er is niets om op te slaan.", "setting-invalid");
        var stored = await Read(ct);
        if (stored.Version != version) throw Conflict();
        var (next, list) = new SiteSettings(stored.Overrides, Site.Baseline).Apply(section, changes);
        if (list.Count == 0) return stored;

        var now = DateTimeOffset.UtcNow;
        var entity = new TableEntity(Partition, SettingsRow) { ["Settings"] = SiteSettings.Serialize(next.Overrides) };
        var actions = new List<TableTransactionAction>
        {
            version == "new" ? new(TableTransactionActionType.Add, entity) : new(TableTransactionActionType.UpdateReplace, entity, new ETag(version)),
        };
        actions.AddRange(list.Select(change => AuditAction(now, actor, "setting", change.Section, change.Key, change.Old, change.New)));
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
        Site.Publish(next.Overrides);
        return new(next.Overrides, (response.Value[0].Headers.ETag ??
            throw new InvalidDataException("Site settings save did not return a version.")).ToString());
    }

    public async Task<SiteAuditEntry[]> Audit(CancellationToken ct)
    {
        var rows = new List<SiteAuditEntry>();
        var filter = TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {AuditPrefix} and RowKey lt {"audit`"}");
        await foreach (var entity in table.QueryAsync<TableEntity>(filter, cancellationToken: ct))
        {
            rows.Add(new(entity.GetDateTimeOffset("OccurredUtc") ?? DateTimeOffset.MinValue, entity.GetString("Actor") ?? "",
                entity.GetString("Kind") ?? "setting", entity.GetString("Section") ?? "", entity.GetString("Field") ?? "",
                entity.GetString("Old") ?? "", entity.GetString("New") ?? ""));
            if (rows.Count >= AuditLimit) break;
        }
        return [.. rows];
    }

    // Rows sort newest first, because the row key counts down from the largest tick count.
    internal static TableTransactionAction AuditAction(DateTimeOffset at, string actor, string kind, string section, string field, string before, string after)
    {
        var key = $"{AuditPrefix}{(long.MaxValue - at.UtcTicks).ToString("D19", CultureInfo.InvariantCulture)}_{Guid.NewGuid():N}";
        return new(TableTransactionActionType.Add, new TableEntity(Partition, key)
        {
            ["OccurredUtc"] = at, ["Actor"] = Cut(actor, 64), ["Kind"] = kind, ["Section"] = section, ["Field"] = Cut(field, 64),
            ["Old"] = Cut(before, 300), ["New"] = Cut(after, 300),
        });
    }

    private static string Cut(string value, int length) => value.Length <= length ? value : value[..length];

    private static GameError Conflict() => new(409, "De instellingen zijn gewijzigd. Laad de nieuwste versie voordat je opslaat.", "setting-conflict");

    public static void Register(IServiceCollection services, TableClient settingsTable, IConfiguration configuration, bool development)
    {
        Site.Configure(SiteBaseline.From(configuration, development));
        services.AddSingleton(provider => new SiteSettingsStore(settingsTable, provider.GetRequiredService<ILogger<SiteSettingsStore>>()));
        services.AddHostedService<SiteSettingsRefresh>();
        SiteNoticeStore.Register(services, settingsTable);
    }
}

// Keeps every instance's copy of the settings fresh, so a change made on one instance reaches the others within seconds.
internal sealed class SiteSettingsRefresh(SiteSettingsStore store) : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromSeconds(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Every);
        do await store.Refresh(stoppingToken);
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
