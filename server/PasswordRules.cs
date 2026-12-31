namespace FriendsQuiz;

// Applied where a quizmaster chooses a password (an invitation, a reset, an approved request), never when one signs in, so an
// existing password keeps working. The length (12 to 256) is checked by the caller.
internal static class PasswordRules
{
    public const string TooCommon = "Dit wachtwoord is te makkelijk te raden. Kies een wachtwoord dat niet veel gebruikt wordt en geen gebruikersnaam of Roundmates bevat.";

    private static readonly string[] Products = ["roundmate", "friendsquiz"];

    // Keyboard rows, the alphabet and counting up or down: a password that is a stretch of one of these is refused.
    private static readonly string[] Runs =
    [
        "01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz", "zyxwvutsrqponmlkjihgfedcba",
        "qwertyuiopasdfghjklzxcvbnm", "mnbvcxzlkjhgfdsapoiuytrewq", "azertyuiopqsdfghjklmwxcvbn", "qwertzuiopasdfghjklyxcvbnm",
        "1q2w3e4r5t6y7u8i9o0p", "1qaz2wsx3edc4rfv5tgb6yhn", "zaq12wsxcde34rfvbgt56yhn",
    ];

    // Whole passwords and the words a common password is built on ("welkom2024!" is "welkom" plus digits).
    private static readonly HashSet<string> Common = new("""
        password passw0rd pa55word pa55w0rd p4ssw0rd pssw0rd passwort wachtwoord wachtwoord123 mypassword yourpassword thepassword
        newpassword userpassword passwordpassword welkom welkom123 welcome welcome123 letmein letmein123 iloveyou ilovehim ilovegod
        admin administrator administrateur root toor login master dragon monkey shadow sunshine princess football voetbal baseball
        basketball soccer hockey batman superman spiderman trustno1 starwars whatever freedom qwerty qwertyui qwertyuiop qwerty123
        qwertyuiop123 azerty qwertz abc123 abcdef abcd1234 asdfgh asdfghjkl zxcvbn zxcvbnm 1q2w3e 1q2w3e4r 1qaz2wsx q1w2e3r4
        zaq12wsx michael jessica charlie jennifer hunter buster ginger summer winter spring autumn zomer lente herfst
        amsterdam rotterdam nederland holland oranje feyenoord ajax fiets geheim geheim123 test testing testtest tester guest
        default secret changeme change temp temporary access hello helloworld google facebook microsoft azure windows internet
        computer laptop samsung iphone apple pokemon minecraft fortnite liverpool chelsea arsenal barcelona madrid matrix
        cheese chocolate cookie banana pepper mustang harley ranger thomas andrew daniel george jordan robert killer naruto
        flower lovely silver golden yellow orange purple rainbow passion forever friends quiz quizmaster borrel vrienden
        1234567890123 12345678901234 123456789012345 123456789012 111111111111 000000000000 123123123123 121212121212
        112233445566 123456123456 1234567890abc 1234567890qwe correcthorsebatterystaple thequickbrownfox
        thequickbrownfoxjumpsoverthelazydog
        """.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries), StringComparer.Ordinal);

    public static bool Acceptable(string password, string username)
    {
        var plain = Letters(password);
        // Mostly symbols, or hardly any different characters.
        if (plain.Length < 6 || plain.Distinct().Count() <= 3) return false;
        var bare = plain.TrimEnd('0', '1', '2', '3', '4', '5', '6', '7', '8', '9');
        if (Common.Contains(plain) || bare.Length > 0 && Common.Contains(bare)) return false;
        if (Runs.Any(run => run.Contains(plain, StringComparison.Ordinal))) return false;
        if (Products.Any(product => plain.Contains(product, StringComparison.Ordinal))) return false;
        var name = Letters(username);
        if (name.Length == 0) return true;
        // A short name inside a long password is a coincidence; the name alone, or repeated, with digits behind it is not.
        return name.Length >= 4 ? !plain.Contains(name, StringComparison.Ordinal) : !Repeats(bare, name);
    }

    // Letters and digits in lower case, nothing else: "Pass-Word 1!" and "password1" are the same guess.
    private static string Letters(string value) => new(value.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());

    private static bool Repeats(string value, string unit) =>
        value.Length >= unit.Length && value.Length % unit.Length == 0 &&
        Enumerable.Range(0, value.Length / unit.Length).All(index => string.CompareOrdinal(value, index * unit.Length, unit, 0, unit.Length) == 0);
}
