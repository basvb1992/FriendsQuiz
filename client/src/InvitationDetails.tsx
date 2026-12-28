import { useState } from 'react';
import { errorMessage, hostApi, type HostInvite } from './api';
import { language, locale, tr } from './language';

export function InvitationDetails({ invite, reset, emailEnabled, close }: {
  invite: HostInvite; reset: boolean; emailEnabled: boolean; close: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const [copyError, setCopyError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');
  const url = new URL('/?host=dashboard&activate=1', location.origin).href;
  const expires = new Date(invite.expiresUtc).toLocaleString(locale, { timeZoneName: 'short' });
  const subject = reset ? tr('Herstel je Roundmates-quizmasteraccount', 'Reset your Roundmates quizmaster account', "Restablecer tu cuenta de anfitrión de Roundmates")
    : tr('Uitnodiging voor Roundmates-quizmaster', 'Your Roundmates quizmaster invitation', "Tu invitación de anfitrión de Roundmates");
  const message = [
    reset ? tr('Je kunt het wachtwoord van je Roundmates-quizmasteraccount herstellen.',
      'You can reset the password for your Roundmates quizmaster account.', "Puedes restablecer la contraseña de tu cuenta de anfitrión de Roundmates.")
      : tr('Je bent uitgenodigd om quizmaster te worden bij Roundmates.',
        'You have been invited to become a Roundmates quizmaster.', "Te han invitado a ser anfitrión de Roundmates."),
    '',
    `${tr('Gebruikersnaam (zonder spaties)', 'Username (no spaces)', 'Nombre de usuario (sin espacios)')}: ${invite.name}`,
    ...(invite.displayName ? [`${tr('Weergavenaam', 'Display name', 'Nombre para mostrar')}: ${invite.displayName}`] : []),
    `${tr('Eenmalige code', 'One-time code', "Código de un solo uso")}: ${invite.code}`,
    `${tr('Geldig tot', 'Expires', "Caduca")}: ${expires}`,
    '',
    tr('Zo werkt het:', 'How to get started:', "Cómo empezar:"),
    `1. ${tr('Open', 'Open', "Abre")} ${url}`,
    `2. ${tr('Vul de uitnodigingscode in en kies een wachtwoord van minimaal 12 tekens.',
      'Enter the invitation code and choose a password of at least 12 characters.', "Introduce el código de invitación y elige una contraseña de al menos 12 caracteres.")}`,
    `3. ${tr('Meld je daarna aan met je gebruikersnaam en nieuwe wachtwoord, niet met je weergavenaam.',
      'Then sign in with your username and new password, not your display name.', 'Después inicia sesión con tu nombre de usuario y tu nueva contraseña, no con tu nombre para mostrar.')}`,
    '',
    tr('Deze code werkt één keer. Deel hem niet met anderen. Je hebt hiervoor geen Microsoft-aanmelding nodig.',
      'This code works once. Do not share it with others. Microsoft sign-in is not required.', "Este código se puede usar una sola vez. No lo compartas. No necesitas iniciar sesión con Microsoft."),
  ].join('\n');
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  return <section className="notice mt-4" aria-label={tr('Uitnodiging delen', 'Share invitation', "Compartir invitación")}>
    <p>{tr('Deel deze code veilig met', 'Share this code securely with', "Comparte este código de forma segura con")} <strong>{invite.name}</strong>. {tr('De code wordt maar één keer getoond.', 'The code is shown only once.', "El código se muestra una sola vez.")}</p>
    <p><code>{invite.code}</code></p>
    <p>{tr('Geldig tot', 'Expires', "Caduca")}: {expires}</p>
    {emailEnabled && <form className="mt-2" onSubmit={async event => {
      event.preventDefault();
      if (sending || sent) return;
      const recipient = String(new FormData(event.currentTarget).get('recipient'));
      setSending(true);
      setSendError('');
      try {
        await hostApi.sendInvite(invite.code, recipient, language);
        setSent(true);
      } catch (reason) {
        setSendError(errorMessage(reason));
      } finally {
        setSending(false);
      }
    }}>
      <label>{tr('E-mailadres van de ontvanger', 'Recipient email address', "Correo electrónico del destinatario")}
        <input name="recipient" type="email" autoComplete="off" maxLength={254} required disabled={sending || sent} />
      </label>
      <div className="actions">
        <button className="button primary" disabled={sending || sent}>{sending
          ? tr('Bezig met verzenden…', 'Sending…', "Enviando…")
          : tr('Verstuur uitnodiging', 'Send invitation', "Enviar invitación")}</button>
      </div>
      {sent && <p role="status">{tr('Azure heeft de mail voor verzending geaccepteerd. Bezorging is nog niet bevestigd.',
        'Azure accepted the email for sending. Delivery is not yet confirmed.', "Azure ha aceptado el correo para su envío. La entrega aún no está confirmada.")}</p>}
      {sendError && <p className="error" role="alert">{sendError}</p>}
    </form>}
    {!emailEnabled && <p className="mt-2">{tr(
      'De e-mail bevat de eenmalige code en instructies. Je mailprogramma opent een concept; kies daar de ontvanger en verstuur het zelf.',
      'The email contains the one-time code and instructions. Your email app opens a draft; choose the recipient and send it yourself.', "El correo contiene el código de un solo uso y las instrucciones. Tu aplicación de correo abre un borrador; elige el destinatario y envíalo tú mismo.")}</p>}
    {emailEnabled && <p className="mt-2">{tr(
      'Je kunt de uitnodiging ook kopiëren of als concept openen als terugvaloptie.',
      'You can also copy the invitation or open it as a draft as a fallback.', "También puedes copiar la invitación o abrir un borrador como alternativa.")}</p>}
    <div className="actions">
      <a className={emailEnabled ? 'button' : 'button primary'} href={mailto}>{tr('Open uitnodigingsmail', 'Open invitation email', "Abrir correo de invitación")}</a>
      <button className="button" type="button" onClick={() => {
        setCopyStatus('');
        setCopyError('');
        if (!navigator.clipboard) {
          setCopyError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.', "Este navegador no permite copiar."));
          return;
        }
        void navigator.clipboard.writeText(`${subject}\n\n${message}`).then(() => setCopyStatus(tr(
          'Uitnodiging gekopieerd. Deel deze alleen met de bedoelde ontvanger.',
          'Invitation copied. Share it only with the intended recipient.', "Invitación copiada. Compártela solo con el destinatario previsto.")))
          .catch(() => setCopyError(tr('Kopiëren is mislukt. Gebruik de mailknop of deel de code handmatig.',
            'Copying failed. Use the email button or share the code manually.', "No se pudo copiar. Usa el botón de correo o comparte el código manualmente.")));
      }}>{tr('Kopieer uitnodiging', 'Copy invitation', "Copiar invitación")}</button>
      <button className="button" type="button" onClick={close} disabled={sending}>{tr('Code verbergen', 'Hide code', "Ocultar código")}</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {copyError && <p className="error" role="alert">{copyError}</p>}
  </section>;
}
