using FriendsQuiz;

// The mail transport adapter: selection by name, the result contract and how results become the errors the outbox already handles.
internal static class MailTransportChecks
{
    public static void Run()
    {
        Check(MailTransports.Select(null) == "acs" && MailTransports.Select(" ") == "acs", "Without a setting the Azure transport stays the default.");
        Check(MailTransports.Select(" LOG ") == "log" && MailTransports.Select("noop") == "noop", "Transport names are trimmed and case-insensitive.");
        Check(Throws(() => MailTransports.Select("sendgrid")), "An unknown transport name is rejected at start-up.");

        var message = new MailMessage("from@example.org", "someone@example.com", new MailContent("Onderwerp") { PlainText = "geheim token" });
        var fake = new FakeTransport();
        IMailTransport transport = fake;
        var sent = transport.SendAsync(message, CancellationToken.None).GetAwaiter().GetResult();
        Check(sent is { Succeeded: true, Outcome: MailSendOutcome.Sent, ProviderMessageId: "fake-1" } && fake.Seen.Count == 1, "A transport reports success with the provider message id.");

        fake.Next = MailSendResult.Transient("throttled", "status 429");
        var transient = transport.SendAsync(message, CancellationToken.None).GetAwaiter().GetResult();
        Check(transient is { Succeeded: false, Outcome: MailSendOutcome.Transient, Reason: "throttled" }, "A throttled send is a transient failure.");
        Check(transient.ToError() is { Status: 502, Code: "mail-throttled" }, "A transient failure maps to the 502 error with its mail- code.");

        Check(MailSendResult.Permanent("refused").ToError() is { Status: 502, Code: "mail-refused" }, "A refused mail maps to mail-refused.");
        Check(MailSendResult.Permanent("auth").ToError() is { Status: 502, Code: "mail-auth" }, "An authentication failure maps to mail-auth.");
        Check(MailSendResult.Transient("timeout").ToError() is { Status: 504, Code: "mail-timeout" }, "A timeout maps to 504 mail-timeout.");
        Check(MailSendResult.Transient("provider").ToError() is { Status: 502, Code: "mail-provider" }, "Any other provider problem maps to mail-provider.");
        foreach (var reason in new[] { "refused", "auth", "timeout", "throttled", "provider" })
            Check(MailFailure.Reason(MailSendResult.Transient(reason).ToError()) == reason, $"The failure word '{reason}' survives into the health summary.");

        var lines = new List<string>();
        var logged = new LogMailTransport(lines.Add).SendAsync(message, CancellationToken.None).GetAwaiter().GetResult();
        Check(logged.Succeeded && lines.Count == 1 && lines[0].Contains("Onderwerp") && lines[0].Contains("example.com"), "The log transport writes the subject and recipient domain.");
        Check(!lines[0].Contains("someone") && !lines[0].Contains("geheim"), "The log transport never writes the address or the body.");
        Check(new NoopMailTransport().SendAsync(message, CancellationToken.None).GetAwaiter().GetResult().Succeeded, "The noop transport accepts everything.");
        Check(fake.Name == "fake" && new LogMailTransport().Name == "log" && new NoopMailTransport().Name == "noop", "Each transport has a stable name.");

        var now = new DateTimeOffset(2026, 5, 1, 12, 0, 0, TimeSpan.Zero);
        var marks = new MailMarks(null, null, null);
        Check(MailHealthSummary.Build([], marks, true, 0, 6, now).Transport == "acs", "Mail health names the Azure transport by default.");
        Check(MailHealthSummary.Build([], marks, true, 0, 6, now, "log").Transport == "log", "Mail health reports the active transport.");
    }

    private sealed class FakeTransport : IMailTransport
    {
        public List<MailMessage> Seen { get; } = [];
        public MailSendResult? Next { get; set; }
        public string Name => "fake";

        public Task<MailSendResult> SendAsync(MailMessage message, CancellationToken ct)
        {
            Seen.Add(message);
            var result = Next ?? MailSendResult.Sent($"fake-{Seen.Count}");
            Next = null;
            return Task.FromResult(result);
        }
    }

    private static bool Throws(Action action)
    {
        try { action(); return false; }
        catch (InvalidOperationException) { return true; }
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
