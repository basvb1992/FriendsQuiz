using Microsoft.AspNetCore.WebUtilities;

namespace FriendsQuiz;

internal sealed record Quiz(string Title, string Theme, bool Draft, bool Anonymous, bool HostVotes,
    bool DoubleFinale, QuizRound[] Rounds, string[]? Teams = null, bool Jokers = false,
    string? AnswerStyle = null, string? RevealStyle = null, bool SocialMode = false,
    BonusFinale? BonusFinale = null, bool Mascot = false, bool Reactions = false, bool ComebackSpotlight = false,
    LobbyMusic? LobbyMusic = null, string? Language = null, int SocialLevel = 1);

internal sealed record LobbyMusic(string Mode, string? Url = null);

internal sealed record BonusFinale(string Prompt, int PointsCap);

internal sealed record QuizRound(string Name, string Description, int Multiplier, QuizQuestion[] Questions);

internal sealed record QuizQuestion(string Text, int Seconds, bool DoublePoints, bool UnanimityBonus,
    string[] Answers, string[] ExcludedNames, string Mode = "majority", string? CorrectAnswer = null,
    bool SpeedBonus = false, QuestionMedia? Media = null, string? MiniGame = null,
    string? AnswerStyle = null, string? RevealStyle = null, bool AnonymousResults = false,
    string? MiniGameDifficulty = null);

internal sealed record QuestionMedia(string Kind, string Url, string Description, int? FragmentStartSeconds = null);

internal static class QuizRules
{
    // The first entry is the default. "surprise" rotates through the others, chosen by question number so every screen agrees.
    public static readonly string[] AnswerStyles = ["classic", "gameshow", "bubbles", "wanted", "arcade"];
    public static readonly string[] RevealStyles = ["bars", "drumroll", "race", "podium", "flip", "slots"];

    private static string? Style(string? value, string[] styles, string message, bool inherit, Func<string, bool> off, HashSet<string> carried)
    {
        if (string.IsNullOrWhiteSpace(value)) return inherit ? null : styles[0];
        if (value == "surprise") return value;
        if (!styles.Contains(value)) throw new GameError(400, message);
        // A style the administrator switched off cannot be newly chosen, but a quiz that already used it can still be saved.
        if (off(value) && !carried.Contains(value)) throw new GameError(400, "Deze weergave is tijdelijk niet beschikbaar.", "style-off");
        return value;
    }

    // What an already saved quiz uses. A setting that switches something off or lowers a limit applies to new choices only,
    // so that the quiz stays valid and can still be saved.
    private sealed class Carried(Quiz? previous)
    {
        public readonly HashSet<string> AnswerStyles = Collect(previous, quiz => quiz.AnswerStyle, question => question.AnswerStyle);
        public readonly HashSet<string> RevealStyles = Collect(previous, quiz => quiz.RevealStyle, question => question.RevealStyle);
        public readonly HashSet<string> MiniGames = Collect(previous, _ => null, question => question.MiniGame);
        public readonly int Rounds = previous?.Rounds?.Length ?? 0;
        public readonly long Questions = previous?.Rounds?.Sum(round => (long)(round?.Questions?.Length ?? 0)) ?? 0;
        public readonly int Teams = previous?.Teams?.Length ?? 0;
        public readonly int Photos = previous?.Rounds?.SelectMany(round => round?.Questions ?? []).Count(question => question?.Media?.Kind == "memory") ?? 0;

        private static HashSet<string> Collect(Quiz? quiz, Func<Quiz, string?> ofQuiz, Func<QuizQuestion, string?> ofQuestion)
        {
            var used = new HashSet<string>();
            if (quiz is null) return used;
            if (ofQuiz(quiz) is { } own) used.Add(own);
            foreach (var question in (quiz.Rounds ?? []).SelectMany(round => round?.Questions ?? []))
                if (question is not null && ofQuestion(question) is { } value) used.Add(value);
            return used;
        }
    }

    // The styles in use right now: the default (always on) and every other style that is not switched off.
    private static string[] Enabled(string[] styles) => [.. styles.Where((style, index) => index == 0 ||
        !(ReferenceEquals(styles, RevealStyles) ? Site.Current.RevealStyleOff(style) : Site.Current.AnswerStyleOff(style)))];

    public static string EffectiveStyle(string? question, string? quiz, string[] styles, int number)
    {
        var requested = question ?? quiz;
        if (requested is null) return styles[0];
        var enabled = Enabled(styles);
        if (requested == "surprise") return enabled.Length == 1 ? styles[0] : enabled[1 + number % (enabled.Length - 1)];
        return enabled.Contains(requested) ? requested : styles[0];
    }

    public static string PlayerName(string? value) => Text(value, 24, "Gebruik een naam van 1 tot 24 tekens.");

    public static string Avatar(string? value)
    {
        if (value is null) return "star";
        if (value is "star" or "spark" or "bolt" or "heart" or "moon" or "sun") return value;
        if (value.Length == 7 && value.StartsWith("mate-", StringComparison.Ordinal) &&
            (value[5] == '0' && value[6] is >= '1' and <= '9' || value[5] == '1' && value[6] is >= '0' and <= '2')) return value;
        const string prefix = "data:image/jpeg;base64,";
        const string error = "Kies een geldige avatar of een kleine profielfoto zonder fotometadata.";
        var webp = value.StartsWith("data:image/webp;base64,", StringComparison.Ordinal);
        if (!webp && !value.StartsWith(prefix, StringComparison.Ordinal) || value.Length > prefix.Length + 3072)
            throw new GameError(400, error);
        var bytes = new byte[2304];
        if (!Convert.TryFromBase64Chars(value.AsSpan(prefix.Length), bytes, out var length) || length < 4 ||
            value[prefix.Length..] != Convert.ToBase64String(bytes, 0, length))
            throw new GameError(400, error);
        if (webp) return PlainWebp(bytes, length) ? value : throw new GameError(400, error);
        if (bytes[0] != 0xff || bytes[1] != 0xd8 || bytes[length - 2] != 0xff || bytes[length - 1] != 0xd9)
            throw new GameError(400, error);
        var frame = false;
        for (var position = 2; position + 3 < length;)
        {
            if (bytes[position++] != 0xff) break;
            var marker = bytes[position++];
            var size = bytes[position] * 256 + bytes[position + 1];
            if (size < 2 || position + size > length) break;
            // Canvas JPEG encoders may retain a color profile, but not camera metadata.
            var colorProfile = marker == 0xe2 && size >= 14 &&
                bytes.AsSpan(position + 2, 12).SequenceEqual("ICC_PROFILE\0"u8);
            if (!colorProfile && marker is (>= 0xe1 and <= 0xef) or 0xfe) break;
            if (marker is 0xc0 or 0xc2)
            {
                if (size < 8) break;
                var height = bytes[position + 3] * 256 + bytes[position + 4];
                var width = bytes[position + 5] * 256 + bytes[position + 6];
                if (height is < 1 or > 128 || width is < 1 or > 128) break;
                frame = true;
            }
            if (marker == 0xda && frame) return value;
            position += size;
        }
        throw new GameError(400, error);
    }

    // The simple WebP layout a canvas encoder can produce once metadata is stripped: RIFF header and one lossy VP8
    // key frame. Color profile, EXIF, XMP, alpha, lossless and animation chunks are not accepted.
    private static bool PlainWebp(byte[] bytes, int length)
    {
        if (length < 30 || !bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8) || !bytes.AsSpan(8, 8).SequenceEqual("WEBPVP8 "u8)) return false;
        int Le(int at, int count)
        {
            var number = 0;
            for (var index = count - 1; index >= 0; index--) number = number << 8 | bytes[at + index];
            return number;
        }
        var chunk = Le(16, 4);
        if (chunk < 10 || length != 20 + chunk + (chunk & 1) || Le(4, 4) != length - 8 ||
            (chunk & 1) == 1 && bytes[length - 1] != 0) return false;
        var tag = Le(20, 3);
        if ((tag & 1) != 0 || (tag >> 1 & 7) > 3 || (tag >> 4 & 1) != 1 || (tag >> 5) > chunk - 10 ||
            !bytes.AsSpan(23, 3).SequenceEqual(new byte[] { 0x9d, 0x01, 0x2a })) return false;
        var width = Le(26, 2) & 0x3fff;
        var height = Le(28, 2) & 0x3fff;
        return width is >= 1 and <= 128 && height is >= 1 and <= 128;
    }

    // Removes EXIF (including GPS), XMP, comments, other application blocks and anything appended after the picture from a
    // JPEG. The JFIF header, the color profile and Adobe's color transform stay, so the picture looks the same.
    private static byte[]? WithoutPhotoMetadata(ReadOnlySpan<byte> jpeg)
    {
        using var clean = new MemoryStream(jpeg.Length);
        clean.Write(jpeg[..2]);
        var scanned = false;
        for (var position = 2; position + 1 < jpeg.Length;)
        {
            if (jpeg[position] != 0xff) return null;
            var marker = jpeg[position + 1];
            if (marker == 0xff) { position++; continue; }
            if (marker == 0xd9)
            {
                clean.Write(jpeg.Slice(position, 2));
                return scanned ? clean.ToArray() : null;
            }
            if (position + 3 >= jpeg.Length) return null;
            var size = jpeg[position + 2] * 256 + jpeg[position + 3];
            var end = position + 2 + size;
            if (size < 2 || end > jpeg.Length) return null;
            var data = jpeg[(position + 4)..end];
            if (marker is not ((>= 0xe0 and <= 0xef) or 0xfe) ||
                marker == 0xe0 && data.StartsWith("JFIF\0"u8) ||
                marker == 0xe2 && data.StartsWith("ICC_PROFILE\0"u8) ||
                marker == 0xee && data.StartsWith("Adobe"u8))
                clean.Write(jpeg[position..end]);
            position = end;
            if (marker != 0xda) continue;
            // The picture data runs until the next marker that is neither a stuffed zero byte nor a restart marker.
            while (position + 1 < jpeg.Length && !(jpeg[position] == 0xff && jpeg[position + 1] is not (0 or (>= 0xd0 and <= 0xd7))))
                position++;
            clean.Write(jpeg[end..position]);
            scanned = true;
        }
        return null;
    }

    public static Quiz Validate(Quiz quiz, Quiz? previous = null)
    {
        var site = Site.Current;
        var carried = new Carried(previous);
        var maxRounds = Math.Max(site.QuizMaxRounds, carried.Rounds);
        var maxQuestions = Math.Max(site.QuizMaxQuestions, carried.Questions);
        if (quiz.Rounds is not { Length: >= 1 } || quiz.Rounds.Length > maxRounds || quiz.Rounds.Any(round => round is null ||
            round.Questions is not { Length: >= 1 }) || quiz.Rounds.Sum(round => (long)round.Questions.Length) > maxQuestions)
            throw new GameError(400, $"Een quiz heeft 1 tot {maxRounds} rondes en 1 tot {maxQuestions} vragen nodig.");
        if (quiz.Theme is not ("party" or "neon" or "classic" or "contrast" or "lounge")) throw new GameError(400, "Kies een geldig thema.");
        if (quiz.Language is not (null or "nl" or "en" or "es")) throw new GameError(400, "Kies een geldige taal.");
        if (quiz.SocialLevel is < 1 or > Facilitation.MaxSocialLevel) throw new GameError(400, "Kies een geldige sfeer voor het borrelspel.");
        var maxPhotos = Math.Max(site.QuizMaxMemoryPhotos, carried.Photos);
        if (quiz.Rounds.SelectMany(round => round.Questions).Count(question => question?.Media?.Kind == "memory") > maxPhotos)
            throw new GameError(400, maxPhotos == 0 ? "Herinneringsfoto’s zijn tijdelijk niet beschikbaar."
                : $"Voeg maximaal {(maxPhotos == 6 ? "zes" : maxPhotos.ToString())} herinneringsfoto’s toe per quiz.");
        var teams = quiz.Teams?.Select(team => Text(team, 24, "Gebruik teamnamen van 1 tot 24 tekens.")).ToArray() ?? [];
        var maxTeams = Math.Max(site.QuizMaxTeams, carried.Teams);
        if (teams.Length > maxTeams || (!quiz.Draft && teams.Length == 1) || teams.Distinct(StringComparer.OrdinalIgnoreCase).Count() != teams.Length)
            throw new GameError(400, $"Gebruik twee tot {(maxTeams == 6 ? "zes" : maxTeams.ToString())} unieke teamnamen, of laat de teams leeg.");
        return quiz with
        {
            Title = Text(quiz.Title, 70, "Geef de quiz een titel van maximaal 70 tekens."),
            Rounds = quiz.Rounds.Select(round => ValidateRound(round, quiz.Draft, carried)).ToArray(),
            Teams = teams,
            AnswerStyle = Style(quiz.AnswerStyle, AnswerStyles, "Kies een geldige antwoordweergave.", inherit: false,
                style => site.AnswerStyleOff(style), carried.AnswerStyles),
            RevealStyle = Style(quiz.RevealStyle, RevealStyles, "Kies een geldige onthulanimatie.", inherit: false,
                style => site.RevealStyleOff(style), carried.RevealStyles),
            BonusFinale = ValidateBonusFinale(quiz.BonusFinale),
            LobbyMusic = ValidateLobbyMusic(quiz.LobbyMusic, quiz.Draft),
            Language = quiz.Language ?? "nl",
        };
    }

    public static LobbyMusic ValidateLobbyMusic(LobbyMusic? music, bool draft = false)
    {
        if (music is null) return new("default");
        if (music.Mode is "default" or "off") return new(music.Mode);
        if (music.Mode == "spotify")
        {
            const string spotifyError = "Gebruik een geldige Spotify-playlistlink.";
            var playlist = Text(music.Url, 512, spotifyError, optional: draft);
            if (draft && playlist.Length == 0) return new("spotify", "");
            var match = System.Text.RegularExpressions.Regex.Match(playlist, @"\Aspotify:playlist:([A-Za-z0-9]{22})\z");
            if (!match.Success)
            {
                if (!Uri.TryCreate(playlist, UriKind.Absolute, out var spotify) ||
                    spotify.Scheme != Uri.UriSchemeHttps || spotify.Host != "open.spotify.com" ||
                    !spotify.IsDefaultPort || spotify.UserInfo.Length != 0)
                    throw new GameError(400, spotifyError);
                match = System.Text.RegularExpressions.Regex.Match(spotify.AbsolutePath,
                    @"\A/(?:intl-[a-z]{2}/)?playlist/([A-Za-z0-9]{22})/?\z");
            }
            if (!match.Success) throw new GameError(400, spotifyError);
            return new("spotify", $"https://open.spotify.com/playlist/{match.Groups[1].Value}");
        }
        if (music.Mode != "custom") throw new GameError(400, "Kies geldige wachtmuziek.");
        const string error = "Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.";
        var link = Text(music.Url, 512, error, optional: draft);
        if (link.Length > 0 && (!Uri.TryCreate(link, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps || uri.HostNameType != UriHostNameType.Dns ||
            !uri.Host.Contains('.') || uri.IsLoopback || uri.UserInfo.Length != 0))
            throw new GameError(400, error);
        return new("custom", link);
    }

    private static BonusFinale? ValidateBonusFinale(BonusFinale? finale)
    {
        if (finale is null) return null;
        if (finale.PointsCap is < 1 or > 10)
            throw new GameError(400, "Kies voor de bonusfinale een maximum van 1 tot 10 punten.");
        return finale with { Prompt = Text(finale.Prompt, 160, "Gebruik een bonusopdracht van 1 tot 160 tekens.") };
    }

    private static QuizRound ValidateRound(QuizRound round, bool draft, Carried carried)
    {
        if (round.Multiplier is < 1 or > 5) throw new GameError(400, "Kies een rondevermenigvuldiger tussen 1 en 5.");
        return round with
        {
            Name = Text(round.Name, 60, "Geef de ronde een naam van maximaal 60 tekens.", optional: draft),
            Description = Text(round.Description, 180, "Gebruik maximaal 180 tekens voor de rondebeschrijving.", optional: true),
            Questions = round.Questions.Select(question => ValidateQuestion(question, draft, carried)).ToArray(),
        };
    }

    private static QuizQuestion ValidateQuestion(QuizQuestion question, bool draft, Carried carried)
    {
        if (question is null) throw new GameError(400, "Voeg een geldige vraag toe.");
        if (question.Seconds is < 5 or > 180) throw new GameError(400, "Kies een tijd tussen 5 en 180 seconden.");
        if (question.Answers is not { Length: <= 12 })
            throw new GameError(400, "Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.");
        if (question.ExcludedNames is not { Length: <= 50 })
            throw new GameError(400, "Je kunt maximaal 50 spelersnamen uitsluiten.");
        if (question.Mode is not ("majority" or "poll" or "trivia" or "open" or "ranking" or "herd" or "minigame"))
            throw new GameError(400, "Kies een geldig vraagtype.");
        if (question.Mode == "minigame")
        {
            if (Site.Current.MiniGameOff(question.MiniGame) && !carried.MiniGames.Contains(question.MiniGame!))
                throw new GameError(400, "Deze minigame is tijdelijk niet beschikbaar.", "minigame-off");
            if (question.Seconds < MiniGames.Definition(question.MiniGame).MinimumSeconds)
                throw new GameError(400, "Geef deze minigame minstens vijftien seconden.");
            if (question.MiniGameDifficulty is not (null or "easy" or "medium" or "hard"))
                throw new GameError(400, "Kies een geldige moeilijkheidsgraad voor de minigame.");
            if (question.Answers.Length != 0 || question.ExcludedNames.Length != 0 || question.CorrectAnswer is not null ||
                question.Media is not null || question.UnanimityBonus || question.SpeedBonus)
                throw new GameError(400, "Gebruik de minigame zonder vraagantwoorden, media of vraagbonussen.");
        }
        else if (question.MiniGame is not null || question.MiniGameDifficulty is not null)
            throw new GameError(400, "Een minigame hoort bij het minigame-type.");
        var answers = question.Answers.Where(answer => !string.IsNullOrWhiteSpace(answer))
            .Select(answer => Text(answer, 50, "Gebruik maximaal 50 tekens per antwoord.")).ToArray();
        if (!draft && answers.Length == 1) throw new GameError(400, "Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.");
        if (answers.Distinct(StringComparer.OrdinalIgnoreCase).Count() != answers.Length)
            throw new GameError(400, "Antwoorden moeten uniek zijn.");
        var correct = string.IsNullOrWhiteSpace(question.CorrectAnswer) ? null
            : Text(question.CorrectAnswer, 50, "Gebruik maximaal 50 tekens voor het juiste antwoord.");
        if (question.Mode == "trivia" && !draft && (answers.Length < 2 ||
            correct is null || !answers.Contains(correct, StringComparer.OrdinalIgnoreCase)))
            throw new GameError(400, "Voeg minstens twee antwoorden toe en kies het juiste antwoord.");
        if (question.Mode == "open" && (answers.Length != 0 || question.ExcludedNames.Length != 0))
            throw new GameError(400, "Bij open antwoorden worden antwoorden door spelers voorgesteld.");
        if (question.Mode == "herd" && (answers.Length != 0 || question.ExcludedNames.Length != 0))
            throw new GameError(400, "Bij zelfde antwoord typen spelers hun eigen antwoord; voeg geen antwoorden toe.");
        if (question.Mode == "poll" && ((!draft && answers.Length < 2) || question.ExcludedNames.Length != 0))
            throw new GameError(400, "Voeg voor een peiling 2 tot 12 eigen antwoorden toe.");
        if (question.Mode == "ranking" && (answers.Length > 6 || (!draft && answers.Length < 3) || question.ExcludedNames.Length != 0))
            throw new GameError(400, "Voeg 3 tot 6 antwoorden in de juiste volgorde toe.");
        return question with
        {
            Text = Text(question.Text, 160, "Voer een vraag van 1 tot 160 tekens in.", optional: draft),
            Answers = answers,
            CorrectAnswer = question.Mode == "trivia" ? correct : null,
            SpeedBonus = question.Mode == "trivia" && question.SpeedBonus,
            UnanimityBonus = question.Mode is not ("ranking" or "minigame") && question.UnanimityBonus,
            Media = ValidateMedia(question.Media, draft),
            MiniGameDifficulty = question.Mode == "minigame" ? question.MiniGameDifficulty ?? "medium" : null,
            AnswerStyle = question.Mode is "minigame" or "herd" ? null
                : Style(question.AnswerStyle, AnswerStyles, "Kies een geldige antwoordweergave.", inherit: true,
                    style => Site.Current.AnswerStyleOff(style), carried.AnswerStyles),
            RevealStyle = question.Mode == "minigame" ? null
                : Style(question.RevealStyle, RevealStyles, "Kies een geldige onthulanimatie.", inherit: true,
                    style => Site.Current.RevealStyleOff(style), carried.RevealStyles),
            ExcludedNames = question.ExcludedNames.Where(name => !string.IsNullOrWhiteSpace(name))
                .Select(PlayerName)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray(),
        };
    }

    private static QuestionMedia? ValidateMedia(QuestionMedia? media, bool draft)
    {
        if (media is null) return null;
        if (media.FragmentStartSeconds is { } start && (start is < 0 or > 7200 || media.Kind is not ("audio" or "youtube")))
            throw new GameError(400, "Kies voor een muziekfragment een starttijd van 0 tot 7200 seconden en audio of YouTube.");
        if (media.Kind == "memory")
        {
            const string prefix = "data:image/jpeg;base64,";
            if (!(draft && media.Url == ""))
            {
                if (media.Url is null || media.Url.Length > prefix.Length + 32_768 ||
                    !media.Url.StartsWith(prefix, StringComparison.Ordinal))
                    throw new GameError(400, "Voeg een geldige herinneringsfoto toe.");
                var encoded = media.Url.AsSpan(prefix.Length);
                var bytes = new byte[24_576];
                if (!Convert.TryFromBase64Chars(encoded, bytes, out var length) || length < 4 ||
                    bytes[0] != 0xff || bytes[1] != 0xd8 || bytes[length - 2] != 0xff || bytes[length - 1] != 0xd9 ||
                    !encoded.SequenceEqual(Convert.ToBase64String(bytes, 0, length)) ||
                    WithoutPhotoMetadata(bytes.AsSpan(0, length)) is not { } photo)
                    throw new GameError(400, "Voeg een geldige herinneringsfoto toe.");
                media = media with { Url = prefix + Convert.ToBase64String(photo) };
            }
            return media with { Description = Text(media.Description, 180, "Beschrijf de media in maximaal 180 tekens.", optional: draft) };
        }
        var youtube = media.Kind == "youtube";
        var linkError = youtube ? "Gebruik een geldige HTTPS-link naar een YouTube-video." : "Gebruik een openbare HTTPS-link voor de media.";
        var link = Text(media.Url, 512, linkError, optional: draft);
        if (media.Kind is not ("image" or "audio" or "video" or "youtube"))
            throw new GameError(400, linkError);
        if (link.Length > 0)
        {
            if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) ||
                uri.Scheme != Uri.UriSchemeHttps || uri.HostNameType != UriHostNameType.Dns ||
                !uri.Host.Contains('.') || uri.IsLoopback || uri.UserInfo.Length != 0)
                throw new GameError(400, linkError);
            if (media.FragmentStartSeconds is not null &&
                (uri.Host == "spotify.com" || uri.Host.EndsWith(".spotify.com", StringComparison.Ordinal) ||
                    media.Kind == "audio" && (uri.Host is "youtu.be" or "youtube.com" or "www.youtube-nocookie.com" ||
                        uri.Host.EndsWith(".youtube.com", StringComparison.Ordinal))))
                throw new GameError(400, "Gebruik YouTube of een direct audiobestand waarvoor je toestemming hebt; Spotify-fragmenten worden niet ondersteund.");
            if (youtube)
            {
                var videoId = YouTubeVideoId(uri);
                if (videoId is null) throw new GameError(400, linkError);
                link = $"https://www.youtube.com/watch?v={videoId}";
            }
        }
        var description = Text(media.Description, 180, "Beschrijf de media in maximaal 180 tekens.", optional: draft);
        return media with { Url = link, Description = description };
    }

    private static string? YouTubeVideoId(Uri uri)
    {
        if (!uri.IsDefaultPort) return null;
        var host = uri.IdnHost;
        var youtube = host is "youtube.com" or "www.youtube.com" or "m.youtube.com";
        var id = uri.AbsolutePath.TrimEnd('/').Split('/') switch
        {
            ["", var shortId] when host == "youtu.be" => shortId,
            ["", "watch"] when youtube && QueryHelpers.ParseQuery(uri.Query).TryGetValue("v", out var videos) &&
                videos.Count == 1 => videos[0],
            ["", "shorts", var shortsId] when youtube => shortsId,
            ["", "embed", var embedId] when youtube || host == "www.youtube-nocookie.com" => embedId,
            _ => null,
        };
        return id is { Length: 11 } && id.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_') ? id : null;
    }

    public static string Text(string? value, int limit, string message, bool optional = false)
    {
        if (value is null || value.Length > limit * 4) throw new GameError(400, message);
        var normalized = value.Normalize(System.Text.NormalizationForm.FormKC).Trim();
        if ((!optional && normalized.Length == 0) || normalized.Length > limit || normalized.Any(char.IsControl))
            throw new GameError(400, message);
        return normalized;
    }
}
