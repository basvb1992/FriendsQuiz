namespace FriendsQuiz;

// Provider-neutral mail types. The outbox, retries, budget and health only know these; a provider lives in one IMailTransport class.
internal sealed record MailContent(string Subject)
{
    public string PlainText { get; init; } = "";
}

// WaitForDelivery asks the transport to wait until the provider reports the final status instead of only accepting the mail.
internal sealed record MailMessage(string Sender, string Recipient, MailContent Content, bool WaitForDelivery = false);

internal enum MailSendOutcome { Sent, Transient, Permanent }

// Reason is one of the fixed words in MailFailure ("auth", "refused", "throttled", "provider", "timeout"); Diagnostic holds
// provider status codes only, never addresses or message text. Transient failures may be retried, permanent ones will not succeed.
internal sealed record MailSendResult(MailSendOutcome Outcome, string? ProviderMessageId = null, string? Reason = null, string? Diagnostic = null)
{
    public bool Succeeded => Outcome == MailSendOutcome.Sent;

    public static MailSendResult Sent(string? providerMessageId = null) => new(MailSendOutcome.Sent, providerMessageId);

    public static MailSendResult Transient(string reason, string? diagnostic = null) => new(MailSendOutcome.Transient, null, reason, diagnostic);

    public static MailSendResult Permanent(string reason, string? diagnostic = null) => new(MailSendOutcome.Permanent, null, reason, diagnostic);

    // The error the callers (and with them the outbox retry logic and the health summary) have always seen.
    public GameError ToError() => Reason switch
    {
        "refused" => new GameError(502, "Azure heeft de uitnodigingsmail niet geaccepteerd.", "mail-refused"),
        "auth" => new GameError(502, "Azure Email kon niet worden aangemeld.", "mail-auth"),
        "timeout" => new GameError(504, "Het verzenden van de uitnodigingsmail is niet bevestigd.", "mail-timeout"),
        "throttled" => new GameError(502, "Het verzenden van de uitnodigingsmail is niet bevestigd.", "mail-throttled"),
        _ => new GameError(502, "Het verzenden van de uitnodigingsmail is niet bevestigd.", "mail-provider"),
    };
}

internal interface IMailTransport
{
    // Short stable name as used in FRIENDSQUIZ_MAIL_TRANSPORT and shown in the mail health summary.
    string Name { get; }

    // Must not throw for provider problems: report them as a Transient or Permanent result.
    Task<MailSendResult> SendAsync(MailMessage message, CancellationToken ct);
}

// Writes what would have been sent (subject and recipient domain only, no address, link or code) and reports success.
internal sealed class LogMailTransport(Action<string>? write = null) : IMailTransport
{
    private readonly Action<string> _write = write ?? (line => Console.Out.WriteLine(line));

    public string Name => MailTransports.Log;

    public Task<MailSendResult> SendAsync(MailMessage message, CancellationToken ct)
    {
        var at = message.Recipient.LastIndexOf('@');
        _write($"[mail:log] subject=\"{message.Content.Subject}\" to-domain={(at >= 0 ? message.Recipient[(at + 1)..] : "?")}");
        return Task.FromResult(MailSendResult.Sent("log"));
    }
}

// Accepts and discards every message.
internal sealed class NoopMailTransport : IMailTransport
{
    public string Name => MailTransports.Noop;

    public Task<MailSendResult> SendAsync(MailMessage message, CancellationToken ct) => Task.FromResult(MailSendResult.Sent("noop"));
}

internal static class MailTransports
{
    public const string Acs = "acs";
    public const string Log = "log";
    public const string Noop = "noop";

    // FRIENDSQUIZ_MAIL_TRANSPORT; unset means the Azure Communication Services Email behaviour of before the adapter existed.
    public static string Select(string? setting)
    {
        var name = string.IsNullOrWhiteSpace(setting) ? Acs : setting.Trim().ToLowerInvariant();
        return name is Acs or Log or Noop
            ? name
            : throw new InvalidOperationException($"FRIENDSQUIZ_MAIL_TRANSPORT must be one of {Acs}, {Log} or {Noop}.");
    }
}
