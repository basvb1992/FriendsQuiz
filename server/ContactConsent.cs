using System.Globalization;
using System.Net.Mail;
using Microsoft.Extensions.Configuration;

namespace FriendsQuiz;

// The contact list remembers who left an address for a future account or for news. Everything that decides what may be stored,
// for how long and what each opt-in step means lives in this file without storage or mail, so the engine checks can run it.

internal static class EmailAddresses
{
    // One plain ASCII address: no display name, no comments, no spaces. Invitation mails and contact signups share this rule.
    public static bool IsValid(string? value) =>
        value is { Length: > 0 and <= 254 } && value.All(ch => ch > ' ' && ch < 127) &&
        MailAddress.TryCreate(value, out var parsed) && parsed.Address == value && parsed.Host.Contains('.');
}

internal static class ContactStatus
{
    public const string None = "none";
    public const string Pending = "pending";
    public const string Confirmed = "confirmed";
    public const string Unsubscribed = "unsubscribed";
}

internal enum ConfirmOutcome { Confirmed, Already, Expired, NotPending }

internal enum ReviewOutcome { Keep, Updated, Delete }

internal static class ContactRules
{
    // Bump this whenever the wording people agree to changes. It is stored next to every opt-in as evidence.
    public const string ConsentVersion = "2026-12-28";
    public const int MaxConfirmations = 3;
    public const int MaxMailAttempts = 5;
    public const int TokenLength = 76;
    public static readonly TimeSpan ConfirmationValidity = TimeSpan.FromDays(7);
    public static readonly TimeSpan PendingRetention = TimeSpan.FromDays(14);
    public static readonly TimeSpan IdleRetention = TimeSpan.FromDays(730);
    public static readonly TimeSpan ResendAfter = TimeSpan.FromHours(1);
    public static readonly TimeSpan MailBackoff = TimeSpan.FromMinutes(20);
    public static readonly TimeSpan MailLease = TimeSpan.FromMinutes(10);
    public static readonly string[] Languages = ["nl", "en", "es"];
    public static readonly string[] Sources = ["participant", "website"];
    private static readonly char[] Unusual = ['"', '(', ')', ',', ':', ';', '<', '>', '[', '\\', ']'];

    // The address in its stored form (trimmed, lower case), or null when it is not a plain, ordinary address.
    public static string? Email(string? input)
    {
        var value = input?.Trim().ToLowerInvariant();
        if (value is not { Length: >= 6 and <= 254 } || !EmailAddresses.IsValid(value) || value.IndexOfAny(Unusual) >= 0) return null;
        var at = value.IndexOf('@');
        if (at is not (> 0 and <= 64) || value.IndexOf('@', at + 1) >= 0) return null;
        var local = value[..at];
        var host = value[(at + 1)..];
        if (local[0] == '.' || local[^1] == '.' || local.Contains("..", StringComparison.Ordinal)) return null;
        var labels = host.Split('.');
        return labels.Length >= 2 && host.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '.') &&
            labels.All(label => label.Length is >= 1 and <= 63 && label[0] != '-' && label[^1] != '-') ? value : null;
    }

    // Rows are found by a hash so an address never appears in a key or a URL.
    public static string Hash(string email) => Tokens.Hash("contact:" + email);

    // A link token names one contact (a random id) and proves it with a random secret: {id:N}.{43 base64url characters}.
    public static string MakeToken(Guid id, string secret) => $"{id:N}.{secret}";

    public static bool TryParseToken(string? token, out Guid id, out string secret)
    {
        id = default;
        secret = "";
        if (token is not { Length: TokenLength } || token[32] != '.' || !Guid.TryParseExact(token.AsSpan(0, 32), "N", out id)) return false;
        var tail = token[33..];
        if (!tail.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_')) return false;
        secret = tail;
        return true;
    }

    public static int HourlyMail(IConfiguration config)
    {
        var value = config["FRIENDSQUIZ_CONTACT_HOURLY_MAIL"];
        if (string.IsNullOrWhiteSpace(value)) return 6;
        return int.TryParse(value, out var limit) && limit is >= 1 and <= 1000 ? limit
            : throw new InvalidOperationException("FRIENDSQUIZ_CONTACT_HOURLY_MAIL must be a whole number from 1 to 1000.");
    }

    // Azure's managed email domain allows 5 mails a minute and 10 an hour; a custom domain allows far more. A budget above
    // 10 an hour can only be met with a custom domain, so the pause between two mails shrinks with it.
    public static TimeSpan MailGap(int perHour) => TimeSpan.FromSeconds(perHour > 10 ? 2 : 12);
}

// What a visitor asked for. At least one reason to keep the address is required, and marketing is never implied.
internal sealed record ContactSubmission(string Email, string Language, string Source, bool AccountInterest, bool Marketing)
{
    public static ContactSubmission Parse(string? email, string? language, string? source, bool accountInterest, bool marketing)
    {
        var address = ContactRules.Email(email) ?? throw new GameError(400, "Vul één geldig e-mailadres in.");
        if (language is null || !ContactRules.Languages.Contains(language)) throw new GameError(400, "Kies een geldige taal.");
        if (source is null || !ContactRules.Sources.Contains(source)) throw new GameError(400, "Kies waar je je aanmeldt.");
        if (!accountInterest && !marketing) throw new GameError(400, "Kies waarvoor we je e-mailadres mogen bewaren.");
        return new(address, language, source, accountInterest, marketing);
    }
}

// One person on the list. The store maps it to a table row; every state change is a method so the rules stay testable.
internal sealed class ContactRecord
{
    public string Email { get; set; } = "";
    public string EmailHash { get; set; } = "";
    public string Language { get; set; } = "nl";
    public DateTimeOffset CreatedUtc { get; set; }
    public DateTimeOffset UpdatedUtc { get; set; }
    public bool AccountInterest { get; set; }
    public DateTimeOffset? AccountUtc { get; set; }
    public string MarketingStatus { get; set; } = ContactStatus.None;
    public DateTimeOffset? MarketingRequestedUtc { get; set; }
    public DateTimeOffset? MarketingConfirmedUtc { get; set; }
    public DateTimeOffset? MarketingEndedUtc { get; set; }
    public string MarketingSource { get; set; } = "";
    public string ConsentVersion { get; set; } = "";
    // The random half of every link token. Kept so a later mailing can build a working unsubscribe link.
    public string Token { get; set; } = "";
    public bool MailPending { get; set; }
    public DateTimeOffset? MailNextUtc { get; set; }
    public int MailAttempts { get; set; }
    public DateTimeOffset? ConfirmationSentUtc { get; set; }
    // Mails queued for this person since the last fresh start (a new news request, or one that lapsed), whatever their kind.
    public int ConfirmationsQueued { get; set; }
    public DateTimeOffset? ReceiptQueuedUtc { get; set; }

    // Whether an address is currently held. An unsubscribed contact without an account interest is only a hash-keyed tombstone.
    public bool HoldsEmail => AccountInterest || MarketingStatus is ContactStatus.Pending or ContactStatus.Confirmed;

    public static ContactRecord Create(string emailHash, string token, DateTimeOffset now) =>
        new() { EmailHash = emailHash, Token = token, CreatedUtc = now, UpdatedUtc = now };

    // Folds a submission into the record and says whether a mail was queued: the link for a marketing request, or the receipt
    // that gives an address kept only for an account a way out.
    public bool Apply(ContactSubmission submission, DateTimeOffset now)
    {
        Email = submission.Email;
        Language = submission.Language;
        UpdatedUtc = now;
        if (submission.AccountInterest && !AccountInterest)
        {
            AccountInterest = true;
            AccountUtc = now;
        }
        if (!submission.Marketing) return AccountInterest && QueueReceipt(now);
        switch (MarketingStatus)
        {
            case ContactStatus.Confirmed:
                return false;
            case ContactStatus.Pending:
                // Asking again never counts as new consent. At most it re-sends the link, rarely and never while one is waiting.
                if (MailPending || ConfirmationsQueued >= ContactRules.MaxConfirmations || now - Anchor < ContactRules.ResendAfter) return false;
                QueueConfirmation(now);
                return true;
            default:
                MarketingStatus = ContactStatus.Pending;
                MarketingSource = submission.Source;
                ConsentVersion = ContactRules.ConsentVersion;
                MarketingConfirmedUtc = null;
                MarketingEndedUtc = null;
                ConfirmationSentUtc = null;
                ConfirmationsQueued = 0;
                QueueConfirmation(now);
                return true;
        }
    }

    // A click on the emailed link. Only a request that is still pending can become consent; a withdrawn one never revives.
    public ConfirmOutcome Confirm(DateTimeOffset now)
    {
        if (MarketingStatus == ContactStatus.Confirmed) return ConfirmOutcome.Already;
        if (MarketingStatus != ContactStatus.Pending) return ConfirmOutcome.NotPending;
        if (now - Anchor > ContactRules.ConfirmationValidity) return ConfirmOutcome.Expired;
        MarketingStatus = ContactStatus.Confirmed;
        MarketingConfirmedUtc = now;
        UpdatedUtc = now;
        ClearMail();
        return ConfirmOutcome.Confirmed;
    }

    // Ends a pending or confirmed marketing opt-in. Without an account interest the address itself is dropped too.
    public bool Unsubscribe(DateTimeOffset now)
    {
        if (MarketingStatus is not (ContactStatus.Pending or ContactStatus.Confirmed)) return false;
        MarketingStatus = ContactStatus.Unsubscribed;
        MarketingEndedUtc = now;
        UpdatedUtc = now;
        ClearMail();
        if (!AccountInterest) Email = "";
        return true;
    }

    // Periodic retention. An unanswered request lapses, and rows that no longer serve a purpose disappear.
    public ReviewOutcome Review(DateTimeOffset now)
    {
        var changed = false;
        if (MarketingStatus == ContactStatus.Pending && now - Anchor >= ContactRules.PendingRetention)
        {
            MarketingStatus = ContactStatus.None;
            MarketingRequestedUtc = null;
            ConfirmationSentUtc = null;
            MarketingSource = "";
            ConsentVersion = "";
            ConfirmationsQueued = 0;
            ClearMail();
            changed = true;
        }
        if (MarketingStatus is ContactStatus.Pending or ContactStatus.Confirmed) return changed ? ReviewOutcome.Updated : ReviewOutcome.Keep;
        if (MarketingStatus == ContactStatus.None && !AccountInterest) return ReviewOutcome.Delete;
        if (now - UpdatedUtc >= ContactRules.IdleRetention) return ReviewOutcome.Delete;
        return changed ? ReviewOutcome.Updated : ReviewOutcome.Keep;
    }

    // Takes the mail for sending: a second worker (or a crashed one) only gets it again after the lease ran out.
    public bool TryLease(DateTimeOffset now)
    {
        if (!Waiting || MailNextUtc is not { } next || next > now) return false;
        MailNextUtc = now + ContactRules.MailLease;
        return true;
    }

    // Settles a mail that went out. A receipt that left while a news request arrived is not the link that request needs,
    // so that link stays due.
    public bool Sent(DateTimeOffset now, bool confirmation)
    {
        if (!Waiting) return false;
        if (!confirmation && MarketingStatus == ContactStatus.Pending)
        {
            MailAttempts = 0;
            MailNextUtc = now;
            return true;
        }
        ClearMail();
        if (confirmation) ConfirmationSentUtc = now;
        return true;
    }

    // Retries a failed send later with a growing pause, and gives up after a few attempts so a bad address cannot loop forever.
    public bool Failed(DateTimeOffset now)
    {
        if (!Waiting) return false;
        MailAttempts++;
        if (MailAttempts >= ContactRules.MaxMailAttempts) ClearMail();
        else MailNextUtc = now + ContactRules.MailBackoff * MailAttempts;
        return true;
    }

    // The mailer may only send while a purpose still needs the mail: a pending news request, or a kept account address.
    public bool Waiting => MailPending && (MarketingStatus == ContactStatus.Pending || AccountInterest);

    // Which mail a waiting contact gets: the link for a pending news request (it also carries the way to delete everything),
    // otherwise the receipt of an address kept for an account.
    public bool ConfirmationDue => MarketingStatus == ContactStatus.Pending;

    // The last moment anything happened to a pending request: when it was made or when its mail finally went out.
    // A mail held back by the sending budget must not use up the time its link is valid for.
    private DateTimeOffset Anchor
    {
        get
        {
            var requested = MarketingRequestedUtc ?? CreatedUtc;
            return ConfirmationSentUtc is { } sent && sent > requested ? sent : requested;
        }
    }

    private void QueueConfirmation(DateTimeOffset now)
    {
        MarketingRequestedUtc = now;
        ConfirmationsQueued++;
        QueueMail(now);
    }

    // The receipt is the one mail an address kept only for an account gets, and it carries the link to remove the address again.
    // A news request has its own mail with that link, and a mail that is still waiting will carry it too.
    // Asking again re-sends it, rarely, so a lost link can be had again but nobody can be mailed in a loop.
    private bool QueueReceipt(DateTimeOffset now)
    {
        if (MarketingStatus is ContactStatus.Pending or ContactStatus.Confirmed || MailPending) return false;
        if (ConfirmationsQueued >= ContactRules.MaxConfirmations || (ReceiptQueuedUtc is { } last && now - last < ContactRules.ResendAfter)) return false;
        ReceiptQueuedUtc = now;
        ConfirmationsQueued++;
        QueueMail(now);
        return true;
    }

    private void QueueMail(DateTimeOffset now)
    {
        MailPending = true;
        MailAttempts = 0;
        MailNextUtc = now;
    }

    private void ClearMail()
    {
        MailPending = false;
        MailAttempts = 0;
        MailNextUtc = null;
    }
}

// A sliding one-hour window plus a minimum pause between mails. The Azure managed email domain allows only a handful
// of sends per hour for the whole subscription, so contact mail keeps to its own small share and waits instead of failing.
internal sealed class MailBudget(int perHour, TimeSpan gap, Func<int>? live = null)
{
    private static readonly TimeSpan Window = TimeSpan.FromHours(1);
    private readonly Queue<DateTimeOffset> _sent = new();
    private readonly object _gate = new();
    private DateTimeOffset _last = DateTimeOffset.MinValue;

    // With a live source the administrator can change the budget at run time; the pause between two mails follows it.
    public int PerHour => live?.Invoke() ?? perHour;

    private TimeSpan Gap => live is null ? gap : ContactRules.MailGap(PerHour);

    // How many permits the last hour used; read-only, for the administrator's mail health.
    public int Used(DateTimeOffset now)
    {
        lock (_gate)
        {
            while (_sent.Count > 0 && now - _sent.Peek() >= Window) _sent.Dequeue();
            return _sent.Count;
        }
    }

    // Consumes one permit and returns zero, or returns how long to wait first without consuming anything.
    public TimeSpan Reserve(DateTimeOffset now)
    {
        lock (_gate)
        {
            while (_sent.Count > 0 && now - _sent.Peek() >= Window) _sent.Dequeue();
            var wait = TimeSpan.Zero;
            var pause = Gap;
            if (_last != DateTimeOffset.MinValue && now - _last < pause) wait = pause - (now - _last);
            if (_sent.Count >= PerHour) wait = TimeSpan.FromTicks(Math.Max(wait.Ticks, (_sent.Peek() + Window - now).Ticks));
            if (wait > TimeSpan.Zero) return wait;
            _sent.Enqueue(now);
            _last = now;
            return TimeSpan.Zero;
        }
    }
}

// The administrator's overview: counts only, built without reading anyone's address.
internal sealed record ContactSummary(DateTimeOffset GeneratedUtc, bool EmailEnabled, int HourlyMail, ContactTotals Totals,
    ContactSources Sources, ContactLanguages Languages, ContactDay[] Days)
{
    public static ContactSummary Build(IEnumerable<ContactRecord> records, DateTimeOffset now, bool emailEnabled, int hourlyMail)
    {
        var all = records.ToList();
        var held = all.Where(record => record.HoldsEmail).ToList();
        var opted = all.Where(record => record.MarketingStatus is ContactStatus.Pending or ContactStatus.Confirmed).ToList();
        var days = Enumerable.Range(0, 14).Select(offset => DateOnly.FromDateTime(now.UtcDateTime.AddDays(offset - 13))).ToArray();
        return new(now, emailEnabled, hourlyMail,
            new(held.Count, all.Count(record => record.AccountInterest),
                all.Count(record => record.MarketingStatus == ContactStatus.Confirmed),
                all.Count(record => record.MarketingStatus == ContactStatus.Pending),
                all.Count(record => record.MarketingStatus == ContactStatus.Unsubscribed),
                all.Count(record => record.MailPending)),
            new(opted.Count(record => record.MarketingSource == "participant"), opted.Count(record => record.MarketingSource == "website")),
            new(held.Count(record => record.Language == "nl"), held.Count(record => record.Language == "en"), held.Count(record => record.Language == "es")),
            [.. days.Select(day => new ContactDay(day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                held.Count(record => DateOnly.FromDateTime(record.CreatedUtc.UtcDateTime) == day),
                all.Count(record => record.MarketingConfirmedUtc is { } at && DateOnly.FromDateTime(at.UtcDateTime) == day)))]);
    }
}

internal sealed record ContactTotals(int Contacts, int AccountInterest, int Confirmed, int Pending, int Unsubscribed, int QueuedMails);

internal sealed record ContactSources(int Participant, int Website);

internal sealed record ContactLanguages(int Nl, int En, int Es);

internal sealed record ContactDay(string Date, int Contacts, int Confirmed);
