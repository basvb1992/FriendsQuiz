using FriendsQuiz;
using Microsoft.Extensions.Configuration;

// Limits on access requests: per network and per address, with defaults that a typo in the environment can never switch off.
internal static class AccessLimiterChecks
{
    private static readonly DateTimeOffset Start = new(2026, 5, 1, 12, 0, 0, TimeSpan.Zero);

    public static void Run()
    {
        var defaults = AccessLimits.From(Config(), false);
        Check(defaults == new AccessLimits(15, 3, 6, 30), "Without settings the production limits are 15 and 30 per network per hour, 3 and 6 per address per day.");
        var custom = AccessLimits.From(Config(("FRIENDSQUIZ_ACCESS_REQUESTS_PER_IP_HOUR", "5"), ("FRIENDSQUIZ_ACCESS_REQUESTS_PER_EMAIL_DAY", "2"),
            ("FRIENDSQUIZ_ACCESS_RESENDS_PER_EMAIL_DAY", "4"), ("FRIENDSQUIZ_ACCESS_TOKEN_ATTEMPTS_PER_IP_HOUR", "9")), false);
        Check(custom == new AccessLimits(5, 2, 4, 9), "Every limit can be set in the environment.");
        foreach (var bad in new[] { "0", "-1", "abc", "", " ", "1.5", "10001", "99999999999" })
            Check(AccessLimits.From(Config(("FRIENDSQUIZ_ACCESS_REQUESTS_PER_IP_HOUR", bad), ("FRIENDSQUIZ_ACCESS_REQUESTS_PER_EMAIL_DAY", bad)), false) is
                { RequestsPerIpHour: 15, RequestsPerEmailDay: 3 }, $"A value of '{bad}' keeps the default, so a typo cannot switch a limit off.");
        var development = AccessLimits.From(Config(), true);
        Check(development is { RequestsPerIpHour: int.MaxValue, TokenAttemptsPerIpHour: int.MaxValue, RequestsPerEmailDay: 3, ResendsPerEmailDay: 6 },
            "Development drops only the per-network limits, never the per-address ones.");
        Check(AccessLimits.From(Config(("FRIENDSQUIZ_ACCESS_REQUESTS_PER_IP_HOUR", "2")), true).RequestsPerIpHour == 2,
            "A per-network limit that is set explicitly also applies in development.");

        var moment = Start;
        var limiter = new AccessLimiter(new AccessLimits(3, 2, 2, 2), () => moment);
        Check(limiter.TryRequestFromNetwork("1.2.3.4") && limiter.TryRequestFromNetwork("1.2.3.4") && limiter.TryRequestFromNetwork("1.2.3.4"),
            "A network may ask up to its hourly limit.");
        Check(!limiter.TryRequestFromNetwork("1.2.3.4"), "The next request from that network is refused.");
        Check(limiter.TryRequestFromNetwork("5.6.7.8"), "Another network is counted apart.");
        Check(limiter.TryTokenFromNetwork("1.2.3.4") && limiter.TryTokenFromNetwork("1.2.3.4") && !limiter.TryTokenFromNetwork("1.2.3.4"),
            "Link attempts have their own budget per network.");
        moment = Start.AddMinutes(59);
        Check(!limiter.TryRequestFromNetwork("1.2.3.4"), "A refusal lasts for the whole window.");
        moment = Start.AddMinutes(61);
        Check(limiter.TryRequestFromNetwork("1.2.3.4"), "The window slides on after an hour.");
        Check(limiter.TryRequestFromNetwork(null) && limiter.TryRequestFromNetwork("") && limiter.TryRequestFromNetwork(null) && !limiter.TryRequestFromNetwork(""),
            "Requests without a known network share one bucket instead of skipping the limit.");

        moment = Start;
        Check(limiter.EmailMayRequest("Ada@Example.test"), "A new address may file a request.");
        Check(limiter.EmailMayRequest("ada@example.test"), "Asking whether an address may request counts nothing.");
        limiter.RequestFiled("ada@example.test");
        limiter.RequestFiled(" ADA@example.test ");
        Check(!limiter.EmailMayRequest("ada@example.test"), "An address that filed up to its daily limit is refused, whatever the case or spacing.");
        Check(!limiter.EmailMayRequest("ada+quiz@example.test") && !limiter.EmailMayRequest("ada+other@example.test"),
            "A +tag does not buy an address extra requests.");
        Check(limiter.EmailMayRequest("bob@example.test"), "Other addresses are unaffected.");
        moment = Start.AddHours(23);
        Check(!limiter.EmailMayRequest("ada@example.test"), "The daily limit lasts a day.");
        moment = Start.AddHours(25);
        Check(limiter.EmailMayRequest("ada@example.test"), "The daily limit ends after a day.");

        moment = Start;
        Check(limiter.TryResend("ada@example.test") && limiter.TryResend("ada+x@example.test") && !limiter.TryResend("ADA@example.test"),
            "Confirmation mails are limited per address as well.");
        Check(limiter.EmailMayRequest("carol@example.test") && limiter.TryResend("carol@example.test"), "Resends and requests do not share a budget.");

        var key = AccessLimiter.EmailKey("request", "Ada+Quiz@Example.test");
        Check(key == AccessLimiter.EmailKey("request", "ada@example.test") && key != AccessLimiter.EmailKey("resend", "ada@example.test"),
            "The key ignores case and +tags but not the kind of limit.");
        Check(!key.Contains("ada", StringComparison.OrdinalIgnoreCase) && !key.Contains("example", StringComparison.OrdinalIgnoreCase),
            "An address is never kept in plain text.");

        var open = new AccessLimiter(new AccessLimits(int.MaxValue, int.MaxValue, int.MaxValue, int.MaxValue), () => moment);
        for (var i = 0; i < 50; i++) Check(open.TryRequestFromNetwork("x") && open.EmailMayRequest("a@example.test") && open.TryResend("a@example.test"), "An unlimited limiter never refuses.");

        var many = new AccessLimiter(new AccessLimits(1, 1, 1, 1), () => moment);
        for (var i = 0; i < 3000; i++) many.TryRequestFromNetwork($"10.0.{i / 250}.{i % 250}");
        moment = Start.AddHours(2);
        Check(many.TryRequestFromNetwork("10.0.0.0"), "Idle entries are pruned and a returning network starts fresh.");
    }

    private static IConfiguration Config(params (string Key, string Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(pair => new KeyValuePair<string, string?>(pair.Key, pair.Value))).Build();

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
