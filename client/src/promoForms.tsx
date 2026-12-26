import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage, hostApi } from './api';
import { hostNameHint, hostNamePattern } from './hostNames';
import { tr } from './language';

const login = '/?host=dashboard';

/** A plain GET form to /?room=CODE, so joining works the same as scanning the QR code. */
export function JoinCodeForm({ id, label }: { id: string; label: string }) {
  const [code, setCode] = useState('');
  return (
    <form className="promo-join" action="/" method="get">
      <label htmlFor={id}>{label}</label>
      <div className="promo-join-row">
        <input
          id={id}
          name="room"
          value={code}
          onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="QX7K4M"
          minLength={6}
          maxLength={6}
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <button type="submit" className="promo-button">{tr('Ik doe mee', 'Join')}</button>
      </div>
    </form>
  );
}

/** The same request the quizmaster dashboard sends, so the administrator sees it in the same list. */
export function RequestForm() {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    hostApi.auth().then(auth => { if (current) setOpen(auth.requestsOpen !== false); }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    setError('');
    if (password !== String(data.get('confirm'))) {
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.'));
      return;
    }
    setBusy(true);
    try {
      await hostApi.requestAccess({
        name: String(data.get('name')).trim(), password, message: String(data.get('message')),
        contact: String(data.get('contact')), leaveEmpty: String(data.get('leave_empty')),
      });
      form.reset();
      setSent(true);
    } catch (failure) {
      setError(failure instanceof ApiError || failure instanceof Error ? errorMessage(failure) : tr('Versturen is niet gelukt.', 'Sending failed.'));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="promo-request">
        <h3>{tr('Organiseer een avond', 'Host a night')}</h3>
        <p>{tr('Aanvragen staan op dit moment dicht. Heb je een uitnodigingscode van de beheerder? Open Inloggen en kies Uitnodigingscode gebruiken.',
          'Requests are closed right now. Do you have an invitation code from the administrator? Open Sign in and choose Redeem an invitation code.')}</p>
        <a className="promo-button" href={login}>{tr('Inloggen', 'Sign in')}</a>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="promo-request" role="status">
        <h3>{tr('Aanvraag verstuurd.', 'Request sent.')}</h3>
        <p>{tr('De beheerder beslist. Je krijgt geen e-mail: probeer het later gewoon via Inloggen met je quizmasternaam en wachtwoord. Speel intussen gerust mee met een kamercode.',
          'The administrator decides. You will not get an email: just try Sign in later with your quizmaster name and password. In the meantime, feel free to join a game with a room code.')}</p>
        <a className="promo-button" href={login}>{tr('Naar inloggen', 'Go to sign in')}</a>
      </div>
    );
  }

  return (
    <form className="promo-request" onSubmit={event => void submit(event)}>
      <h3>{tr('Organiseer een avond', 'Host a night')}</h3>
      <p className="promo-request-intro">{tr('Kies een naam en wachtwoord en vertel kort waarom je quizzen wilt organiseren. De beheerder leest elke aanvraag zelf.',
        'Choose a name and password and briefly say why you want to host quizzes. The administrator reads every request personally.')}</p>
      <div className="promo-field">
        <label htmlFor="promo-name">{tr('Gewenste quizmasternaam', 'Preferred quizmaster name')}</label>
        <input id="promo-name" name="name" required maxLength={32} pattern={hostNamePattern} autoComplete="username" aria-describedby="promo-name-hint" />
        <small id="promo-name-hint">{hostNameHint}</small>
      </div>
      <div className="promo-field">
        <label htmlFor="promo-password">{tr('Kies een wachtwoord', 'Choose a password')}</label>
        <input id="promo-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-confirm">{tr('Herhaal je wachtwoord', 'Repeat your password')}</label>
        <input id="promo-confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-message">{tr('Waarom wil je quizzen organiseren?', 'Why do you want to host quizzes?')}</label>
        <textarea id="promo-message" name="message" required minLength={10} maxLength={300} rows={3} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-contact">{tr('Contact (optioneel, alleen zichtbaar voor de beheerder)', 'Contact (optional, only visible to the administrator)')}</label>
        <input id="promo-contact" name="contact" maxLength={120} autoComplete="off" />
      </div>
      <div className="promo-trap" aria-hidden="true"><label htmlFor="promo-leave-empty">Leave this empty</label><input id="promo-leave-empty" name="leave_empty" tabIndex={-1} autoComplete="off" /></div>
      {error && <p className="promo-error" role="alert">{error}</p>}
      <button type="submit" className="promo-button promo-primary" disabled={busy}>{tr('Aanvraag versturen', 'Send request')}</button>
    </form>
  );
}
