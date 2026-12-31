using System.Security.Cryptography;
using System.Text;

namespace FriendsQuiz;

// A configuration line: Status is "ok", "warn", "bad" or "unknown", Code a fixed word the client explains in its own language,
// Detail an optional value that was checked against a whitelist (a mail transport name or a model deployment name), never a secret.
internal sealed record SystemCheck(string Key, string Status, string Code, string? Detail);

// What one probe of Azure Table storage found. Failure is one of "timeout", "denied", "unreachable" or "other".
internal sealed record StorageResult(DateTimeOffset CheckedUtc, long LatencyMs, string? Failure, DateTimeOffset? LastOkUtc, DateTimeOffset? LastErrorUtc);

internal sealed record SystemDependency(string Key, string Status, string Code, DateTimeOffset? CheckedUtc, long? LatencyMs,
    DateTimeOffset? OkUtc, DateTimeOffset? ErrorUtc, string? Failure);

internal sealed record SystemInstance(string? Release, string? ReleaseShort, DateTimeOffset? DeployedUtc, string Environment, string Platform,
    string? Runtime, DateTimeOffset StartedUtc, long UptimeSeconds, string? InstanceId);

internal sealed record SystemCounters(long Requests, long ServerErrors, long RateLimited, RateLimitGroup[] RateGroups, long Connections,
    int Rooms, int Players);

internal sealed record SystemMail(string State, int Pending, int Retrying, int Sending, int Failed, int? OldestPendingSeconds,
    int UsedThisHour, int HourlyCap, DateTimeOffset? LastSentUtc);

// The table export, only when it is switched on: times, a fixed failure word and how many rows each table had. Never a row or a file name.
internal sealed record SystemBackup(bool Running, DateTimeOffset? LastSuccessUtc, DateTimeOffset? LastAttemptUtc, string? Failure, long Rows,
    int RetentionDays, BackupTableCount[] Tables);

internal sealed record SystemSnapshot(DateTimeOffset GeneratedUtc, string Overall, SystemInstance Instance, SystemCheck[] Config,
    SystemDependency[] Dependencies, SystemCounters Counters, SystemMail? Mail, SystemError[] Errors, SystemBackup? Backup = null);

// Raw facts about this instance. Text in here may be anything the environment holds; SystemStatus.Build lets only whitelisted
// shapes through.
internal sealed record SystemInputs(DateTimeOffset Now, DateTimeOffset StartedUtc, bool Production, string? EnvironmentName, bool AppService,
    string? InstanceKey, string? Release, DateTimeOffset? DeployedUtc, string? Runtime, bool MailEnabled, string? MailTransport,
    bool AssistantEnabled, string? AssistantModel, bool CastConfigured, bool CastInvalid, bool CanonicalHost, bool ForwardedHeaders,
    StorageResult? Storage, MailHealthSummary? Mail, AssistantMarks Assistant, SystemCounts Counts, int Rooms, int Players,
    IReadOnlyList<SystemError> Errors, BackupStatus? Backup = null);

internal static class SystemStatus
{
    public const string Ok = "ok";
    public const string Warn = "warn";
    public const string Bad = "bad";
    public const string Unknown = "unknown";

    public static readonly TimeSpan SlowStorage = TimeSpan.FromMilliseconds(500);
    public static readonly TimeSpan VerySlowStorage = TimeSpan.FromMilliseconds(2000);
    public static readonly TimeSpan RecentAiError = TimeSpan.FromHours(1);
    public static readonly TimeSpan BackupLate = TimeSpan.FromHours(26);
    public static readonly TimeSpan BackupStale = TimeSpan.FromHours(50);

    private static readonly string[] StorageFailures = ["timeout", "denied", "unreachable", "other"];

    public static string Overall(IEnumerable<string> statuses)
    {
        var all = statuses.ToList();
        return all.Contains(Bad) ? Bad : all.Contains(Warn) ? Warn : all.Contains(Ok) ? Ok : Unknown;
    }

    // Mail that is really sent (acs) is fine. No mail at all or a transport that only logs or discards is a problem for a live
    // site and only a note while developing.
    public static SystemCheck Mail(bool production, bool enabled, string? transport)
    {
        var worst = production ? Bad : Warn;
        var known = transport is MailTransports.Acs or MailTransports.Log or MailTransports.Noop ? transport : null;
        if (!enabled) return new("mail", worst, "off", null);
        return known == MailTransports.Acs ? new("mail", Ok, "acs", known) : new("mail", worst, "test-transport", known);
    }

    public static SystemCheck Assistant(bool enabled, string? model) =>
        enabled ? new("assistant", Ok, "on", SystemText.Model(model)) : new("assistant", Warn, "off", null);

    public static SystemCheck Cast(bool configured, bool invalid) =>
        configured ? new("cast", Ok, "on", null) : invalid ? new("cast", Bad, "invalid", null) : new("cast", Warn, "off", null);

    public static SystemCheck CanonicalHost(bool production, bool set) =>
        set ? new("canonicalHost", Ok, "set", null) : new("canonicalHost", production ? Warn : Ok, "missing", null);

    public static SystemCheck ForwardedHeaders(bool production, bool on) =>
        on ? new("forwardedHeaders", Ok, "on", null) : new("forwardedHeaders", production ? Bad : Ok, "off", null);

    public static SystemCheck StorageMode(bool production) =>
        new("storageMode", Ok, production ? "managed-identity" : "development", null);

    // Only a backup that is switched on has a line. A run that failed is a problem at once; otherwise the age of the last success counts:
    // a night is 24 hours, so two hours of slack is fine, two days is not.
    public static SystemCheck? Backup(BackupStatus? backup, DateTimeOffset now)
    {
        if (backup is not { Enabled: true }) return null;
        if (BackupFailures.Known(backup.Failure) is { } failure) return new("backup", Bad, "failed", failure);
        if (backup.LastSuccessUtc is not { } success) return new("backup", Warn, "never", null);
        var age = now - success;
        return age <= BackupLate ? new("backup", Ok, "ok", null) : age <= BackupStale ? new("backup", Warn, "late", null) : new("backup", Bad, "stale", null);
    }

    private static SystemBackup? BackupDetail(BackupStatus? backup)
    {
        if (backup is not { Enabled: true }) return null;
        var tables = backup.Tables.Where(count => BackupNames.IsAppTable(count.Table)).Take(64).Select(count => count with { Rows = Math.Max(0, count.Rows) }).ToArray();
        return new(backup.Running, backup.LastSuccessUtc, backup.LastAttemptUtc, BackupFailures.Known(backup.Failure), tables.Sum(count => count.Rows),
            Math.Clamp(backup.RetentionDays, 1, 3650), tables);
    }

    public static SystemDependency Storage(StorageResult? probe)
    {
        if (probe is null) return new("storage", Unknown, "not-checked", null, null, null, null, null);
        var failure = probe.Failure is null ? null : StorageFailures.Contains(probe.Failure) ? probe.Failure : "other";
        var latency = Math.Max(0, probe.LatencyMs);
        var (status, code) = failure is not null ? (Bad, failure)
            : latency >= VerySlowStorage.TotalMilliseconds ? (Bad, "very-slow")
            : latency >= SlowStorage.TotalMilliseconds ? (Warn, "slow") : (Ok, "ok");
        return new("storage", status, code, probe.CheckedUtc, latency, probe.LastOkUtc, probe.LastErrorUtc, failure);
    }

    // The last send and failure come from the mail health data the Mail card already shows. Without that data (storage down) mail is unknown.
    public static SystemDependency MailDependency(MailHealthSummary? mail, DateTimeOffset now)
    {
        if (mail is null) return new("mail", Unknown, "unavailable", now, null, null, null, null);
        var reasons = mail.Reasons.Where(reason => reason != "not-configured").ToArray();
        var (status, code) = !mail.Configured && reasons.Length == 0 ? (Unknown, "not-configured")
            : reasons.Any(reason => reason is "failed" or "stuck") ? (Bad, "problem")
            : reasons.Length > 0 ? (Warn, "attention") : (Ok, "ok");
        return new("mail", status, code, now, null, mail.LastSentUtc, mail.LastFailedUtc, MailFailure.Known(mail.LastFailureReason));
    }

    public static SystemDependency Ai(bool enabled, AssistantMarks marks, DateTimeOffset now)
    {
        var kind = AssistantHealth.Known(marks.LastErrorKind);
        if (!enabled) return new("ai", Warn, "not-configured", null, null, null, null, null);
        var (status, code) = marks.LastErrorUtc is { } error && (marks.LastOkUtc is not { } ok || error > ok)
            ? (now - error < RecentAiError ? Bad : Warn, "error")
            : marks.LastOkUtc is not null ? (Ok, "ok") : (Unknown, "no-calls");
        return new("ai", status, code, null, null, marks.LastOkUtc, marks.LastErrorUtc, kind ?? (marks.LastErrorUtc is null ? null : "other"));
    }

    public static SystemSnapshot Build(SystemInputs input)
    {
        var release = SystemText.Commit(input.Release);
        var instance = new SystemInstance(release, release?[..7], release is null ? null : input.DeployedUtc,
            SystemText.EnvironmentName(input.EnvironmentName), input.AppService ? "app-service" : "local", SystemText.Runtime(input.Runtime),
            input.StartedUtc, Math.Max(0, (long)(input.Now - input.StartedUtc).TotalSeconds), InstanceId(input.InstanceKey));
        var config = new[]
        {
            Mail(input.Production, input.MailEnabled, input.MailTransport),
            Assistant(input.AssistantEnabled, input.AssistantModel),
            Cast(input.CastConfigured, input.CastInvalid),
            CanonicalHost(input.Production, input.CanonicalHost),
            ForwardedHeaders(input.Production, input.ForwardedHeaders),
            StorageMode(input.Production),
            Backup(input.Backup, input.Now),
        }.OfType<SystemCheck>().ToArray();
        var dependencies = new[]
        {
            Storage(input.Storage),
            MailDependency(input.Mail, input.Now),
            Ai(input.AssistantEnabled, input.Assistant, input.Now),
        };
        var counts = input.Counts;
        var mail = input.Mail;
        return new(input.Now, Overall(config.Select(check => check.Status).Concat(dependencies.Select(dependency => dependency.Status))),
            instance, config, dependencies,
            new(counts.Requests, counts.ServerErrors, counts.RateLimited, counts.Groups, counts.Connections, Math.Max(0, input.Rooms), Math.Max(0, input.Players)),
            mail is null ? null : new SystemMail(mail.State, mail.Counts.Pending, mail.Counts.Retrying, mail.Counts.Sending, mail.Counts.Failed,
                mail.OldestPendingSeconds, mail.UsedThisHour, mail.HourlyCap, mail.LastSentUtc),
            [.. input.Errors.Take(SystemMetrics.MaxErrors).Select(error => error with
            {
                Type = SystemText.ExceptionType(error.Type), Route = SystemText.Route(error.Route),
            })], BackupDetail(input.Backup));
    }

    // A short fingerprint that tells instances apart without being the platform's own instance id.
    private static string? InstanceId(string? key) =>
        string.IsNullOrEmpty(key) ? null : Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("system-instance:" + key)))[..8].ToLowerInvariant();
}
