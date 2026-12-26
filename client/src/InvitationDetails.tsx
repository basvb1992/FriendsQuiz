import { useState } from 'react';
import { errorMessage, hostApi, type HostInvite } from './api';
import { english, tr } from './language';

export function InvitationDetails({ invite, reset, emailEnabled, close }: {
  invite: HostInvite; reset: boolean; emailEnabled: boolean; close: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const [copyError, setCopyError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');
  const url = new URL('/?host=dashboard&activate=1', location.origin).href;
  const expires = new Date(invite.expiresUtc).toLocaleString(undefined, { timeZoneName: 'short' });
  const subject = reset ? tr('Herstel je Roundmates-quizmasteraccount', 'Reset your Roundmates quizmaster account')
    : tr('Uitnodiging voor Roundmates-quizmaster', 'Your Roundmates quizmaster invitation');
  const message = [
    reset ? tr('Je kunt het wachtwoord van je Roundmates-quizmasteraccount herstellen.',
      'You can reset the password for your Roundmates quizmaster account.')
      : tr('Je bent uitgenodigd om quizmaster te worden bij Roundmates.',
        'You have been invited to become a Roundmates quizmaster.'),
    '',
    `${tr('Quizmasternaam', 'Quizmaster name')}: ${invite.name}`,
    `${tr('Eenmalige code', 'One-time code')}: ${invite.code}`,
    `${tr('Geldig tot', 'Expires')}: ${expires}`,
    '',
    tr('Zo werkt het:', 'How to get started:'),
    `1. ${tr('Open', 'Open')} ${url}`,
    `2. ${tr('Vul de uitnodigingscode in en kies een wachtwoord van minimaal 12 tekens.',
      'Enter the invitation code and choose a password of at least 12 characters.')}`,
    `3. ${tr('Meld je daarna aan via "Aanmelden met quizmasteraccount" met je quizmasternaam en nieuwe wachtwoord.',
      'Then choose "Sign in with a quizmaster account" and sign in with your quizmaster name and new password.')}`,
    '',
    tr('Deze code werkt één keer. Deel hem niet met anderen. Je hebt hiervoor geen Microsoft-aanmelding nodig.',
      'This code works once. Do not share it with others. Microsoft sign-in is not required.'),
  ].join('\n');
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  return <section className="notice mt-4" aria-label={tr('Uitnodiging delen', 'Share invitation')}>
    <p>{tr('Deel deze code veilig met', 'Share this code securely with')} <strong>{invite.name}</strong>. {tr('De code wordt maar één keer getoond.', 'The code is shown only once.')}</p>
    <p><code>{invite.code}</code></p>
    <p>{tr('Geldig tot', 'Expires')}: {expires}</p>
    {emailEnabled && <form className="mt-2" onSubmit={async event => {
      event.preventDefault();
      if (sending || sent) return;
      const recipient = String(new FormData(event.currentTarget).get('recipient'));
      setSending(true);
      setSendError('');
      try {
        await hostApi.sendInvite(invite.code, recipient, english);
        setSent(true);
      } catch (reason) {
        setSendError(errorMessage(reason));
      } finally {
        setSending(false);
      }
    }}>
      <label>{tr('E-mailadres van de ontvanger', 'Recipient email address')}
        <input name="recipient" type="email" autoComplete="off" maxLength={254} required disabled={sending || sent} />
      </label>
      <div className="actions">
        <button className="button primary" disabled={sending || sent}>{sending
          ? tr('Bezig met verzenden…', 'Sending…')
          : tr('Verstuur uitnodiging', 'Send invitation')}</button>
      </div>
      {sent && <p role="status">{tr('Azure heeft de mail voor verzending geaccepteerd. Bezorging is nog niet bevestigd.',
        'Azure accepted the email for sending. Delivery is not yet confirmed.')}</p>}
      {sendError && <p className="error" role="alert">{sendError}</p>}
    </form>}
    {!emailEnabled && <p className="mt-2">{tr(
      'De e-mail bevat de eenmalige code en instructies. Je mailprogramma opent een concept; kies daar de ontvanger en verstuur het zelf.',
      'The email contains the one-time code and instructions. Your email app opens a draft; choose the recipient and send it yourself.')}</p>}
    {emailEnabled && <p className="mt-2">{tr(
      'Je kunt de uitnodiging ook kopiëren of als concept openen als terugvaloptie.',
      'You can also copy the invitation or open it as a draft as a fallback.')}</p>}
    <div className="actions">
      <a className={emailEnabled ? 'button' : 'button primary'} href={mailto}>{tr('Open uitnodigingsmail', 'Open invitation email')}</a>
      <button className="button" type="button" onClick={() => {
        setCopyStatus('');
        setCopyError('');
        if (!navigator.clipboard) {
          setCopyError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.'));
          return;
        }
        void navigator.clipboard.writeText(`${subject}\n\n${message}`).then(() => setCopyStatus(tr(
          'Uitnodiging gekopieerd. Deel deze alleen met de bedoelde ontvanger.',
          'Invitation copied. Share it only with the intended recipient.')))
          .catch(() => setCopyError(tr('Kopiëren is mislukt. Gebruik de mailknop of deel de code handmatig.',
            'Copying failed. Use the email button or share the code manually.')));
      }}>{tr('Kopieer uitnodiging', 'Copy invitation')}</button>
      <button className="button" type="button" onClick={close} disabled={sending}>{tr('Code verbergen', 'Hide code')}</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {copyError && <p className="error" role="alert">{copyError}</p>}
  </section>;
}
