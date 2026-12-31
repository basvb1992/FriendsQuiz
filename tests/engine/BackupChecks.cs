using System.IO.Compression;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using Azure;
using Azure.Data.Tables;
using FriendsQuiz;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

// The nightly table export and the restore tool, against in-memory fakes of the table and blob services (the real ones are thin wrappers in
// BackupAzure.cs): export, wipe and restore give the same rows; a changed file is found by the manifest; retention keeps the newest
// manifests; two runs never overlap; a failure leaves nothing behind and says nothing about the rows.
internal static class BackupChecks
{
    private static readonly DateTimeOffset Start = new(2026, 5, 1, 1, 15, 0, TimeSpan.Zero);
    private const string Mail = "secret.person@example.test";

    public static async Task Run()
    {
        Settings();
        Schedule();
        Failures();
        await RoundTrip();
        await Tampering();
        await Retention();
        await Lease();
        await Failing();
    }

    private static void Settings()
    {
        var off = BackupSettings.From(Config());
        Check(off is { Enabled: false, RetentionDays: 35, Container: "backups", BlobEndpoint: null } && off.Time == new TimeOnly(3, 15),
            "Without any setting the backup is off, at 03:15, for 35 days, in the container 'backups'.");
        foreach (var value in new[] { "true", "TRUE", " 1 " }) Check(BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_ENABLED", value))).Enabled, $"'{value}' switches the backup on.");
        foreach (var value in new[] { "", "false", "0", "yes", "on", "tru" }) Check(!BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_ENABLED", value))).Enabled, $"'{value}' leaves the backup off.");

        Check(BackupSettings.ParseTime("4") == new TimeOnly(4, 0) && BackupSettings.ParseTime("23:59") == new TimeOnly(23, 59) && BackupSettings.ParseTime("03:05") == new TimeOnly(3, 5),
            "A time can be an hour or hour:minute.");
        foreach (var value in new[] { "24:00", "3:5", "12:60", "abc", "", "-1" }) Check(BackupSettings.ParseTime(value) == new TimeOnly(3, 15), $"The time '{value}' falls back to the default.");

        foreach (var value in new[] { "0", "-1", "abc", "99999", "" }) Check(BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_RETENTION_DAYS", value))).RetentionDays == 35, $"Retention '{value}' falls back to 35 days.");
        Check(BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_RETENTION_DAYS", "7"))).RetentionDays == 7, "A valid retention is used.");
        Check(BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_CONTAINER", "my-backups"))).Container == "my-backups" &&
              BackupSettings.From(Config(("FRIENDSQUIZ_BACKUP_CONTAINER", "Bad_Name"))).Container == "backups", "A container name that is not valid falls back to the default.");
        Check(BackupSettings.ParseZone("Nowhere/Land") == TimeZoneInfo.Utc, "An unknown time zone falls back to UTC instead of failing.");

        Check(BackupSettings.ResolveBlobEndpoint(null, "https://acct.table.core.windows.net") == new Uri("https://acct.blob.core.windows.net/"), "The blob endpoint follows from the table endpoint.");
        Check(BackupSettings.ResolveBlobEndpoint("https://other.blob.core.windows.net", "https://acct.table.core.windows.net") == new Uri("https://other.blob.core.windows.net"), "An explicit blob endpoint wins.");
        Check(BackupSettings.ResolveBlobEndpoint(null, "http://127.0.0.1:10002/devstoreaccount1") is null && BackupSettings.ResolveBlobEndpoint(null, null) is null,
            "A table endpoint that is not an Azure one gives no blob endpoint.");
    }

    private static void Schedule()
    {
        var utc = TimeZoneInfo.Utc;
        var time = new TimeOnly(3, 15);
        var slot = new DateTimeOffset(2026, 5, 1, 3, 15, 0, TimeSpan.Zero);
        Check(BackupSchedule.Previous(slot.AddHours(2), time, utc) == slot && BackupSchedule.Previous(slot.AddHours(-2), time, utc) == slot.AddDays(-1),
            "The previous slot is the newest one that has passed.");
        Check(BackupSchedule.Next(slot.AddHours(2), time, utc) == slot.AddDays(1) && BackupSchedule.Next(slot.AddHours(-2), time, utc) == slot, "The next slot is the first one ahead.");

        var now = slot.AddHours(1);
        Check(BackupSchedule.Due(now, null, null, time, utc), "A backup that never ran is due after the slot.");
        Check(!BackupSchedule.Due(now, slot.AddMinutes(5), slot.AddMinutes(1), time, utc), "A success after the slot means nothing is due.");
        Check(BackupSchedule.Due(now, slot.AddDays(-1).AddMinutes(5), slot.AddDays(-1), time, utc), "Yesterday's success does not cover today's slot.");
        Check(!BackupSchedule.Due(now, null, now.AddMinutes(-30), time, utc) && BackupSchedule.Due(now, null, now.AddMinutes(-61), time, utc),
            "After a failed attempt the next try waits an hour.");
        Check(BackupSchedule.Due(now, null, slot.AddDays(-1), time, utc), "An attempt from before the slot does not hold up a new one.");
        Check(!BackupSchedule.Due(slot.AddHours(-1), slot.AddDays(-1).AddMinutes(5), null, time, utc), "Before the slot the success of the previous slot is enough.");

        if (Amsterdam() is not { } zone)
        {
            Console.WriteLine("(no time zone data: the daylight saving checks of the backup schedule are skipped)");
            return;
        }
        Check(BackupSchedule.Slot(new(2026, 5, 1), time, zone) == new DateTimeOffset(2026, 5, 1, 1, 15, 0, TimeSpan.Zero), "03:15 in summer is 01:15 UTC.");
        Check(BackupSchedule.Slot(new(2026, 1, 15), time, zone) == new DateTimeOffset(2026, 1, 15, 2, 15, 0, TimeSpan.Zero), "03:15 in winter is 02:15 UTC.");
        Check(BackupSchedule.Slot(new(2026, 3, 29), new TimeOnly(2, 30), zone) == new DateTimeOffset(2026, 3, 29, 1, 0, 0, TimeSpan.Zero),
            "A time that does not exist when the clock jumps forward runs right after the jump.");
        Check(BackupSchedule.Slot(new(2026, 10, 25), new TimeOnly(2, 30), zone) == new DateTimeOffset(2026, 10, 25, 0, 30, 0, TimeSpan.Zero),
            "A time that happens twice when the clock goes back runs the first time.");
        Check(BackupSchedule.Next(new DateTimeOffset(2026, 3, 28, 12, 0, 0, TimeSpan.Zero), time, zone) == new DateTimeOffset(2026, 3, 29, 1, 15, 0, TimeSpan.Zero) &&
              BackupSchedule.Next(new DateTimeOffset(2026, 3, 29, 12, 0, 0, TimeSpan.Zero), time, zone) == new DateTimeOffset(2026, 3, 30, 1, 15, 0, TimeSpan.Zero),
            "The slots around the change to summer time are 24 hours of wall clock apart.");
    }

    private static TimeZoneInfo? Amsterdam()
    {
        foreach (var id in new[] { "Europe/Amsterdam", "W. Europe Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException)
            {
            }
        }
        return null;
    }

    private static void Failures()
    {
        Check(BackupFailures.Classify(new RequestFailedException(403, "x", "AuthorizationPermissionMismatch", null)) == "denied" &&
              BackupFailures.Classify(new RequestFailedException(401, "x")) == "denied", "A refused identity is 'denied'.");
        Check(BackupFailures.Classify(new RequestFailedException(404, "x", "ContainerNotFound", null)) == "container-missing", "A missing container is its own word.");
        Check(BackupFailures.Classify(new RequestFailedException(404, "x", "BlobNotFound", null)) == "other", "Any other 404 is 'other'.");
        Check(BackupFailures.Classify(new RequestFailedException(503, "x")) == "unreachable" && BackupFailures.Classify(new IOException("x")) == "unreachable" &&
              BackupFailures.Classify(new HttpRequestException("x")) == "unreachable", "A service that does not answer is 'unreachable'.");
        Check(BackupFailures.Classify(new OperationCanceledException()) == "timeout" && BackupFailures.Classify(new BackupLeaseLost()) == "lease-lost" &&
              BackupFailures.Classify(new InvalidOperationException("secret")) == "other", "Timeouts, a lost lease and the rest each get a fixed word.");
        Check(BackupFailures.Known("Server=tcp;Password=x") == "other" && BackupFailures.Known("denied") == "denied" && BackupFailures.Known(null) is null, "Only fixed words survive.");
    }

    private static async Task RoundTrip()
    {
        var source = Seed();
        var blobs = new FakeBlobs();
        var log = new ListLogger();
        var monitor = new BackupMonitor(true, 35);
        var outcome = await Exporter(source, blobs, new(Start), monitor, log).Run(true, CancellationToken.None);
        Check(outcome == new BackupOutcome("ok"), "The export of a small account succeeds.");

        var run = BackupNames.RunId(Start);
        string[] tables = ["FriendsQuizEmpty", "FriendsQuizGames", "FriendsQuizHosts"];
        var expected = tables.Select(table => $"2026/05/01/{table}-{run}.jsonl.gz").Append($"2026/05/01/manifest-{run}.json").Append(BackupNames.LockBlob).Order().ToArray();
        Check(blobs.Files.Keys.Order().SequenceEqual(expected), "The container holds one file per app table, the manifest and the lock; a table of something else is not exported.");

        var manifest = await BackupCatalog.Read(blobs, $"2026/05/01/manifest-{run}.json", CancellationToken.None);
        Check(manifest.Tables.Select(file => file.Table).SequenceEqual(tables) && manifest.TotalRows == source.Count("FriendsQuizGames") + source.Count("FriendsQuizHosts") &&
              manifest.StartedUtc == Start && manifest.RunId == run, "The manifest lists every table with the run id and the total row count.");
        foreach (var file in manifest.Tables)
        {
            var bytes = blobs.Files[file.Blob];
            Check(file.Sha256 == Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant() && file.Bytes == bytes.Length, $"The manifest has the SHA-256 and size of {file.Table}.");
            Check(file.Rows == ReadLines(bytes).Count && file.Rows == source.Count(file.Table), $"The manifest has the row count of {file.Table}.");
        }
        var emptyFile = manifest.Tables.Single(file => file.Table == "FriendsQuizEmpty");
        Check(emptyFile.Rows == 0 && blobs.Files[emptyFile.Blob] is [0x1f, 0x8b, ..] && ReadLines(blobs.Files[emptyFile.Blob]).Count == 0,
            "An empty table is exported as a valid gzip file without rows.");

        var first = source.Rows("FriendsQuizHosts").First();
        var exported = BackupLines.Parse(ReadLines(blobs.Files[manifest.Tables.Single(file => file.Table == "FriendsQuizHosts").Blob])[0], withSystem: true);
        Check(exported.PartitionKey == first.PartitionKey && exported.RowKey == first.RowKey && exported["Timestamp"] is DateTimeOffset stamp && stamp == (DateTimeOffset)first["Timestamp"] &&
              exported["odata.etag"] as string == first["odata.etag"] as string, "An exported line keeps PartitionKey, RowKey, Timestamp and ETag.");

        var status = monitor.Read();
        Check(status is { Running: false, Failure: null, Rows: > 0 } && status.LastSuccessUtc == manifest.FinishedUtc && status.Tables.Length == 3, "The monitor knows the result of the run.");
        Check(log.Lines.Count > 0 && log.Lines.All(line => !line.Contains("example.test") && !line.Contains("secret") && !line.Contains("Ünï") && !line.Contains("FriendsQuizHosts-")) && !log.Exceptions,
            "The log has counts and no row content, file names or exception objects.");

        var target = new FakeTables();
        var said = new List<string>();
        var report = await BackupRestore.Run(blobs, target, new("latest", [], false, false), said.Add, CancellationToken.None);
        foreach (var table in tables) Check(Dump(target, table).SequenceEqual(Dump(source, table)), $"{table} is identical after export, wipe and restore.");
        Check(!target.Data.ContainsKey("Unrelated") && report is { DryRun: false } && report.Tables.Sum(table => table.Written) == manifest.TotalRows && target.Data["FriendsQuizEmpty"].Count == 0,
            "A table of something else is not restored and the empty table is created.");
        Check(said.All(line => !line.Contains("example.test") && !line.Contains("secret")), "The restore reports counts only.");

        var host = target.Rows("FriendsQuizHosts").First();
        Check(host["Big"] is 9_007_199_254_740_993L && host["Min"] is long.MinValue && host["Small"] is int.MinValue && host["Ratio"] is double ratio && ratio == 0.1 + 0.2 &&
              host["Max"] is double.MaxValue && host["Nan"] is double nan && double.IsNaN(nan) && host["Inf"] is double.NegativeInfinity && host["Negzero"] is double zero && double.IsNegative(zero) &&
              host["Flag"] is true && host["Off"] is false && host["Empty"] is "" && host["Created"] is DateTimeOffset created && created == (DateTimeOffset)source.Rows("FriendsQuizHosts").First()["Created"] &&
              host["Key"] is Guid key && key == Guid.Parse("6f9619ff-8b86-d011-b42d-00c04fc964ff") && host["Blob"] is byte[] { Length: 5 } blob && blob[4] == 255 && host["NoBytes"] is byte[] { Length: 0 } &&
              !host.ContainsKey("Gone") && host["Name"] is string name && name == (string)first["Name"], "Typed columns, special characters and absent columns come back as they were.");

        var again = await Refused(() => BackupRestore.Run(blobs, target, new("latest", [], false, false), _ => { }, CancellationToken.None));
        Check(again.Contains("FriendsQuizGames") && again.Contains("--force") && Dump(target, "FriendsQuizHosts").SequenceEqual(Dump(source, "FriendsQuizHosts")),
            "A table that already has rows is refused without --force and left alone.");
        target.Put("FriendsQuizHosts", new TableEntity("host", "extra") { ["Note"] = "not in the backup" });
        await BackupRestore.Run(blobs, target, new("latest", [], false, true), _ => { }, CancellationToken.None);
        Check(Dump(target, "FriendsQuizGames").SequenceEqual(Dump(source, "FriendsQuizGames")) && target.Count("FriendsQuizHosts") == source.Count("FriendsQuizHosts") + 1,
            "With --force the rows of the backup replace the rows with the same key and other rows stay.");

        var partial = new FakeTables();
        partial.Put("FriendsQuizHosts", new TableEntity("host", "one") { ["Note"] = "x" });
        var refused = await Refused(() => BackupRestore.Run(blobs, partial, new("latest", [], false, false), _ => { }, CancellationToken.None));
        Check(refused.Contains("FriendsQuizHosts") && partial.Data.Keys.SequenceEqual(["FriendsQuizHosts"]) && partial.Count("FriendsQuizHosts") == 1,
            "Every table is checked before the first one is written: nothing is restored when one is not empty.");

        var dry = new FakeTables();
        var preview = await BackupRestore.Run(blobs, dry, new($"2026/05/01/manifest-{run}.json", [], true, false), _ => { }, CancellationToken.None);
        Check(dry.Data.Count == 0 && preview.DryRun && preview.Tables.Sum(table => table.Rows) == manifest.TotalRows && preview.Tables.All(table => table.Written == 0),
            "A dry run checks the backup and writes nothing; a manifest can be named.");
        Check((await Refused(() => BackupRestore.Run(blobs, target, new("latest", [], true, false), _ => { }, CancellationToken.None))).Contains("--force"), "A dry run also refuses a target that has rows.");

        var one = new FakeTables();
        await BackupRestore.Run(blobs, one, new("latest", ["FriendsQuizHosts"], false, false), _ => { }, CancellationToken.None);
        Check(one.Data.Keys.SequenceEqual(["FriendsQuizHosts"]), "--table restores only that table.");
        Check((await Refused(() => BackupRestore.Run(blobs, new FakeTables(), new("latest", ["FriendsQuizNope"], false, false), _ => { }, CancellationToken.None))).Contains("FriendsQuizNope"),
            "A table that is not in the manifest is refused.");

        var follow = new BackupMonitor(true, 35);
        await Exporter(new FakeTables(), blobs, new(Start.AddHours(5)), follow, new ListLogger()).Refresh(CancellationToken.None);
        Check(follow.Read() is { LastSuccessUtc: { } at, Rows: > 0 } && at == manifest.FinishedUtc && SystemStatus.Backup(follow.Read(), manifest.FinishedUtc.AddHours(1)) is { Status: "ok", Code: "ok" },
            "An instance that did not make the backup learns about it from the newest manifest.");
    }

    private static async Task Tampering()
    {
        var source = Seed();
        var blobs = new FakeBlobs();
        await Exporter(source, blobs, new(Start), new(true, 35), new ListLogger()).Run(true, CancellationToken.None);
        var name = BackupNames.Manifest(Start);
        var manifest = await BackupCatalog.Read(blobs, name, CancellationToken.None);
        var hosts = manifest.Tables.Single(file => file.Table == "FriendsQuizHosts");

        await Tamper("a flipped byte", copy => copy.Files[hosts.Blob][copy.Files[hosts.Blob].Length / 2] ^= 0xFF, "SHA-256");
        await Tamper("a truncated file", copy => copy.Files[hosts.Blob] = copy.Files[hosts.Blob][..^5], "SHA-256");
        await Tamper("an appended file", copy => copy.Files[hosts.Blob] = [.. copy.Files[hosts.Blob], 1, 2, 3], "SHA-256");
        await Tamper("a wrong hash", copy => Replace(copy, manifest, hosts with { Sha256 = new string('0', 64) }), "SHA-256");
        await Tamper("a file that is gone", copy => copy.Files.Remove(hosts.Blob), "ontbreekt");
        await Tamper("a wrong row count", copy => Replace(copy, manifest, hosts with { Rows = hosts.Rows + 1 }), "aantal rijen");
        await Tamper("a table of something else", copy => Replace(copy, manifest, hosts with { Table = "Unrelated" }), "ongeldig");
        await Tamper("a path outside the container", copy => Replace(copy, manifest, hosts with { Blob = "../../hosts.jsonl.gz" }), "ongeldig");
        await Tamper("a manifest that is not JSON", copy => copy.Files[name] = Encoding.UTF8.GetBytes("{not json"), "ongeldig");
        await Tamper("a manifest of another run", copy => copy.Files[name] = BackupCatalog.Write(manifest with { RunId = "20200101T000000Z" }), "ongeldig");
        await Tamper("a table listed twice", copy => copy.Files[name] = BackupCatalog.Write(manifest with { Tables = [.. manifest.Tables, hosts] }), "ongeldig");
        await Tamper("a line that cannot be read", copy =>
        {
            var bad = Gzip("{\"PartitionKey\":\"a\",\"RowKey\":\"b\",\"X\":\"1\",\"X@odata.type\":\"Edm.Nope\"}\n");
            copy.Files[hosts.Blob] = bad;
            Replace(copy, manifest, hosts with { Rows = 1, Bytes = bad.Length, Sha256 = Convert.ToHexString(SHA256.HashData(bad)).ToLowerInvariant() });
        }, "niet te lezen");

        var target = new FakeTables();
        var missing = await Refused(() => BackupRestore.Run(blobs, target, new("2026/05/02/manifest-20260502T000000Z.json", [], false, false), _ => { }, CancellationToken.None));
        Check(missing.Contains("manifest") && target.Data.Count == 0, "A manifest that does not exist is reported.");
        Check((await Refused(() => BackupRestore.Run(new FakeBlobs(), target, new("latest", [], false, false), _ => { }, CancellationToken.None))).Contains("manifest"), "A source without any manifest is reported.");

        async Task Tamper(string what, Action<FakeBlobs> change, string expect)
        {
            var copy = blobs.Copy();
            change(copy);
            var empty = new FakeTables();
            var message = await Refused(() => BackupRestore.Run(copy, empty, new("latest", [], false, false), _ => { }, CancellationToken.None));
            Check(message.Contains(expect), $"{what}: the restore stops with '{expect}' (got '{message}').");
            Check(empty.Data.Count == 0, $"{what}: nothing is written.");
            Check(!message.Contains("example.test") && !message.Contains("secret"), $"{what}: the message has no row content.");
        }
    }

    private static void Replace(FakeBlobs copy, BackupManifest manifest, BackupFile file) =>
        copy.Files[BackupNames.Manifest(manifest.StartedUtc)] = BackupCatalog.Write(manifest with { Tables = [.. manifest.Tables.Select(item => item.Table == "FriendsQuizHosts" ? file : item)] });

    private static async Task Retention()
    {
        var now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
        var blobs = new FakeBlobs();
        foreach (var age in new[] { 1, 10, 40, 50, 60, 90 }) AddRun(blobs, now.AddDays(-age), true);
        AddRun(blobs, now.AddDays(-3), false);
        AddRun(blobs, now.AddHours(-2), false);
        string[] foreign = [BackupNames.LockBlob, "readme.txt", "2026/05/01/other.bin", "2026/05/01/manifest-bad.json", "2020/01/01/FriendsQuizGames-20200101T000000Z.jsonl.gz.old"];
        foreach (var name in foreign) blobs.Files[name] = [1];

        var exporter = Exporter(new FakeTables(), blobs, new(now), new(true, 35), new ListLogger());
        var removed = await exporter.Prune(now, CancellationToken.None);
        Check(removed == 3 * 3 + 2, "Three old runs with a manifest and one old run without are removed.");
        foreach (var age in new[] { 1, 10, 40 }) Check(blobs.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-age))) && blobs.Files.ContainsKey(BackupNames.Data("FriendsQuizGames", now.AddDays(-age))), $"The run of {age} days ago stays.");
        foreach (var age in new[] { 50, 60, 90 }) Check(!blobs.Files.Keys.Any(name => name.StartsWith(BackupNames.Day(now.AddDays(-age)), StringComparison.Ordinal)), $"The run of {age} days ago is gone.");
        Check(blobs.Files.ContainsKey(BackupNames.Data("FriendsQuizGames", now.AddHours(-2))) && !blobs.Files.ContainsKey(BackupNames.Data("FriendsQuizGames", now.AddDays(-3))),
            "A run without a manifest is removed after a day, not while it may still be running.");
        Check(foreign.All(blobs.Files.ContainsKey), "The lock and anything that is not shaped like a backup file are never touched.");
        foreach (var age in new[] { 50, 60, 90 })
            Check(blobs.Deleted.IndexOf(BackupNames.Manifest(now.AddDays(-age))) < blobs.Deleted.IndexOf(BackupNames.Data("FriendsQuizHosts", now.AddDays(-age))), $"The manifest of {age} days ago goes before its files.");
        Check(await exporter.Prune(now, CancellationToken.None) == 0, "Pruning twice removes nothing more.");

        var ancient = new FakeBlobs();
        foreach (var age in new[] { 100, 200, 300, 400, 500 }) AddRun(ancient, now.AddDays(-age), true);
        await Exporter(new FakeTables(), ancient, new(now), new(true, 1), new ListLogger()).Prune(now, CancellationToken.None);
        Check(ancient.Files.Keys.Count(name => BackupNames.Parse(name) is { Kind: BackupKind.Manifest }) == 3 &&
              new[] { 100, 200, 300 }.All(age => ancient.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-age)))) && new[] { 400, 500 }.All(age => !ancient.Files.Keys.Any(name => name.StartsWith(BackupNames.Day(now.AddDays(-age)), StringComparison.Ordinal))),
            "Even when everything is older than the retention the newest three manifests and their files stay.");

        var few = new FakeBlobs();
        AddRun(few, now.AddDays(-400), true);
        AddRun(few, now.AddDays(-300), true);
        await Exporter(new FakeTables(), few, new(now), new(true, 1), new ListLogger()).Prune(now, CancellationToken.None);
        Check(few.Deleted.Count == 0, "Fewer than three backups are never pruned.");

        var running = new FakeBlobs();
        foreach (var age in new[] { 40, 50, 60, 70 }) AddRun(running, now.AddDays(-age), true);
        var outcome = await Exporter(Seed(), running, new(now), new(true, 35), new ListLogger()).Run(true, CancellationToken.None);
        Check(outcome.Result == "ok" && running.Files.ContainsKey(BackupNames.Manifest(now)) && running.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-40))) && running.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-50))) &&
              !running.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-60))) && !running.Files.ContainsKey(BackupNames.Manifest(now.AddDays(-70))),
            "A run prunes afterwards and keeps itself and the two before it.");

        var failing = new FakeBlobs { DeleteError = new IOException("pii " + Mail) };
        foreach (var age in new[] { 40, 50, 60, 70 }) AddRun(failing, now.AddDays(-age), true);
        var log = new ListLogger();
        var monitor = new BackupMonitor(true, 35);
        var result = await Exporter(Seed(), failing, new(now), monitor, log).Run(true, CancellationToken.None);
        Check(result.Result == "ok" && monitor.Read().Failure is null && log.Lines.Any(line => line.StartsWith("Warning", StringComparison.Ordinal)) && log.Lines.All(line => !line.Contains("example.test")),
            "Pruning that fails is a warning: the backup itself is still good.");
    }

    private static void AddRun(FakeBlobs blobs, DateTimeOffset at, bool manifest)
    {
        foreach (var table in new[] { "FriendsQuizGames", "FriendsQuizHosts" }) blobs.Files[BackupNames.Data(table, at)] = [1];
        if (manifest) blobs.Files[BackupNames.Manifest(at)] = [1];
    }

    private static async Task Lease()
    {
        var blobs = new FakeBlobs();
        var tables = Seed();
        var reading = new TaskCompletionSource();
        var gate = new TaskCompletionSource();
        tables.BeforeRead = async (_, ct) =>
        {
            reading.TrySetResult();
            await gate.Task.WaitAsync(ct);
        };
        var firstMonitor = new BackupMonitor(true, 35);
        var first = Exporter(tables, blobs, new(Start), firstMonitor, new ListLogger()).Run(true, CancellationToken.None);
        await reading.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Check(firstMonitor.Read().Running, "The monitor shows that a run is going on.");

        var secondMonitor = new BackupMonitor(true, 35);
        var before = blobs.Files.Count;
        var second = await Exporter(Seed(), blobs, new(Start.AddMinutes(1)), secondMonitor, new ListLogger()).Run(true, CancellationToken.None);
        Check(second == new BackupOutcome("busy") && blobs.Files.Count == before && secondMonitor.Read() is { Running: false, Failure: null, LastAttemptUtc: null },
            "A second run while the first is going on does nothing, writes nothing and is not a failure.");

        gate.SetResult();
        Check((await first.WaitAsync(TimeSpan.FromSeconds(10))).Result == "ok" && !blobs.Leased, "The first run finishes and releases the lease.");
        Check((await Exporter(Seed(), blobs, new(Start.AddMinutes(1)), new(true, 35), new ListLogger()).Run(true, CancellationToken.None)).Result == "ok", "After that another run can take the lease.");

        var recentBlobs = new FakeBlobs();
        var recent = new BackupMonitor(true, 35);
        Check((await Exporter(Seed(), recentBlobs, new(Start), recent, new ListLogger()).Run(false, CancellationToken.None)).Result == "ok", "A scheduled run makes a backup.");
        var count = recentBlobs.Files.Count;
        Check((await Exporter(Seed(), recentBlobs, new(Start.AddMinutes(10)), new(true, 35), new ListLogger()).Run(false, CancellationToken.None)).Result == "recent" && recentBlobs.Files.Count == count,
            "A scheduled run right after another instance's backup does nothing.");
        Check((await Exporter(Seed(), recentBlobs, new(Start.AddMinutes(10)), new(true, 35), new ListLogger()).Run(true, CancellationToken.None)).Result == "ok" && recentBlobs.Files.Count > count,
            "A run an administrator asks for always runs.");
        Check((await Exporter(Seed(), recentBlobs, new(Start.AddMinutes(45)), new(true, 35), new ListLogger()).Run(false, CancellationToken.None)).Result == "ok", "After half an hour a scheduled run is allowed again.");

        var lostBlobs = new FakeBlobs { RenewFails = true };
        var lostTables = Seed();
        lostTables.BeforeRead = (_, ct) => Task.Delay(Timeout.Infinite, ct);
        var lostMonitor = new BackupMonitor(true, 35);
        var lost = await new BackupExporter(lostTables, lostBlobs, Options(35), lostMonitor, new FakeClock(Start), new ListLogger()) { RenewEvery = TimeSpan.FromMilliseconds(20) }
            .Run(true, CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(10));
        Check(lost == new BackupOutcome("failed", "lease-lost") && lostMonitor.Read().Failure == "lease-lost" && !lostBlobs.Files.Keys.Any(name => BackupNames.Parse(name) is not null) && !lostBlobs.Leased,
            "A run that loses its lease stops, leaves no backup files and is a 'lease-lost' failure.");

        var stop = new CancellationTokenSource();
        var stopBlobs = new FakeBlobs();
        var stopTables = Seed();
        var stopMonitor = new BackupMonitor(true, 35);
        stopTables.BeforeRead = async (_, ct) =>
        {
            await stop.CancelAsync();
            await Task.Delay(Timeout.Infinite, ct);
        };
        try
        {
            await Exporter(stopTables, stopBlobs, new(Start), stopMonitor, new ListLogger()).Run(true, stop.Token).WaitAsync(TimeSpan.FromSeconds(10));
            Check(false, "A run that is cancelled by the app stopping throws.");
        }
        catch (OperationCanceledException)
        {
        }
        Check(stopMonitor.Read() is { Running: false, Failure: null } && !stopBlobs.Files.Keys.Any(name => BackupNames.Parse(name) is not null) && !stopBlobs.Leased,
            "An app that stops in the middle of a run leaves no files, no failure and no lease.");

        var down = new FakeBlobs { LeaseError = new IOException("pii " + Mail) };
        var downLog = new ListLogger();
        var downMonitor = new BackupMonitor(true, 35);
        var downResult = await Exporter(Seed(), down, new(Start), downMonitor, downLog).Run(true, CancellationToken.None);
        Check(downResult == new BackupOutcome("failed", "unreachable") && downMonitor.Read().Failure == "unreachable" && downLog.Lines.All(line => !line.Contains("example.test")),
            "Storage that cannot be reached is a failure with a fixed word.");
    }

    private static async Task Failing()
    {
        var tables = Seed();
        var blobs = new FakeBlobs();
        var log = new ListLogger();
        var monitor = new BackupMonitor(true, 35);
        tables.BeforeRead = (table, _) => table == "FriendsQuizHosts" ? throw new InvalidOperationException("row pii " + Mail) : Task.CompletedTask;
        var outcome = await Exporter(tables, blobs, new(Start), monitor, log).Run(true, CancellationToken.None);
        Check(outcome == new BackupOutcome("failed", "other") && monitor.Read() is { Failure: "other", LastSuccessUtc: null, Running: false }, "A table that cannot be read fails the run with a fixed word.");
        Check(blobs.Files.Keys.All(name => BackupNames.Parse(name) is null) && !blobs.Leased, "A failed run leaves no data file and no manifest, so nothing looks like a backup.");
        Check(log.Lines.Count > 0 && log.Lines.All(line => !line.Contains("example.test") && !line.Contains("pii") && !line.Contains("Ünï")) && !log.Exceptions &&
              log.Lines.Any(line => line.StartsWith("Error", StringComparison.Ordinal) && line.Contains("other") && line.Contains("FriendsQuizHosts")),
            "The failure is logged with the table name and the fixed word, without the exception text or any row.");
        Check(SystemStatus.Backup(monitor.Read(), Start) is { Status: "bad", Code: "failed", Detail: "other" }, "A failed run turns the system tab light red.");

        tables.BeforeRead = null;
        var fixedRun = await Exporter(tables, blobs, new(Start.AddMinutes(61)), monitor, log).Run(false, CancellationToken.None);
        Check(fixedRun.Result == "ok" && monitor.Read() is { Failure: null, LastSuccessUtc: not null }, "The next run succeeds and clears the failure.");

        var unsupported = Seed();
        unsupported.Put("FriendsQuizGames", new TableEntity("odd", "row") { ["Money"] = 1.5m });
        var oddBlobs = new FakeBlobs();
        var odd = await Exporter(unsupported, oddBlobs, new(Start), new(true, 35), new ListLogger()).Run(true, CancellationToken.None);
        Check(odd.Result == "failed" && oddBlobs.Files.Keys.All(name => BackupNames.Parse(name) is null), "A column of a type the export cannot keep fails the run instead of losing data silently.");

        var now = Start.AddHours(30);
        BackupStatus Status(DateTimeOffset? success, string? failure = null, bool enabled = true) => new(enabled, false, success, success, failure, 7, [new("FriendsQuizGames", 7)], 35);
        Check(SystemStatus.Backup(Status(null, enabled: false), now) is null && SystemStatus.Backup(null, now) is null, "A backup that is off has no line on the system tab.");
        Check(SystemStatus.Backup(Status(null), now) is { Status: "warn", Code: "never" }, "A backup that is on and never ran is a note.");
        Check(SystemStatus.Backup(Status(now.AddHours(-1)), now) is { Status: "ok", Code: "ok" } && SystemStatus.Backup(Status(now.AddHours(-26)), now) is { Status: "ok" } &&
              SystemStatus.Backup(Status(now.AddHours(-27)), now) is { Status: "warn", Code: "late" } && SystemStatus.Backup(Status(now.AddHours(-50)), now) is { Status: "warn" } &&
              SystemStatus.Backup(Status(now.AddHours(-51)), now) is { Status: "bad", Code: "stale" }, "The age of the last success sets the light: up to 26 hours, up to 50 hours, older.");
        Check(SystemStatus.Backup(Status(now.AddHours(-1), "denied"), now) is { Status: "bad", Code: "failed", Detail: "denied" } &&
              SystemStatus.Backup(Status(now.AddHours(-1), "Server=tcp;Key=1"), now) is { Detail: "other" }, "A failure is a problem at once and only a fixed word is shown.");
    }

    private static List<string> Dump(FakeTables tables, string table) => [.. tables.Rows(table).Select(entity => Encoding.UTF8.GetString(BackupLines.Line(entity, withSystem: false)))];

    private static List<string> ReadLines(byte[] gz)
    {
        using var gzip = new GZipStream(new MemoryStream(gz), CompressionMode.Decompress);
        using var reader = new StreamReader(gzip, new UTF8Encoding(false));
        var lines = new List<string>();
        while (reader.ReadLine() is { } line) lines.Add(line);
        return lines;
    }

    private static byte[] Gzip(string text)
    {
        var memory = new MemoryStream();
        using (var gzip = new GZipStream(memory, CompressionLevel.Optimal, leaveOpen: true)) gzip.Write(Encoding.UTF8.GetBytes(text));
        return memory.ToArray();
    }

    private static async Task<string> Refused(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch (BackupRestoreException error)
        {
            return error.Message;
        }
        throw new InvalidOperationException("The restore had to be refused and was not.");
    }

    private static IConfiguration Config(params (string Key, string Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(pair => new KeyValuePair<string, string?>(pair.Key, pair.Value))).Build();

    private static BackupSettings Options(int retention) => new(true, new TimeOnly(3, 15), TimeZoneInfo.Utc, retention, "backups", null);

    private static BackupExporter Exporter(FakeTables tables, FakeBlobs blobs, FakeClock clock, BackupMonitor monitor, ListLogger log) =>
        new(tables, blobs, Options(monitor.Read().RetentionDays), monitor, clock, log);

    private static FakeTables Seed()
    {
        var tables = new FakeTables();
        tables.Put("FriendsQuizHosts", new TableEntity("host", "ana@example.test")
        {
            ["Name"] = "Ünïcode 🎉 “quotes” 'single' \"double\" back\\slash\r\nnew\tline\u2028sep </script> \0 end",
            ["Mail"] = Mail,
            ["Empty"] = "",
            ["Flag"] = true,
            ["Off"] = false,
            ["Small"] = int.MinValue,
            ["Big"] = 9_007_199_254_740_993L,
            ["Min"] = long.MinValue,
            ["Ratio"] = 0.1 + 0.2,
            ["Max"] = double.MaxValue,
            ["Nan"] = double.NaN,
            ["Inf"] = double.NegativeInfinity,
            ["Negzero"] = -0.0,
            ["Created"] = new DateTimeOffset(2026, 4, 30, 21, 59, 58, TimeSpan.FromHours(2)).AddTicks(1234567),
            ["Key"] = Guid.Parse("6f9619ff-8b86-d011-b42d-00c04fc964ff"),
            ["Blob"] = new byte[] { 0, 1, 2, 254, 255 },
            ["NoBytes"] = Array.Empty<byte>(),
            ["Gone"] = null,
        });
        tables.Put("FriendsQuizHosts", new TableEntity("host", "bo@example.test") { ["Name"] = "Bo", ["Count"] = 2 });
        for (var i = 0; i < 250; i++) tables.Put("FriendsQuizGames", new TableEntity("ROOM1", $"p{i:D4}") { ["Score"] = i, ["Mail"] = Mail });
        for (var i = 0; i < 30; i++)
            for (var j = 0; j < 3; j++) tables.Put("FriendsQuizGames", new TableEntity($"ROOM{i + 2:D2}", $"r{j}") { ["Round"] = (long)j, ["Answer"] = $"antwoord {i}/{j} ñ" });
        tables.Create("FriendsQuizEmpty", CancellationToken.None);
        tables.Put("Unrelated", new TableEntity("x", "y") { ["Note"] = "someone else's table" });
        return tables;
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private sealed class FakeClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class ListLogger : ILogger<BackupExporter>
    {
        public readonly List<string> Lines = [];
        public bool Exceptions;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            lock (Lines) Lines.Add($"{logLevel}: {formatter(state, exception)}");
            if (exception is not null) Exceptions = true;
        }
    }

    private sealed class FakeTables : IBackupTables
    {
        public readonly Dictionary<string, List<TableEntity>> Data = [];
        public Func<string, CancellationToken, Task>? BeforeRead;
        private int _version;

        public IEnumerable<TableEntity> Rows(string table) =>
            Data[table].OrderBy(entity => entity.PartitionKey, StringComparer.Ordinal).ThenBy(entity => entity.RowKey, StringComparer.Ordinal);

        public long Count(string table) => Data.TryGetValue(table, out var rows) ? rows.Count : 0;

        public void Put(string table, TableEntity entity)
        {
            if (!Data.TryGetValue(table, out var rows)) Data[table] = rows = [];
            var stored = new TableEntity(entity);
            _version++;
            stored["Timestamp"] = new DateTimeOffset(2030, 1, 1, 0, 0, 0, TimeSpan.Zero).AddSeconds(_version);
            stored["odata.etag"] = $"W/\"datetime'{_version}'\"";
            rows.RemoveAll(row => row.PartitionKey == entity.PartitionKey && row.RowKey == entity.RowKey);
            rows.Add(stored);
        }

        public Task<IReadOnlyList<string>> List(CancellationToken ct) => Task.FromResult<IReadOnlyList<string>>([.. Data.Keys]);

        public async IAsyncEnumerable<TableEntity> Read(string table, [EnumeratorCancellation] CancellationToken ct)
        {
            if (BeforeRead is not null) await BeforeRead(table, ct);
            foreach (var row in Rows(table).ToList()) yield return new TableEntity(row);
        }

        public Task<long> Count(string table, CancellationToken ct) => Task.FromResult(Count(table));

        public Task<bool> HasRows(string table, CancellationToken ct) => Task.FromResult(Count(table) > 0);

        public Task Create(string table, CancellationToken ct)
        {
            Data.TryAdd(table, []);
            return Task.CompletedTask;
        }

        public Task Upsert(string table, IReadOnlyList<TableEntity> batch, CancellationToken ct)
        {
            if (batch.Count is 0 or > 100 || batch.Any(entity => entity.PartitionKey != batch[0].PartitionKey))
                throw new InvalidOperationException("A transaction is one partition and at most 100 rows.");
            if (!Data.ContainsKey(table)) throw new InvalidOperationException("The table does not exist.");
            foreach (var entity in batch) Put(table, entity);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeBlobs : IBackupBlobs
    {
        public readonly Dictionary<string, byte[]> Files = [];
        public readonly List<string> Deleted = [];
        public bool Leased;
        public bool RenewFails;
        public Exception? LeaseError;
        public Exception? DeleteError;

        public FakeBlobs Copy()
        {
            var copy = new FakeBlobs();
            foreach (var (name, bytes) in Files) copy.Files[name] = [.. bytes];
            return copy;
        }

        public Task<IReadOnlyList<BackupBlob>> List(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<BackupBlob>>([.. Files.Select(file => new BackupBlob(file.Key, file.Value.Length, null))]);

        public Task<Stream> OpenWrite(string name, CancellationToken ct) => Task.FromResult<Stream>(new Commit(this, name));

        public Task<Stream> OpenRead(string name, CancellationToken ct) =>
            Files.TryGetValue(name, out var bytes) ? Task.FromResult<Stream>(new MemoryStream(bytes, writable: false)) : throw new FileNotFoundException("missing");

        public Task Delete(string name, CancellationToken ct)
        {
            if (DeleteError is not null) throw DeleteError;
            Files.Remove(name);
            Deleted.Add(name);
            return Task.CompletedTask;
        }

        public Task<IBackupLease?> TryLease(string name, TimeSpan duration, CancellationToken ct)
        {
            if (LeaseError is not null) throw LeaseError;
            if (Leased) return Task.FromResult<IBackupLease?>(null);
            Leased = true;
            Files.TryAdd(name, []);
            return Task.FromResult<IBackupLease?>(new Lease(this));
        }

        private sealed class Commit(FakeBlobs owner, string name) : MemoryStream
        {
            protected override void Dispose(bool disposing)
            {
                if (disposing) owner.Files[name] = ToArray();
                base.Dispose(disposing);
            }
        }

        private sealed class Lease(FakeBlobs owner) : IBackupLease
        {
            public Task Renew(CancellationToken ct) => owner.RenewFails ? throw new IOException("the lease is gone") : Task.CompletedTask;

            public ValueTask DisposeAsync()
            {
                owner.Leased = false;
                return ValueTask.CompletedTask;
            }
        }
    }
}
