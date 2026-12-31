using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;

namespace FriendsQuiz;

// What a password sign-in needs to know about the stored account. A row from before the cool-off existed has no failure fields,
// which read as no failures and no lock.
internal readonly record struct LoginAccount(string? State, string? PasswordHash, bool EmailUnconfirmed,
    int Failures = 0, DateTimeOffset? LastFailedUtc = null, DateTimeOffset? LockedUntilUtc = null);

internal enum LoginChange { None, Failed, Succeeded }

// Error is what the caller throws; null means the password was right and the account may sign in.
internal readonly record struct LoginDecision(LoginChange Change, GameError? Error);

// Failed sign-ins per account, whatever address they come from. After five failures the account refuses every attempt for a
// minute, and each further failure doubles that up to fifteen minutes. A refused attempt is not checked and not counted, so a
// flood cannot stretch the wait and never turns it into a lock-out. A correct password after the wait starts over.
internal static class LoginCoolOff
{
    public const int FreeFailures = 5;
    public static readonly TimeSpan First = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan Longest = TimeSpan.FromMinutes(15);
    // Failures this far apart do not add up.
    public static readonly TimeSpan Forget = TimeSpan.FromHours(24);

    public static bool Active(DateTimeOffset? lockedUntil, DateTimeOffset now) => lockedUntil > now;

    public static TimeSpan Wait(int failures) => failures < FreeFailures ? TimeSpan.Zero
        : TimeSpan.FromTicks(Math.Min(Longest.Ticks, First.Ticks << Math.Min(failures - FreeFailures, 20)));

    public static (int Failures, DateTimeOffset? LockedUntil) AfterFailure(int failures, DateTimeOffset? lastFailed, DateTimeOffset now)
    {
        var count = lastFailed is { } last && now - last < Forget ? Math.Min(failures, 1000) + 1 : 1;
        return (count, count < FreeFailures ? null : now + Wait(count));
    }
}

// The decisions behind a quizmaster password sign-in. Nothing here touches storage, so the rules can be tested on their own.
internal sealed class HostLogin
{
    public const string Refusal = "Onjuiste quizmasternaam of wachtwoord.";
    private readonly PasswordHasher<string> passwords = new();
    // Random for every process, so the stand-in hash cannot be matched with a password that is written down anywhere.
    private readonly string standIn;

    public HostLogin() => standIn = passwords.HashPassword("unknown", Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));

    public string Hash(string key, string password) => passwords.HashPassword(key, password);

    public static GameError Generic() => new(401, Refusal);

    // An account without a real password (unknown, invited, requested, declined, revoked) and an account in its cool-off take
    // the same path: a stand-in check for the same cost, then the same generic refusal, so neither the name, the state, the
    // lock nor the answer is revealed. Only a check against a stored hash can say more, and only to someone who knows the password.
    public LoginDecision Decide(string key, LoginAccount? account, string? password, DateTimeOffset now)
    {
        var attempt = password is { Length: <= 256 } ? password : "";
        if (account is not { PasswordHash: { } hash } real || LoginCoolOff.Active(real.LockedUntilUtc, now))
        {
            passwords.VerifyHashedPassword(key, standIn, attempt);
            return new(LoginChange.None, Generic());
        }
        if (passwords.VerifyHashedPassword(key, hash, attempt) == PasswordVerificationResult.Failed || password is null || password.Length > 256)
            return new(LoginChange.Failed, Generic());
        var change = real.Failures > 0 || real.LockedUntilUtc is not null ? LoginChange.Succeeded : LoginChange.None;
        return real.State switch
        {
            "active" => new(change, null),
            // A request from before applicants stopped choosing a password still holds its own; its status is for that applicant alone.
            "requested" => new(change, new(403, real.EmailUnconfirmed
                ? "Bevestig eerst je e-mailadres via de link in je e-mail."
                : "Je aanvraag wacht nog op goedkeuring van de beheerder.")),
            "declined" => new(change, new(403, "Je aanvraag is niet goedgekeurd.")),
            _ => new(change, Generic()),
        };
    }
}
