using System.Globalization;
using Azure;
using Azure.Communication.Email;
using Azure.Identity;

namespace FriendsQuiz;

internal sealed class InvitationEmail
{
    private readonly EmailClient? _client;
    private readonly string _sender = "";
    private readonly Uri? _site;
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
        _site = site;
        _activation = new(site!, "/?host=dashboard&activate=1");
        var options = new EmailClientOptions();
        options.Retry.MaxRetries = 0;
        _client = new(service!, new ManagedIdentityCredential(), options);
    }

    public bool Enabled => _client is not null;

    public static bool IsAddress(string? value) => EmailAddresses.IsValid(value);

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
                    Nombre de usuario (sin espacios): {invite.Name}
                    Código de restablecimiento de un solo uso: {invite.Code}
                    Caduca: {expires}

                    Abre {activation}, introduce el código y elige una nueva contraseña de al menos 12 caracteres.
                    Después inicia sesión con tu nombre de usuario y tu nueva contraseña, no con tu nombre para mostrar. No necesitas una cuenta de Microsoft.
                    No compartas el código.
                    """,
                (false, "es") => $"""
                    Tu nombre de usuario (sin espacios): {invite.Name}
                    Código de un solo uso: {invite.Code}
                    Caduca: {expires}

                    Abre {activation}, introduce el código y elige una contraseña de al menos 12 caracteres.
                    Después inicia sesión con tu nombre de usuario y tu nueva contraseña, no con tu nombre para mostrar. No necesitas una cuenta de Microsoft.
                    No compartas el código.
                    """,
                (true, "en") => $"""
                    Your Roundmates quizmaster access has been reset.
                    Username (no spaces): {invite.Name}
                    One-time reset code: {invite.Code}
                    Expires: {expires}

                    Open {activation}, enter the reset code and choose a new password of at least 12 characters.
                    Then sign in with your username and new password, not your display name. You do not need a Microsoft account.
                    Do not share the code.
                    """,
                (true, _) => $"""
                    Je Roundmates-quizmastertoegang is hersteld.
                    Gebruikersnaam (zonder spaties): {invite.Name}
                    Eenmalige herstelcode: {invite.Code}
                    Geldig tot: {expires}

                    Open {activation}, vul de herstelcode in en kies een nieuw wachtwoord van minimaal 12 tekens.
                    Meld je daarna aan met je gebruikersnaam en nieuwe wachtwoord, niet met je weergavenaam. Je hebt geen Microsoft-account nodig.
                    Deel de code niet met anderen.
                    """,
                (false, "en") => $"""
                Your username (no spaces): {invite.Name}
                One-time code: {invite.Code}
                Expires: {expires}

                Open {activation}, enter the code and choose a password of at least 12 characters.
                Then sign in with your username and new password, not your display name. You do not need a Microsoft account.
                Do not share the code.
                """,
                _ => $"""
                Je gebruikersnaam (zonder spaties): {invite.Name}
                Eenmalige code: {invite.Code}
                Geldig tot: {expires}

                Open {activation}, vul de code in en kies een wachtwoord van minimaal 12 tekens.
                Meld je daarna aan met je gebruikersnaam en nieuwe wachtwoord, niet met je weergavenaam. Je hebt geen Microsoft-account nodig.
                Deel de code niet met anderen.
                """
            },
        };
    }

    public async Task Send(HostInvite invite, string recipient, string language, ILogger logger, CancellationToken ct)
    {
        if (_client is null) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
        await Dispatch(CreateContent(invite, _activation!, language), recipient, WaitUntil.Completed, logger, ct);
    }

    // Asks a visitor to confirm a marketing opt-in. The mail is only handed to Azure (not waited for): the contact mailer paces
    // these sends itself, and Azure's status polling has a much lower quota than sending.
    public async Task SendConfirmation(string recipient, string language, string token, ILogger logger, CancellationToken ct)
    {
        if (_client is null) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
        await Dispatch(CreateConfirmation(_site!, token, language), recipient, WaitUntil.Started, logger, ct);
    }

    // Tells someone that their address was kept for an account, and gives them the link to have it removed again.
    public async Task SendReceipt(string recipient, string language, string token, ILogger logger, CancellationToken ct)
    {
        if (_client is null) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
        await Dispatch(CreateReceipt(_site!, token, language), recipient, WaitUntil.Started, logger, ct);
    }

    public async Task SendAccountMail(HostAccountMail job, ILogger logger, CancellationToken ct)
    {
        if (_client is null) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
        if (!IsAddress(job.Email)) throw new GameError(400, "Vul één geldig e-mailadres in.");
        var content = job.Kind == "confirm"
            ? CreateAccountConfirmation(_site!, job.Token ?? throw new InvalidOperationException("Account mail token is missing."), job.Language)
            : job.Kind == "approved" ? CreateAccountApproval(_site!, job.Name, job.Language)
            : throw new InvalidOperationException("Unknown account mail kind.");
        await Dispatch(content, job.Email, WaitUntil.Started, logger, ct);
    }

    internal static EmailContent CreateAccountConfirmation(Uri site, string token, string language)
    {
        // A fragment is not sent in an HTTP request, keeping the verification secret out of access logs and referrers.
        var link = new Uri(site, $"/?account=confirm#{Uri.EscapeDataString(token)}");
        return language switch
        {
            "en" => new EmailContent("Confirm your Roundmates quizmaster sign-up")
            {
                PlainText = $"""
                    Someone requested a Roundmates quizmaster account with this email address. Was that you?
                    Open the link and press "Confirm my email address":

                    {link}

                    The link is valid for seven days and can only confirm this sign-up. The administrator must still approve your request before you can sign in.
                    This is not a news or marketing subscription. If you did not request an account, ignore this email.
                    """
            },
            "es" => new EmailContent("Confirma tu solicitud de anfitrión de Roundmates")
            {
                PlainText = $"""
                    Alguien ha solicitado una cuenta de anfitrión de Roundmates con este correo. ¿Fuiste tú?
                    Abre el enlace y pulsa «Confirmar mi correo»:

                    {link}

                    El enlace es válido durante siete días y solo confirma esta solicitud. El administrador todavía debe aprobarla antes de que puedas iniciar sesión.
                    Esto no te suscribe a novedades ni a publicidad. Si no solicitaste una cuenta, ignora este correo.
                    """
            },
            _ => new EmailContent("Bevestig je Roundmates-quizmasteraanmelding")
            {
                PlainText = $"""
                    Iemand heeft een Roundmates-quizmasteraccount aangevraagd met dit e-mailadres. Was jij dat?
                    Open de link en klik op "Bevestig mijn e-mailadres":

                    {link}

                    De link is zeven dagen geldig en bevestigt alleen deze aanmelding. De beheerder moet je aanvraag nog goedkeuren voordat je kunt aanmelden.
                    Dit is geen aanmelding voor nieuws of marketing. Heb je geen account aangevraagd? Negeer dan deze e-mail.
                    """
            }
        };
    }

    internal static EmailContent CreateAccountApproval(Uri site, string username, string language)
    {
        var link = new Uri(site, "/?host=dashboard");
        return language switch
        {
            "en" => new EmailContent("Your Roundmates quizmaster account is approved")
            {
                PlainText = $"Your request has been approved. Sign in at {link} with your username {username} and the password you chose when signing up. You can now create and host quizzes. This is an account notification, not a marketing subscription."
            },
            "es" => new EmailContent("Tu cuenta de anfitrión de Roundmates está aprobada")
            {
                PlainText = $"Tu solicitud ha sido aprobada. Inicia sesión en {link} con tu nombre de usuario {username} y la contraseña que elegiste al solicitar la cuenta. Ya puedes crear y organizar concursos. Es un aviso de tu cuenta, no una suscripción a publicidad."
            },
            _ => new EmailContent("Je Roundmates-quizmasteraccount is goedgekeurd")
            {
                PlainText = $"Je aanvraag is goedgekeurd. Meld je aan op {link} met je gebruikersnaam {username} en het wachtwoord dat je bij je aanmelding koos. Je kunt nu quizzen maken en organiseren. Dit is een accountmelding, geen aanmelding voor marketing."
            }
        };
    }

    internal static EmailContent CreateConfirmation(Uri site, string token, string language)
    {
        var confirm = new Uri(site, $"/?contact=confirm&token={token}");
        var remove = new Uri(site, $"/?contact=unsubscribe&token={token}");
        return language switch
        {
            "es" => new EmailContent("Confirma tu suscripción a las novedades de Roundmates")
            {
                PlainText = $"""
                    Alguien ha indicado esta dirección de correo para recibir novedades y noticias de Roundmates. ¿Fuiste tú? Confirma tu suscripción:

                    {confirm}

                    El enlace es válido durante 7 días. Hasta que lo confirmes no te enviaremos nada, y si no haces nada la solicitud caduca sola.

                    ¿No fuiste tú, o quieres que borremos tus datos? Abre este enlace y elige «Borrar mis datos»:

                    {remove}
                    """
            },
            "en" => new EmailContent("Confirm your Roundmates news subscription")
            {
                PlainText = $"""
                    Someone entered this email address to receive news and updates from Roundmates. Was that you? Confirm your subscription:

                    {confirm}

                    The link is valid for 7 days. We send nothing until you confirm, and if you do nothing the request lapses on its own.

                    Was it not you, or do you want your data removed? Open this link and choose "Delete my data":

                    {remove}
                    """
            },
            _ => new EmailContent("Bevestig je aanmelding voor Roundmates-nieuws")
            {
                PlainText = $"""
                    Iemand heeft dit e-mailadres opgegeven om nieuws en updates van Roundmates te ontvangen. Was jij dat? Bevestig dan je aanmelding:

                    {confirm}

                    De link is 7 dagen geldig. Zolang je niet bevestigt, sturen we niets. Doe je niets, dan vervalt de aanvraag vanzelf.

                    Was jij het niet, of wil je dat we je gegevens verwijderen? Open dan deze link en kies "Verwijder mijn gegevens":

                    {remove}
                    """
            },
        };
    }

    internal static EmailContent CreateReceipt(Uri site, string token, string language)
    {
        var remove = new Uri(site, $"/?contact=delete&token={token}");
        return language switch
        {
            "es" => new EmailContent("Tu correo se ha guardado para una cuenta de Roundmates")
            {
                PlainText = $"""
                    Alguien ha guardado esta dirección de correo para una cuenta de Roundmates. ¿Fuiste tú? Entonces no tienes que hacer nada.

                    Las cuentas para participantes todavía no existen. Solo usaremos tu dirección para avisarte cuando puedas crear una, y para nada más. Esto no te suscribe a novedades ni a ofertas.

                    ¿No fuiste tú, o quieres que borremos tu dirección? Abre este enlace y elige «Borrar mis datos»:

                    {remove}
                    """
            },
            "en" => new EmailContent("Your email address was saved for a Roundmates account")
            {
                PlainText = $"""
                    Someone saved this email address for a Roundmates account. Was that you? Then you do not need to do anything.

                    Player accounts do not exist yet. We only use your address to tell you when you can create one, and for nothing else. This does not sign you up for news or offers.

                    Was it not you, or do you want us to delete your address? Open this link and choose "Delete my data":

                    {remove}
                    """
            },
            _ => new EmailContent("Je e-mailadres is bewaard voor een Roundmates-account")
            {
                PlainText = $"""
                    Iemand heeft dit e-mailadres bewaard voor een Roundmates-account. Was jij dat? Dan hoef je niets te doen.

                    Accounts voor deelnemers bestaan nog niet. We gebruiken je adres alleen om je te laten weten wanneer je er een kunt maken, en voor niets anders. Hiermee meld je je niet aan voor nieuws of aanbiedingen.

                    Was jij het niet, of wil je dat we je adres verwijderen? Open dan deze link en kies "Verwijder mijn gegevens":

                    {remove}
                    """
            },
        };
    }

    private async Task Dispatch(EmailContent content, string recipient, WaitUntil wait, ILogger logger, CancellationToken ct)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(25));
        try
        {
            var message = new EmailMessage(_sender, recipient, content);
            var operation = await _client!.SendAsync(wait, message, deadline.Token);
            if (wait == WaitUntil.Started || operation.Value.Status == EmailSendStatus.Succeeded) return;
            logger.LogWarning("Azure Email returned send status {Status}.", operation.Value.Status);
            throw new GameError(502, "Azure heeft de uitnodigingsmail niet geaccepteerd.", "mail-refused");
        }
        catch (RequestFailedException error)
        {
            logger.LogWarning("Azure Email request failed with status {Status}, error code {ErrorCode}.", error.Status, error.ErrorCode);
            throw new GameError(502, "Het verzenden van de uitnodigingsmail is niet bevestigd.",
                error.Status switch { 401 or 403 => "mail-auth", 429 => "mail-throttled", _ => "mail-provider" });
        }
        catch (AuthenticationFailedException)
        {
            logger.LogWarning("Azure Email managed identity authentication failed.");
            throw new GameError(502, "Azure Email kon niet worden aangemeld.", "mail-auth");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("Azure Email send confirmation timed out.");
            throw new GameError(504, "Het verzenden van de uitnodigingsmail is niet bevestigd.", "mail-timeout");
        }
    }

    private static bool TryOrigin(string? input, out Uri? uri) =>
        Uri.TryCreate(input, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps &&
        uri.HostNameType == UriHostNameType.Dns && uri.UserInfo.Length == 0 && uri.PathAndQuery == "/" && uri.Fragment.Length == 0;
}
