using System.Globalization;
using System.IO.Compression;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using Azure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FriendsQuiz;

// FRIENDSQUIZ_BACKUP_*: the export is off until FRIENDSQUIZ_BACKUP_ENABLED is true. A value that cannot be read falls back to its default.
internal sealed partial record BackupSettings(bool Enabled, TimeOnly Time, TimeZoneInfo Zone, int RetentionDays, string Container, Uri? BlobEndpoint)
{
    public const string DefaultContainer = "backups";
    public const int DefaultRetentionDays = 35;
    public static readonly TimeOnly DefaultTime = new(3, 15);
    public const string DefaultZone = "Europe/Amsterdam";

    [GeneratedRegex(@"^(?<hour>\d{1,2})(?::(?<minute>\d{2}))?\z")]
    private static partial Regex TimePattern();

    [GeneratedRegex(@"^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,62}\z")]
    private static partial Regex ContainerPattern();

    public static BackupSettings From(IConfiguration config) => new(
        IsTrue(config["FRIENDSQUIZ_BACKUP_ENABLED"]),
        ParseTime(config["FRIENDSQUIZ_BACKUP_TIME"]),
        ParseZone(config["FRIENDSQUIZ_BACKUP_TIMEZONE"]),
        int.TryParse(config["FRIENDSQUIZ_BACKUP_RETENTION_DAYS"], NumberStyles.None, CultureInfo.InvariantCulture, out var days) && days is >= 1 and <= 3650
            ? days : DefaultRetentionDays,
        config["FRIENDSQUIZ_BACKUP_CONTAINER"] is { } container && ContainerPattern().IsMatch(container.Trim()) ? container.Trim() : DefaultContainer,
        BlobEndpoint: ResolveBlobEndpoint(config["FRIENDSQUIZ_BACKUP_BLOB_ENDPOINT"], config["FRIENDSQUIZ_TABLE_ENDPOINT"]));

    private static bool IsTrue(string? value) => value?.Trim() is { } text && (text.Equals("true", StringComparison.OrdinalIgnoreCase) || text == "1");

    // "3", "03" and "03:15" are accepted.
    public static TimeOnly ParseTime(string? value)
    {
        if (value is null || TimePattern().Match(value.Trim()) is not { Success: true } match) return DefaultTime;
        var hour = int.Parse(match.Groups["hour"].Value, CultureInfo.InvariantCulture);
        var minute = match.Groups["minute"].Success ? int.Parse(match.Groups["minute"].Value, CultureInfo.InvariantCulture) : 0;
        return hour is <= 23 && minute is <= 59 ? new TimeOnly(hour, minute) : DefaultTime;
    }

    // A zone this machine does not know falls back to UTC, never to a failure at startup.
    public static TimeZoneInfo ParseZone(string? value)
    {
        foreach (var id in new[] { string.IsNullOrWhiteSpace(value) ? DefaultZone : value.Trim(), "UTC" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException)
            {
            }
        }
        return TimeZoneInfo.Utc;
    }

    // The blob endpoint is the table endpoint with "table" replaced by "blob" unless it is set explicitly.
    public static Uri? ResolveBlobEndpoint(string? explicitValue, string? tableEndpoint)
    {
        if (Uri.TryCreate(explicitValue?.Trim(), UriKind.Absolute, out var set) && set.Scheme is "https" or "http") return set;
        if (!Uri.TryCreate(tableEndpoint?.Trim(), UriKind.Absolute, out var table) || table.Scheme != "https" || !table.Host.Contains(".table.", StringComparison.Ordinal))
            return null;
        return new Uri($"https://{table.Host.Replace(".table.", ".blob.", StringComparison.Ordinal)}/");
    }
}

// When a run is due. A slot is the configured local time of a day; a run is due when the newest slot has passed without a success.
internal static class BackupSchedule
{
    public static readonly TimeSpan RetryAfter = TimeSpan.FromHours(1);

    // The instant of this time of day on this date. A time that does not exist (the clock jumps forward) moves to after the jump; a time
    // that happens twice (the clock goes back) is the first one.
    public static DateTimeOffset Slot(DateOnly day, TimeOnly time, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(time, DateTimeKind.Unspecified);
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(15);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    // The newest slot that is not in the future.
    public static DateTimeOffset Previous(DateTimeOffset now, TimeOnly time, TimeZoneInfo zone)
    {
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var slot = Slot(day, time, zone);
        return slot <= now ? slot : Slot(day.AddDays(-1), time, zone);
    }

    public static DateTimeOffset Next(DateTimeOffset now, TimeOnly time, TimeZoneInfo zone)
    {
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var slot = Slot(day, time, zone);
        return slot > now ? slot : Slot(day.AddDays(1), time, zone);
    }

    // After a failed attempt the next try waits an hour; an app that was down at the slot runs as soon as it is up again.
    public static bool Due(DateTimeOffset now, DateTimeOffset? lastSuccess, DateTimeOffset? lastAttempt, TimeOnly time, TimeZoneInfo zone)
    {
        var slot = Previous(now, time, zone);
        if (lastSuccess is { } success && success >= slot) return false;
        return lastAttempt is not { } attempt || attempt < slot || now - attempt >= RetryAfter;
    }
}

internal static class BackupFailures
{
    public static readonly string[] All = ["denied", "container-missing", "unreachable", "timeout", "lease-lost", "other"];

    public static string? Known(string? failure) => failure is null ? null : All.Contains(failure) ? failure : "other";

    // A fixed word for what went wrong. The exception text is never used: it can name tables, blobs and sometimes keys.
    public static string Classify(Exception error) => error switch
    {
        BackupLeaseLost => "lease-lost",
        OperationCanceledException => "timeout",
        RequestFailedException { Status: 404, ErrorCode: "ContainerNotFound" } => "container-missing",
        RequestFailedException { Status: 401 or 403 } => "denied",
        _ when error.GetType().Name is "AuthenticationFailedException" or "CredentialUnavailableException" => "denied",
        RequestFailedException { Status: 0 or 408 or >= 500 } or HttpRequestException or SocketException or IOException => "unreachable",
        _ => "other",
    };
}

internal sealed class BackupLeaseLost : Exception;

internal sealed record BackupTableCount(string Table, long Rows);

// What the system tab may know: times, a fixed failure word and row counts per table. No rows, no names of files.
internal sealed record BackupStatus(bool Enabled, bool Running, DateTimeOffset? LastSuccessUtc, DateTimeOffset? LastAttemptUtc, string? Failure,
    long Rows, BackupTableCount[] Tables, int RetentionDays);

// The state of the export of this instance, read by the system tab and by the scheduler.
internal sealed class BackupMonitor(bool enabled, int retentionDays)
{
    private readonly Lock _gate = new();
    private bool _running;
    private DateTimeOffset? _success;
    private DateTimeOffset? _attempt;
    private string? _failure;
    private BackupTableCount[] _tables = [];

    public bool Enabled => enabled;

    public bool Running
    {
        get { lock (_gate) return _running; }
    }

    public void Begin(DateTimeOffset at)
    {
        lock (_gate)
        {
            _running = true;
            _attempt = at;
        }
    }

    public void Succeeded(BackupManifest manifest)
    {
        lock (_gate)
        {
            _running = false;
            _failure = null;
            Adopt(manifest);
        }
    }

    public void Failed(DateTimeOffset at, string failure)
    {
        lock (_gate)
        {
            _running = false;
            _attempt = at;
            _failure = BackupFailures.Known(failure);
        }
    }

    // The app stops in the middle of a run: not a failure of the export.
    public void Stopped()
    {
        lock (_gate) _running = false;
    }

    // A manifest another instance wrote, or the one that was there before this process started.
    public void Loaded(BackupManifest manifest)
    {
        lock (_gate)
        {
            if (_success is { } known && known >= manifest.FinishedUtc) return;
            if (_failure is not null && _attempt is { } attempt && attempt <= manifest.FinishedUtc) _failure = null;
            Adopt(manifest);
        }
    }

    private void Adopt(BackupManifest manifest)
    {
        _success = manifest.FinishedUtc;
        _attempt = _attempt is { } attempt && attempt > manifest.StartedUtc ? attempt : manifest.StartedUtc;
        _tables = [.. manifest.Tables.Select(file => new BackupTableCount(file.Table, file.Rows))];
    }

    public BackupStatus Read()
    {
        lock (_gate) return new(enabled, _running, _success, _attempt, _failure, _tables.Sum(table => table.Rows), _tables, retentionDays);
    }
}

internal sealed record BackupOutcome(string Result, string? Failure = null);

// Reads every app table and writes it, with a manifest, to the private container. Only one instance exports at a time because the run
// holds a lease on a lock blob. Nothing is logged but counts, table names, durations and fixed words.
internal sealed class BackupExporter(IBackupTables tables, IBackupBlobs blobs, BackupSettings settings, BackupMonitor monitor, TimeProvider time,
    ILogger<BackupExporter> log)
{
    public const int KeepNewest = 3;
    public static readonly TimeSpan LeaseTime = TimeSpan.FromSeconds(60);
    public static readonly TimeSpan RecentRun = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan RunLimit = TimeSpan.FromMinutes(45);
    public static readonly TimeSpan OrphanAge = TimeSpan.FromDays(1);

    public TimeSpan RenewEvery { get; init; } = TimeSpan.FromSeconds(20);

    // .NET writes nothing for a gzip stream that got no data; an empty table still gets a file that gzip and zlib can read.
    private static readonly byte[] EmptyGzip = [0x1f, 0x8b, 0x08, 0, 0, 0, 0, 0, 0, 0xff, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0];

    // A scheduled run that finds a backup from the last half hour (another instance just made it) does nothing; a run an administrator
    // asked for always runs. Results: "ok", "busy" (somebody else is exporting), "recent" and "failed".
    public async Task<BackupOutcome> Run(bool manual, CancellationToken ct)
    {
        var started = time.GetUtcNow();
        IBackupLease? lease;
        try
        {
            lease = await blobs.TryLease(BackupNames.LockBlob, LeaseTime, ct);
        }
        catch (Exception error) when (!ct.IsCancellationRequested)
        {
            return Fail(error, started, "lease", "");
        }
        if (lease is null) return new("busy");
        await using (lease) return await RunLeased(lease, manual, started, ct);
    }

    private async Task<BackupOutcome> RunLeased(IBackupLease lease, bool manual, DateTimeOffset started, CancellationToken ct)
    {
        var written = new List<string>();
        var step = "list";
        var table = "";
        var lost = false;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(RunLimit);
        var keeping = KeepLease();
        try
        {
            if (!manual && BackupCatalog.Manifests(await blobs.List(limit.Token)).FirstOrDefault() is { Name: not null } newest &&
                started - newest.Name.RunUtc < RecentRun)
            {
                monitor.Loaded(await BackupCatalog.Read(blobs, newest.Blob.Name, limit.Token));
                return new("recent");
            }
            monitor.Begin(started);
            step = "tables";
            var names = (await tables.List(limit.Token)).Where(BackupNames.IsAppTable).Order(StringComparer.Ordinal).ToList();
            step = "export";
            var files = new List<BackupFile>();
            foreach (var name in names)
            {
                table = name;
                files.Add(await Export(name, started, written, limit.Token));
            }
            table = "";
            step = "manifest";
            var finished = time.GetUtcNow();
            var manifest = new BackupManifest(1, BackupNames.RunId(started), started, finished, files.Sum(file => file.Rows), [.. files]);
            var blob = BackupNames.Manifest(started);
            written.Add(blob);
            await using (var stream = await blobs.OpenWrite(blob, limit.Token)) await stream.WriteAsync(BackupCatalog.Write(manifest), limit.Token);
            written.Clear();
            monitor.Succeeded(manifest);
            log.LogInformation("Backup {RunId} klaar: {Tables} tabellen, {Rows} rijen, {Bytes} bytes in {Seconds} s.", manifest.RunId,
                files.Count, manifest.TotalRows, files.Sum(file => file.Bytes), (long)(finished - started).TotalSeconds);
            await PruneAfterRun(finished, ct);
            return new("ok");
        }
        catch (Exception error) when (!ct.IsCancellationRequested)
        {
            await Clean(written);
            return Fail(lost ? new BackupLeaseLost() : error, started, step, table);
        }
        catch (Exception) when (ct.IsCancellationRequested)
        {
            await Clean(written);
            monitor.Stopped();
            throw;
        }
        finally
        {
            await limit.CancelAsync();
            await keeping;
        }

        async Task KeepLease()
        {
            try
            {
                while (true)
                {
                    await Task.Delay(RenewEvery, limit.Token);
                    await lease.Renew(limit.Token);
                }
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception)
            {
                lost = true;
                await limit.CancelAsync();
            }
        }
    }

    private BackupOutcome Fail(Exception error, DateTimeOffset started, string step, string table)
    {
        var failure = BackupFailures.Classify(error);
        monitor.Failed(started, failure);
        log.LogError("Backup mislukt: {Failure} ({ErrorType}) in stap {Step}, tabel {Table}.", failure, error.GetType().Name, step,
            table.Length == 0 ? "-" : BackupNames.IsAppTable(table) ? table : "?");
        return new("failed", failure);
    }

    private async Task<BackupFile> Export(string table, DateTimeOffset started, List<string> written, CancellationToken ct)
    {
        var blob = BackupNames.Data(table, started);
        written.Add(blob);
        long rows = 0;
        (string Sha256, long Bytes) hash;
        await using (var target = await blobs.OpenWrite(blob, ct))
        {
            var hashing = new HashingWriteStream(target);
            await using (var gzip = new GZipStream(hashing, CompressionLevel.Optimal, leaveOpen: true))
            {
                await foreach (var entity in tables.Read(table, ct))
                {
                    await gzip.WriteAsync(BackupLines.Line(entity), ct);
                    rows++;
                }
            }
            if (hashing.Length == 0) await hashing.WriteAsync(EmptyGzip, ct);
            hash = hashing.Finish();
        }
        return new(table, blob, rows, hash.Bytes, hash.Sha256);
    }

    // A failed run leaves nothing behind that could be taken for a backup.
    private async Task Clean(List<string> written)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        foreach (var blob in written)
        {
            try
            {
                await blobs.Delete(blob, limit.Token);
            }
            catch (Exception error)
            {
                log.LogWarning("Een onvolledig back-upbestand kon niet worden opgeruimd ({ErrorType}).", error.GetType().Name);
            }
        }
    }

    private async Task PruneAfterRun(DateTimeOffset now, CancellationToken ct)
    {
        try
        {
            var removed = await Prune(now, ct);
            if (removed > 0) log.LogInformation("Backup: {Removed} oude bestanden verwijderd.", removed);
        }
        catch (Exception error) when (!ct.IsCancellationRequested)
        {
            log.LogWarning("Oude back-ups opruimen mislukt: {Failure} ({ErrorType}).", BackupFailures.Classify(error), error.GetType().Name);
        }
    }

    // Removes the files of runs older than the retention and of runs that never got a manifest. The three newest manifests and the files
    // they describe stay, however old they are, so a backup that silently stopped never empties the container. A manifest goes before its files.
    // Everything that is not shaped like a backup file, the lock blob included, is left alone.
    public async Task<int> Prune(DateTimeOffset now, CancellationToken ct)
    {
        var parsed = BackupCatalog.Parse(await blobs.List(ct));
        var manifests = parsed.Where(item => item.Name.Kind == BackupKind.Manifest).OrderByDescending(item => item.Name.RunUtc).ToList();
        var keep = manifests.Take(KeepNewest).Select(item => item.Name.RunId).ToHashSet();
        var complete = manifests.Select(item => item.Name.RunId).ToHashSet();
        var cutoff = now - TimeSpan.FromDays(settings.RetentionDays);
        var doomed = parsed
            .Where(item => !keep.Contains(item.Name.RunId) &&
                (item.Name.RunUtc < cutoff || !complete.Contains(item.Name.RunId) && item.Name.RunUtc < now - OrphanAge))
            .OrderBy(item => item.Name.Kind == BackupKind.Manifest ? 0 : 1)
            .ToList();
        foreach (var item in doomed) await blobs.Delete(item.Blob.Name, ct);
        return doomed.Count;
    }

    // Loads the newest manifest in the container into the monitor.
    public async Task Refresh(CancellationToken ct)
    {
        if (BackupCatalog.Manifests(await blobs.List(ct)).FirstOrDefault() is { Name: not null } newest)
            monitor.Loaded(await BackupCatalog.Read(blobs, newest.Blob.Name, ct));
    }
}
