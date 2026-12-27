using System.Globalization;
using System.Net.Mail;
using Azure;
using Azure.Communication.Email;
using Azure.Identity;

namespace FriendsQuiz;

internal sealed class InvitationEmail
{
    private readonly EmailClient? _client;
    private readonly string _sender = "";
    private readonly Uri? _activation;

    public InvitationEmail(IConfiguration config)
    {
        var endpoint = config["FRIENDSQUIZ_EMAIL_ENDPOINT"];
        var sender = config["FRIENDSQUIZ_EMAIL_SENDER"];
        var origin = config["FRIENDSQUIZ_PUBLIC_ORIGIN"];
        if (string.IsNullOrEmpty(endpoint) && string.IsNullOrEmpty(sender) && string.IsNullOrEmpty(origin)) return;
        if (!TryOrigin(endpoint, out var service) || !TryOrigin(origin, out var site) || !IsAddress(sender))
            throw new InvalidOperationException("Set valid FRIENDSQUIZ_EMAIL_ENDPOINT, FRIENDSQUIZ_EMAIL_SENDER and FRIENDSQUIZ_PUBLIC_ORIGIN.");
        _sender = sender!;
        _activation = new(site!, "/?host=dashboard&activate=1");
        var options = new EmailClientOptions();
        options.Retry.MaxRetries = 0;
        _client = new(service!, new ManagedIdentityCredential(), options);
    }

    public bool Enabled => _client is not null;

    public static bool IsAddress(string? value) =>
        value is { Length: > 0 and <= 254 } && value.All(ch => ch > ' ' && ch < 127) &&
        MailAddress.TryCreate(value, out var parsed) && parsed.Address == value && parsed.Host.Contains('.');

    internal static EmailContent CreateContent(HostInvite invite, Uri activation, string language)
    {
        var expires = invite.ExpiresUtc.UtcDateTime.ToString("yyyy-MM-dd HH:mm 'UTC'", CultureInfo.InvariantCulture);
        var subject = (invite.Reset, language) switch
        {
            (true, "es") => "Restablece tu contraseña de anfitrión de Roundmates",
            (false, "es") => "Configura tu cuenta de anfitrión de Roundmates",
            (true, "en") => "Reset your Roundmates quizmaster password",
            (true, _) => "Herstel het wachtwoord van je Roundmates-quizmasteraccount",
            (false, "en") => "Set up your Roundmates quizmaster account",
            _ => "Stel je Roundmates-quizmasteraccount in"
        };
        return new EmailContent(subject)
        {
            PlainText = (invite.Reset, language) switch
            {
                (true, "es") => $"""
                    Se ha restablecido tu acceso de anfitrión de Roundmates.
                    Nombre de anfitrión: {invite.Name}
                    Código de restablecimiento de un solo uso: {invite.Code}
                    Caduca: {expires}

                    Abre {activation}, introduce el código y elige una nueva contraseña de al menos 12 caracteres.
                    Después inicia sesión con tu nombre de anfitrión y tu nueva contraseña. No necesitas una cuenta de Microsoft.
                    No compartas el código.
                    """,
                (false, "es") => $"""
                    Tu nombre de anfitrión: {invite.Name}
                    Código de un solo uso: {invite.Code}
                    Caduca: {expires}

                    Abre {activation}, introduce el código y elige una contraseña de al menos 12 caracteres.
                    Después inicia sesión con tu nombre de anfitrión y tu nueva contraseña. No necesitas una cuenta de Microsoft.
                    No compartas el código.
                    """,
                (true, "en") => $"""
                    Your Roundmates quizmaster access has been reset.
                    Quizmaster name: {invite.Name}
                    One-time reset code: {invite.Code}
                    Expires: {expires}

                    Open {activation}, enter the reset code and choose a new password of at least 12 characters.
                    Then sign in with your quizmaster name and new password. You do not need a Microsoft account.
                    Do not share the code.
                    """,
                (true, _) => $"""
                    Je Roundmates-quizmastertoegang is hersteld.
                    Quizmasternaam: {invite.Name}
                    Eenmalige herstelcode: {invite.Code}
                    Geldig tot: {expires}

                    Open {activation}, vul de herstelcode in en kies een nieuw wachtwoord van minimaal 12 tekens.
                    Meld je daarna aan met je quizmasternaam en nieuwe wachtwoord. Je hebt geen Microsoft-account nodig.
                    Deel de code niet met anderen.
                    """,
                (false, "en") => $"""
                Your quizmaster name: {invite.Name}
                One-time code: {invite.Code}
                Expires: {expires}

                Open {activation}, enter the code and choose a password of at least 12 characters.
                Then sign in with your quizmaster name and new password. You do not need a Microsoft account.
                Do not share the code.
                """,
                _ => $"""
                Je quizmasternaam: {invite.Name}
                Eenmalige code: {invite.Code}
                Geldig tot: {expires}

                Open {activation}, vul de code in en kies een wachtwoord van minimaal 12 tekens.
                Meld je daarna aan met je quizmasternaam en nieuwe wachtwoord. Je hebt geen Microsoft-account nodig.
                Deel de code niet met anderen.
                """
            },
        };
    }

    public async Task Send(HostInvite invite, string recipient, string language, ILogger logger, CancellationToken ct)
    {
        if (_client is null) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
        var content = CreateContent(invite, _activation!, language);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(25));
        try
        {
            var message = new EmailMessage(_sender, recipient, content);
            var operation = await _client.SendAsync(WaitUntil.Completed, message, deadline.Token);
            if (operation.Value.Status == EmailSendStatus.Succeeded) return;
            logger.LogWarning("Azure Email returned send status {Status}.", operation.Value.Status);
            throw new GameError(502, "Azure heeft de uitnodigingsmail niet geaccepteerd.");
        }
        catch (RequestFailedException error)
        {
            logger.LogWarning("Azure Email request failed with status {Status}, error code {ErrorCode}.", error.Status, error.ErrorCode);
            throw new GameError(502, "Het verzenden van de uitnodigingsmail is niet bevestigd.");
        }
        catch (AuthenticationFailedException)
        {
            logger.LogWarning("Azure Email managed identity authentication failed.");
            throw new GameError(502, "Azure Email kon niet worden aangemeld.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("Azure Email send confirmation timed out.");
            throw new GameError(504, "Het verzenden van de uitnodigingsmail is niet bevestigd.");
        }
    }

    private static bool TryOrigin(string? input, out Uri? uri) =>
        Uri.TryCreate(input, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps &&
        uri.HostNameType == UriHostNameType.Dns && uri.UserInfo.Length == 0 && uri.PathAndQuery == "/" && uri.Fragment.Length == 0;
}
