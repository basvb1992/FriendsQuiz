using FriendsQuiz;

// The quizmaster password sign-in: an account without a real password answers like an unknown name (also to the public stand-in
// password that used to give it away), a run of failures puts the account in a cool-off that does not depend on the address it
// came from and does not check the password, a correct password after the wait starts over, and the passwords that are too easy to
// guess are refused where one is chosen. The store applies these decisions to its rows; here they run against a plain in-memory row.
internal static class HostLoginChecks
{
    private const string Key = "u_quizzer";
    private const string Password = "a sufficiently long test password";
    private static readonly DateTimeOffset Start = new(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);
    private static readonly HostLogin Login = new();

    public static void Run()
    {
        Oracle();
        Legacy();
        Schedule();
        CoolOff();
        OldRows();
        Denylist();
    }

    private sealed class Row(string state = "active", string? password = Password)
    {
        public LoginAccount Account = new(state, password is null ? null : Login.Hash(Key, password), false);
        public int Writes;

        public (LoginChange Change, GameError? Error) Try(string attempt, DateTimeOffset now)
        {
            var decision = Login.Decide(Key, Account, attempt, now);
            switch (decision.Change)
            {
                case LoginChange.Failed:
                    var (failures, until) = LoginCoolOff.AfterFailure(Account.Failures, Account.LastFailedUtc, now);
                    Account = Account with { Failures = failures, LastFailedUtc = now, LockedUntilUtc = until };
                    Writes++;
                    break;
                case LoginChange.Succeeded:
                    Account = Account with { Failures = 0, LastFailedUtc = null, LockedUntilUtc = null };
                    Writes++;
                    break;
            }
            return (decision.Change, decision.Error);
        }
    }

    private static void Oracle()
    {
        // The stand-in password was a constant in the source. Whoever knew it could tell an open or declined request from the rest.
        var publicStandIn = "not-a-real-account-password";
        var generic = HostLogin.Generic();
        var cases = new (string Name, LoginAccount? Account)[]
        {
            ("unknown", null),
            ("requested", new("requested", null, false)),
            ("requested, mail unconfirmed", new("requested", null, true)),
            ("declined", new("declined", null, false)),
            ("invited", new("pending", null, false)),
            ("revoked", new("revoked", null, false)),
            ("active without a stored password", new("active", null, false)),
        };
        foreach (var (name, account) in cases)
            foreach (var attempt in new[] { publicStandIn, "unknown", "", Password })
            {
                var decision = Login.Decide(Key, account, attempt, Start);
                Check(decision.Change == LoginChange.None && decision.Error is { Status: 401 } error && error.Message == generic.Message,
                    $"Signing in to an account that is {name} answers with the generic 401 and stores nothing.");
            }
        Check(Login.Decide(Key, null, null, Start).Error is { Status: 401 } && Login.Decide(Key, null, new string('a', 300), Start).Error is { Status: 401 },
            "A missing or over-long password is the generic 401 as well.");
        Check(generic.Message == "Onjuiste quizmasternaam of wachtwoord." && generic.Status == 401, "The refusal keeps its wording.");
    }

    private static void Legacy()
    {
        // A request from before applicants stopped choosing a password holds a real hash; only its own password shows the status.
        foreach (var (state, unconfirmed, message) in new[]
        {
            ("requested", true, "Bevestig eerst je e-mailadres via de link in je e-mail."),
            ("requested", false, "Je aanvraag wacht nog op goedkeuring van de beheerder."),
            ("declined", false, "Je aanvraag is niet goedgekeurd."),
        })
        {
            var row = new Row(state);
            row.Account = row.Account with { EmailUnconfirmed = unconfirmed };
            var wrong = row.Try("not-a-real-account-password", Start);
            Check(wrong.Change == LoginChange.Failed && wrong.Error is { Status: 401 }, $"A wrong password for a held {state} request is the generic 401 and counts.");
            var right = row.Try(Password, Start.AddMinutes(30));
            Check(right.Error is { Status: 403 } status && status.Message == message, $"The right password shows the status of a held {state} request.");
        }
        var active = new Row();
        Check(active.Try(Password, Start) is (LoginChange.None, null), "An active account with the right password signs in without a write.");
        Check(active.Writes == 0, "A clean sign-in stores nothing.");
    }

    private static void Schedule()
    {
        var minutes = new[] { 0, 0, 0, 0, 0, 1, 2, 4, 8, 15, 15, 15 };
        for (var failures = 0; failures < minutes.Length; failures++)
            Check(LoginCoolOff.Wait(failures) == TimeSpan.FromMinutes(minutes[failures]), $"Failure {failures} waits {minutes[failures]} minute(s).");
        Check(LoginCoolOff.Wait(int.MaxValue) == LoginCoolOff.Longest && LoginCoolOff.Wait(1_000) == LoginCoolOff.Longest, "The wait never passes fifteen minutes, however many failures.");
        Check(LoginCoolOff.AfterFailure(4, Start, Start.AddHours(1)) is (5, { } until) && until == Start.AddHours(1).AddMinutes(1), "The fifth failure starts a one minute cool-off.");
        Check(LoginCoolOff.AfterFailure(9, Start, Start.AddHours(25)) is (1, null), "Failures more than a day apart do not add up.");
    }

    private static void CoolOff()
    {
        // The decision has no address in it: the count belongs to the account, so failures from any number of addresses add up.
        var row = new Row();
        for (var failure = 1; failure <= 4; failure++)
        {
            var (change, error) = row.Try($"wrong {failure}", Start.AddSeconds(failure));
            Check(change == LoginChange.Failed && error is { Status: 401 }, "A wrong password is the generic 401 and counts.");
        }
        Check(row.Account is { Failures: 4, LockedUntilUtc: null }, "Four failures are not yet a cool-off.");
        var fifth = Start.AddSeconds(5);
        var last = row.Try("wrong 5", fifth);
        Check(last.Error is { Status: 401 } && row.Account.LockedUntilUtc == fifth.AddMinutes(1), "The fifth failure starts a one minute cool-off, still as a generic 401.");

        var writes = row.Writes;
        var account = row.Account;
        var generic = HostLogin.Generic();
        foreach (var attempt in new[] { Password, "wrong 6", "" })
        {
            var (change, error) = row.Try(attempt, fifth.AddSeconds(30));
            Check(change == LoginChange.None && error is { Status: 401 } refused && refused.Message == generic.Message,
                "During the cool-off the right password is refused with the same generic 401 as a wrong one.");
        }
        Check(row.Writes == writes && row.Account == account, "A refused attempt is neither checked nor counted, so a flood cannot stretch the wait.");
        Check(row.Try(Password, fifth.AddMinutes(1).AddTicks(-1)).Error is { Status: 401 }, "The cool-off lasts until the very moment it ends.");

        var again = fifth.AddMinutes(1).AddSeconds(1);
        var second = row.Try("wrong 6", again);
        Check(second.Change == LoginChange.Failed && row.Account is { Failures: 6 } && row.Account.LockedUntilUtc == again.AddMinutes(2),
            "A wrong password after the wait counts again and doubles the next cool-off.");
        var later = again.AddMinutes(2).AddSeconds(1);
        var success = row.Try(Password, later);
        Check(success is (LoginChange.Succeeded, null) && row.Account is { Failures: 0, LockedUntilUtc: null, LastFailedUtc: null },
            "The right password after the wait signs in and starts over.");
        Check(row.Try("wrong", later.AddSeconds(1)) is (LoginChange.Failed, _) && row.Account.Failures == 1 && row.Account.LockedUntilUtc is null,
            "After starting over the first failure is only a failure.");

        // No permanent lock-out: someone who keeps guessing at every possible moment never waits more than fifteen minutes.
        var persistent = new Row();
        var now = Start;
        var longest = TimeSpan.Zero;
        for (var round = 0; round < 60; round++)
        {
            persistent.Try("wrong", now);
            if (persistent.Account.LockedUntilUtc is { } until)
            {
                longest = TimeSpan.FromTicks(Math.Max(longest.Ticks, (until - now).Ticks));
                now = until;
            }
            else now = now.AddSeconds(1);
        }
        Check(longest == LoginCoolOff.Longest, "However long someone keeps guessing, the wait stops growing at fifteen minutes.");
        Check(persistent.Try(Password, now) is (LoginChange.Succeeded, null), "The owner signs in the moment a cool-off of any length has ended.");

        // Failures that are a day apart are forgotten, so an old count cannot lock the owner out later.
        var forgotten = new Row();
        for (var failure = 0; failure < 4; failure++) forgotten.Try("wrong", Start);
        forgotten.Try("wrong", Start.AddHours(25));
        Check(forgotten.Account is { Failures: 1, LockedUntilUtc: null }, "Old failures are forgotten.");
    }

    private static void OldRows()
    {
        // A row from before the counter has no failure fields; they read as no failures and no lock.
        var old = new Row { Account = new("active", Login.Hash(Key, Password), false, 0, null, null) };
        Check(old.Try(Password, Start) is (LoginChange.None, null), "A row without the new fields signs in.");
        Check(old.Try("wrong", Start) is (LoginChange.Failed, { Status: 401 }) && old.Account.Failures == 1, "A row without the new fields counts its first failure.");
        Check(Login.Decide(Key, old.Account with { LockedUntilUtc = Start.AddMinutes(-1) }, Password, Start).Error is null,
            "A cool-off that has ended does not refuse the right password.");
    }

    private static void Denylist()
    {
        foreach (var weak in new[]
        {
            "password1234", "Password1234!", "wachtwoord123", "Wachtwoord2024!", "welkom12345", "Welkom2024!!!", "qwertyuiop12", "1234567890123", "123456789012",
            "azertyuiopqs", "111111111111", "aaaaaaaaaaaa", "iloveyou2024", "Roundmates2026", "my-roundmates-pw", "FriendsQuiz!2026",
            "letmein123456", "abcdefghijkl", "Amsterdam2024", "admin1234567", "123456789012345678", "xxxxxxxxxx11", "correcthorsebatterystaple"
        })
            Check(!PasswordRules.Acceptable(weak, "quizzer"), $"A very common password is refused ({weak.Length} characters).");
        foreach (var (password, name) in new[]
        {
            ("quizzer-is-great-1", "quizzer"), ("My QUIZZER 2026!", "quizzer"), ("jan-jan-jan-jan", "jan"), ("jan12345678901", "jan"), ("my_name_is_marloes-99", "marloes")
        })
            Check(!PasswordRules.Acceptable(password, name), $"A password with the quizmaster name in it is refused ({name.Length} characters).");
        foreach (var strong in new[]
        {
            Password, "a sufficiently long test password again", "a sufficiently long test password second", "kitchen-table-quiz-bananas-07",
            "Paarse olifanten lezen graag kranten", "janneke is fond of tulips and bikes", "de zon schijnt op de gele fiets"
        })
            Check(PasswordRules.Acceptable(strong, "quizzer"), $"A long passphrase is accepted ({strong.Length} characters).");
        Check(PasswordRules.Acceptable("janneke is fond of tulips and bikes", "jan"), "A short name inside a longer password is not a reason to refuse it.");
        Check(PasswordRules.TooCommon.Contains("Roundmates") && PasswordRules.TooCommon.Contains("gebruikersnaam"), "The refusal says what to avoid, in Dutch.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException("Host login check failed: " + message);
    }
}
