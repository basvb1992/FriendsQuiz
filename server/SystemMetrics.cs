using System.Text.RegularExpressions;

namespace FriendsQuiz;

// One server error as the system tab shows it: when, which exception type, which status and which route template.
// Never the message, the path, the query, a token or anything a visitor typed.
internal sealed record SystemError(DateTimeOffset AtUtc, string Type, int Status, string Route);

internal sealed record RateLimitGroup(string Group, long Count);

internal sealed record SystemCounts(long Requests, long ServerErrors, long RateLimited, RateLimitGroup[] Groups, long Connections);

// Counters of this process only, since it started. A second instance has its own numbers and a restart sets them back to zero.
// Hot paths use Interlocked; the group table and the error ring sit behind one lock and are bounded.
internal sealed class SystemMetrics
{
    public const int MaxErrors = 20;
    public const int MaxGroups = 32;
    public const string OtherGroup = "other";

    private readonly Lock _gate = new();
    private readonly Dictionary<string, long> _groups = new(StringComparer.Ordinal);
    private readonly SystemError[] _ring = new SystemError[MaxErrors];
    private int _next;
    private int _stored;
    private long _requests;
    private long _serverErrors;
    private long _rateLimited;
    private long _connections;

    public SystemMetrics(DateTimeOffset startedUtc) => StartedUtc = startedUtc;

    public DateTimeOffset StartedUtc { get; }

    public void Request() => Interlocked.Increment(ref _requests);

    public void RateLimited(string? group)
    {
        Interlocked.Increment(ref _rateLimited);
        var name = SystemText.Group(group);
        lock (_gate)
        {
            if (name != OtherGroup && !_groups.ContainsKey(name) && _groups.Count >= MaxGroups - 1) name = OtherGroup;
            _groups[name] = _groups.GetValueOrDefault(name) + 1;
        }
    }

    public void ServerError(DateTimeOffset now, string? type, int status, string? route)
    {
        Interlocked.Increment(ref _serverErrors);
        var entry = new SystemError(now, SystemText.ExceptionType(type), status is >= 500 and <= 599 ? status : 500, SystemText.Route(route));
        lock (_gate)
        {
            _ring[_next] = entry;
            _next = (_next + 1) % MaxErrors;
            if (_stored < MaxErrors) _stored++;
        }
    }

    public void Connected() => Interlocked.Increment(ref _connections);

    public void Disconnected()
    {
        while (true)
        {
            var current = Interlocked.Read(ref _connections);
            if (current <= 0 || Interlocked.CompareExchange(ref _connections, current - 1, current) == current) return;
        }
    }

    public SystemCounts Counts()
    {
        RateLimitGroup[] groups;
        lock (_gate)
            groups = [.. _groups.Select(pair => new RateLimitGroup(pair.Key, pair.Value)).OrderByDescending(group => group.Count).ThenBy(group => group.Group, StringComparer.Ordinal)];
        return new(Interlocked.Read(ref _requests), Interlocked.Read(ref _serverErrors), Interlocked.Read(ref _rateLimited), groups,
            Interlocked.Read(ref _connections));
    }

    // Newest first.
    public SystemError[] Errors()
    {
        lock (_gate)
            return [.. Enumerable.Range(1, _stored).Select(step => _ring[(_next - step + MaxErrors) % MaxErrors])];
    }
}

// Every piece of text that reaches the system tab passes one of these. Anything that is not clearly a fixed word, a type name,
// a route template or a hex commit becomes a neutral placeholder, so a secret, an address or a token cannot ride along.
internal static partial class SystemText
{
    public const string UnknownType = "Unknown";
    public const string UnknownRoute = "other";
    public const string NoRoute = "unmatched";

    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_.`+]{0,79}\z")]
    private static partial Regex TypePattern();

    [GeneratedRegex(@"^/[A-Za-z0-9/_{}\-.*:=]{0,119}\z")]
    private static partial Regex RoutePattern();

    [GeneratedRegex(@"^[a-z0-9-]{1,32}\z")]
    private static partial Regex GroupPattern();

    [GeneratedRegex(@"^[0-9a-f]{7,40}\z")]
    private static partial Regex CommitPattern();

    [GeneratedRegex(@"^[A-Za-z0-9._-]{1,64}\z")]
    private static partial Regex ModelPattern();

    [GeneratedRegex(@"^[A-Za-z0-9 ._+-]{1,40}\z")]
    private static partial Regex RuntimePattern();

    public static string ExceptionType(string? name) => name is not null && TypePattern().IsMatch(name) ? name : UnknownType;

    // A route template such as /api/rooms/{code}/join. A raw path is not a template, so an empty value means no route matched.
    public static string Route(string? template) =>
        string.IsNullOrEmpty(template) ? NoRoute : RoutePattern().IsMatch(template) && template.Length <= 120 ? template : UnknownRoute;

    public static string Group(string? policy) => policy is not null && GroupPattern().IsMatch(policy) ? policy : SystemMetrics.OtherGroup;

    public static string? Commit(string? text)
    {
        var value = text?.Trim().ToLowerInvariant();
        return value is not null && CommitPattern().IsMatch(value) ? value : null;
    }

    public static string? Model(string? text) => text is not null && ModelPattern().IsMatch(text) ? text : null;

    public static string? Runtime(string? text) => text is not null && RuntimePattern().IsMatch(text) ? text : null;

    public static string EnvironmentName(string? name) => name is not null && ModelPattern().IsMatch(name) && name.Length <= 32 ? name : "unknown";
}

// What the AI endpoint did the last time this instance asked it: one fixed word per failure, never a message or a response body.
internal sealed record AssistantMarks(DateTimeOffset? LastOkUtc, DateTimeOffset? LastErrorUtc, string? LastErrorKind);

internal sealed class AssistantHealth
{
    private static readonly string[] Kinds = ["unavailable", "busy", "timeout", "other"];

    private readonly Lock _gate = new();
    private DateTimeOffset? _ok;
    private DateTimeOffset? _error;
    private string? _kind;

    public static string Kind(int status) => status switch { 502 => "unavailable", 503 => "busy", 504 => "timeout", _ => "other" };

    public static string? Known(string? kind) => kind is not null && Kinds.Contains(kind) ? kind : null;

    public void Succeeded(DateTimeOffset now)
    {
        lock (_gate) _ok = now;
    }

    public void Failed(string kind, DateTimeOffset now)
    {
        lock (_gate)
        {
            _error = now;
            _kind = Known(kind) ?? "other";
        }
    }

    public AssistantMarks Read()
    {
        lock (_gate) return new(_ok, _error, _kind);
    }
}
