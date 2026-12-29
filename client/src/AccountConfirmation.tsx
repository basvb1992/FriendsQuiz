import { type FormEvent, useState } from 'react';
import { errorMessage, hostApi } from './api';
import { tr } from './language';

export function AccountConfirmation() {
  const [token] = useState(() => location.hash.slice(1));
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const answer = await hostApi.confirmAccountEmail(token);
      setResult(answer.outcome);
      if (answer.outcome === 'confirmed' || answer.outcome === 'already') history.replaceState(null, '', location.pathname + location.search);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const answer = await hostApi.resendAccountEmail(String(data.get('name')), String(data.get('password')));
      form.reset();
      setMessage(answer.confirmation === 'queued'
        ? tr('Een nieuwe bevestigingsmail staat klaar. Controleer je inbox en spammap.',
          'A new confirmation email is queued. Check your inbox and spam folder.',
          'Hay un nuevo correo de confirmación pendiente de envío. Revisa tu bandeja de entrada y el correo no deseado.')
        : tr('In deze ontwikkelomgeving wordt geen e-mail verstuurd.', 'This development environment does not send email.', 'Este entorno de desarrollo no envía correos.'));
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  const done = result === 'confirmed' || result === 'already';
  return <section className="panel">
    <h1>{tr('Bevestig je e-mailadres', 'Confirm your email address', 'Confirma tu correo')}</h1>
    <p className="lead">{tr('Bevestig dat jij dit quizmasteraccount hebt aangevraagd. Je krijgt pas toegang na goedkeuring door de beheerder. Dit is geen aanmelding voor nieuws of marketing.',
      'Confirm that you requested this quizmaster account. You only get access after administrator approval. This is not a news or marketing subscription.',
      'Confirma que solicitaste esta cuenta de anfitrión. Solo tendrás acceso después de la aprobación del administrador. Esto no te suscribe a novedades ni a publicidad.')}</p>
    {done ? <p role="status">{tr('Je e-mailadres is bevestigd. Je aanvraag wacht nu op de beheerder. Als je al bent goedgekeurd, kun je aanmelden.',
      'Your email address is confirmed. Your request now awaits administrator approval. If already approved, you can sign in.',
      'Tu correo está confirmado. Tu solicitud espera ahora la aprobación del administrador. Si ya está aprobada, puedes iniciar sesión.')}</p>
      : result && <p role="status">{result === 'expired'
        ? tr('Deze link is verlopen. Vraag hieronder een nieuwe aan.', 'This link has expired. Request a new one below.', 'Este enlace ha caducado. Solicita otro abajo.')
        : tr('Deze link werkt niet meer. Vraag hieronder een nieuwe aan of neem contact op met de beheerder.', 'This link no longer works. Request a new one below or contact the administrator.', 'Este enlace ya no funciona. Solicita otro abajo o contacta con el administrador.')}</p>}
    {!done && token && <button className="button primary mt-4" disabled={busy} onClick={() => void confirm()}>
      {tr('Bevestig mijn e-mailadres', 'Confirm my email address', 'Confirmar mi correo')}
    </button>}
    {!done && <details className="mt-4" open={!token || undefined}>
      <summary>{tr('Nieuwe bevestigingsmail aanvragen', 'Request a new confirmation email', 'Solicitar otro correo de confirmación')}</summary>
      <p className="muted">{tr('Gebruik de gegevens van je aanvraag. Maximaal drie mails, met minstens een uur ertussen.',
        'Use your sign-up credentials. At most three emails, at least one hour apart.',
        'Usa los datos de tu solicitud. Como máximo tres correos, con al menos una hora entre ellos.')}</p>
      <form className="grid gap-4 mt-4" onSubmit={resend}>
        <label>{tr('Gebruikersnaam', 'Username', 'Nombre de usuario')}<input name="name" required autoComplete="username" maxLength={32} /></label>
        <label>{tr('Wachtwoord', 'Password', 'Contraseña')}<input name="password" type="password" required autoComplete="current-password" maxLength={256} /></label>
        <button className="button" disabled={busy}>{tr('Opnieuw versturen', 'Resend', 'Volver a enviar')}</button>
      </form>
    </details>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <a className="text-link mt-4" href="/?host=dashboard">{tr('Naar aanmelden', 'Go to sign in', 'Ir a iniciar sesión')}</a>
  </section>;
}
