import { type FormEvent, useState } from 'react';
import { errorMessage, hostApi } from './api';
import { tr } from './language';

// Opened from the mail an administrator's approval sends: the token travels in the fragment, never in the query string.
export function AccountSetup() {
  const [token] = useState(() => location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    setError('');
    if (password !== String(data.get('confirm'))) {
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.', 'Las contraseñas no coinciden.'));
      return;
    }
    setBusy(true);
    try {
      await hostApi.redeem(token, password);
      history.replaceState(null, '', location.pathname + location.search);
      setDone(true);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  return <section className="panel" id="account-setup">
    <h1>{tr('Kies je wachtwoord', 'Choose your password', 'Elige tu contraseña')}</h1>
    {done ? <>
      <p role="status">{tr('Je wachtwoord is ingesteld. Je kunt nu aanmelden met je gebruikersnaam en dit wachtwoord.',
        'Your password is set. You can now sign in with your username and this password.',
        'Tu contraseña está establecida. Ya puedes iniciar sesión con tu nombre de usuario y esta contraseña.')}</p>
      <a className="button primary mt-4" href="/?host=dashboard">{tr('Naar aanmelden', 'Go to sign in', 'Ir a iniciar sesión')}</a>
    </> : <>
      <p className="lead">{tr('Je aanvraag is goedgekeurd. Kies hieronder zelf een wachtwoord van minstens 12 tekens. Deze link werkt één keer.',
        'Your request is approved. Choose your own password of at least 12 characters below. This link works once.',
        'Tu solicitud ha sido aprobada. Elige abajo tu propia contraseña de al menos 12 caracteres. Este enlace funciona una vez.')}</p>
      {token ? <form className="grid gap-4 mt-4" onSubmit={event => void save(event)}>
        <label>{tr('Nieuw wachtwoord', 'New password', 'Nueva contraseña')}<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" /></label>
        <label>{tr('Herhaal wachtwoord', 'Confirm password', 'Confirmar contraseña')}<input name="confirm" type="password" required minLength={12} maxLength={256} autoComplete="new-password" /></label>
        <button className="button primary" disabled={busy}>{tr('Wachtwoord instellen', 'Set password', 'Establecer contraseña')}</button>
      </form> : <p role="status">{tr('Deze link is onvolledig. Open de link uit de e-mail opnieuw of neem contact op met de beheerder.',
        'This link is incomplete. Open the link from the email again or contact the administrator.',
        'Este enlace está incompleto. Abre de nuevo el enlace del correo o contacta con el administrador.')}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <a className="text-link mt-4" href="/?host=dashboard">{tr('Naar aanmelden', 'Go to sign in', 'Ir a iniciar sesión')}</a>
    </>}
  </section>;
}
