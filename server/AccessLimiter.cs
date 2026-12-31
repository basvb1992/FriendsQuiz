using System.Globalization;
using Microsoft.Extensions.Configuration;

namespace FriendsQuiz;

// Limits on top of the per-minute policies in Program.cs: those slow a burst down, these cap what one network or one
// address can ask for over an hour or a day. Every value can be overridden with an environment variable; a missing,
// invalid or non-positive value keeps the default, so a typo can never switch a limit off.
internal sealed record AccessLimits(int RequestsPerIpHour, int RequestsPerEmailDay, int ResendsPerEmailDay, int TokenAttemptsPerIpHour)
{
    public const int DefaultRequestsPerIpHour = 15;
    public const int DefaultRequestsPerEmailDay = 3;
    public const int DefaultResendsPerEmailDay = 6;
    public const int DefaultTokenAttemptsPerIpHour = 30;

    // Development and the end-to-end suite create many accounts from one machine, so the per-network limits are off there
    // unless they are set explicitly. The per-address limits always apply.
    public static AccessLimits From(IConfiguration configuration, bool development) => new(
        Read(configuration, "FRIENDSQUIZ_ACCESS_REQUESTS_PER_IP_HOUR", DefaultRequestsPerIpHour, development),
        Read(configuration, "FRIENDSQUIZ_ACCESS_REQUESTS_PER_EMAIL_DAY", DefaultRequestsPerEmailDay, false),
        Read(configuration, "FRIENDSQUIZ_ACCESS_RESENDS_PER_EMAIL_DAY", DefaultResendsPerEmailDay, false),
        Read(configuration, "FRIENDSQUIZ_ACCESS_TOKEN_ATTEMPTS_PER_IP_HOUR", DefaultTokenAttemptsPerIpHour, development));

    private static int Read(IConfiguration configuration, string name, int fallback, bool unlimitedByDefault) =>
        int.TryParse(configuration[name], NumberStyles.None, CultureInfo.InvariantCulture, out var value) && value is > 0 and <= 10_000
            ? value
            : unlimitedByDefault ? int.MaxValue : fallback;
}

internal sealed class AccessLimiter(AccessLimits fixedLimits, Func<DateTimeOffset>? clock = null, Func<AccessLimits>? live = null)
{
    private static readonly TimeSpan Hour = TimeSpan.FromHours(1);
    private static readonly TimeSpan Day = TimeSpan.FromDays(1);
    private const int PruneAbove = 2000;
    private readonly Dictionary<string, Bucket> buckets = new(StringComparer.Ordinal);
    private readonly object gate = new();
    private readonly Func<DateTimeOffset> now = clock ?? (() => DateTimeOffset.UtcNow);

    // The limits the administrator can adjust at run time; without a live source the fixed ones apply.
    public AccessLimits Limits => live?.Invoke() ?? fixedLimits;

    // One access request or confirmation mail asked for from this network.
    public bool TryRequestFromNetwork(string? network) => Take("ip-request:" + Network(network), Limits.RequestsPerIpHour, Hour, true);

    // One attempt to use a link (confirm or choose a password) from this network. Tokens are unguessable, this only stops a flood.
    public bool TryTokenFromNetwork(string? network) => Take("ip-token:" + Network(network), Limits.TokenAttemptsPerIpHour, Hour, true);

    // Whether this address may still file a new request. Nothing is counted until RequestFiled, so a rejected form costs nothing.
    public bool EmailMayRequest(string? email) => Take(EmailKey("request", email), Limits.RequestsPerEmailDay, Day, false);

    public void RequestFiled(string? email) => Take(EmailKey("request", email), Limits.RequestsPerEmailDay, Day, true);

    public bool TryResend(string? email) => Take(EmailKey("resend", email), Limits.ResendsPerEmailDay, Day, true);

    // Addresses are never kept in plain text, and "name+tag@host" counts as "name@host" so a tag cannot buy extra requests.
    internal static string EmailKey(string kind, string? email)
    {
        var address = ContactRules.Email(email) ?? (email ?? "").Trim().ToLowerInvariant();
        var at = address.IndexOf('@');
        if (at > 0)
        {
            var local = address[..at];
            var plus = local.IndexOf('+');
            if (plus > 0) address = local[..plus] + address[at..];
        }
        return $"email-{kind}:" + Tokens.Hash("access-email:" + address);
    }

    private static string Network(string? network) => string.IsNullOrEmpty(network) ? "unknown" : network;

    private bool Take(string key, int limit, TimeSpan window, bool charge)
    {
        if (limit == int.MaxValue) return true;
        var moment = now();
        lock (gate)
        {
            if (buckets.Count > PruneAbove)
                foreach (var stale in buckets.Where(pair => pair.Value.Idle(moment)).Select(pair => pair.Key).ToArray())
                    buckets.Remove(stale);
            if (!buckets.TryGetValue(key, out var bucket)) buckets[key] = bucket = new(window);
            bucket.Trim(moment);
            if (bucket.Hits.Count >= limit) return false;
            if (charge) bucket.Hits.Enqueue(moment);
            return true;
        }
    }

    private sealed class Bucket(TimeSpan window)
    {
        public Queue<DateTimeOffset> Hits { get; } = new();

        public void Trim(DateTimeOffset moment)
        {
            while (Hits.Count > 0 && moment - Hits.Peek() >= window) Hits.Dequeue();
        }

        public bool Idle(DateTimeOffset moment) => Hits.Count == 0 || moment - Hits.Peek() >= window && moment - Hits.Last() >= window;
    }
}
