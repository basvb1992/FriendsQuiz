import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage, hostApi } from './api';
import { useContactSignup } from './useContactSignup';
import { hostNameHint, hostNamePattern } from './hostNames';
import { tr } from './language';

const login = '/?host=dashboard';

/** The sign-up at the bottom of the site. Submitting it is the request for news; a confirmation mail follows before anything else is sent. */
export function NewsForm() {
  const { busy, error, done, note, submit } = useContactSignup('website');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await submit({ email: String(data.get('email')), accountInterest: false, marketing: true, leaveEmpty: String(data.get('leave_empty') ?? '') });
  }

  return (
    <div className="promo-news-box">
      {!done && (
        <form className="promo-news-form" onSubmit={event => void save(event)}>
          <div className="promo-field">
            <label htmlFor="news-email">{tr('E-mailadres', 'Email address', 'Correo electrónico')}</label>
            <input id="news-email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required aria-describedby="news-consent" />
          </div>
          <p className="promo-small" id="news-consent">{tr(
            'Met je aanmelding vraag je Roundmates om je af en toe nieuws, tips en aanbiedingen per e-mail te sturen. Je krijgt eerst een bevestigingsmail en kunt je altijd afmelden of je gegevens laten verwijderen.',
            'By signing up you ask Roundmates to send you occasional news, tips and offers by email. You first get a confirmation email, and you can unsubscribe or have your data deleted at any time.',
            'Al suscribirte pides a Roundmates que te envíe de vez en cuando novedades, consejos y ofertas por correo. Primero recibirás un correo de confirmación y puedes darte de baja o borrar tus datos cuando quieras.')}</p>
          <div className="promo-trap" aria-hidden="true"><label htmlFor="news-leave-empty">{tr('Laat dit leeg', 'Leave this empty', 'Deja este campo vacío')}</label><input id="news-leave-empty" name="leave_empty" tabIndex={-1} autoComplete="off" /></div>
          {error && <p className="promo-error" role="alert">{error}</p>}
          <button type="submit" className="promo-button promo-primary" disabled={busy}>{tr('Aanmelden', 'Sign up', 'Suscribirme')}</button>
        </form>
      )}
      <div role="status">{done && <>
        <h3>{tr('Bedankt!', 'Thank you!', '¡Gracias!')}</h3>
        <p>{note}</p>
      </>}</div>
    </div>
  );
}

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
        <button type="submit" className="promo-button">{tr('Ik doe mee', 'Join', "Entrar")}</button>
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
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.', "Las contraseñas no coinciden."));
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
      setError(failure instanceof ApiError || failure instanceof Error ? errorMessage(failure) : tr('Versturen is niet gelukt.', 'Sending failed.', "No se ha podido enviar."));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="promo-request">
        <h3>{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</h3>
        <p>{tr('Aanvragen staan op dit moment dicht. Heb je een uitnodigingscode van de beheerder? Open Inloggen en kies Uitnodigingscode gebruiken.',
          'Requests are closed right now. Do you have an invitation code from the administrator? Open Sign in and choose Redeem an invitation code.', "Ahora mismo no se aceptan solicitudes. ¿Tienes un código de invitación del administrador? Abre Iniciar sesión y elige Usar un código de invitación.")}</p>
        <a className="promo-button" href={login}>{tr('Inloggen', 'Sign in', "Iniciar sesión")}</a>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="promo-request" role="status">
        <h3>{tr('Aanvraag verstuurd.', 'Request sent.', "Solicitud enviada.")}</h3>
        <p>{tr('De beheerder beslist. Je krijgt geen e-mail: probeer het later gewoon via Inloggen met je quizmasternaam en wachtwoord. Speel intussen gerust mee met een kamercode.',
          'The administrator decides. You will not get an email: just try Sign in later with your quizmaster name and password. In the meantime, feel free to join a game with a room code.', "El administrador decide. No recibirás un correo: intenta iniciar sesión más tarde con tu nombre de anfitrión y tu contraseña. Mientras tanto, puedes unirte a una partida con un código de sala.")}</p>
        <a className="promo-button" href={login}>{tr('Naar inloggen', 'Go to sign in', "Ir al inicio de sesión")}</a>
      </div>
    );
  }

  return (
    <form className="promo-request" onSubmit={event => void submit(event)}>
      <h3>{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</h3>
      <p className="promo-request-intro">{tr('Kies een naam en wachtwoord en vertel kort waarom je quizzen wilt organiseren. De beheerder leest elke aanvraag zelf.',
        'Choose a name and password and briefly say why you want to host quizzes. The administrator reads every request personally.', "Elige un nombre y una contraseña y explica brevemente por qué quieres organizar concursos. El administrador lee cada solicitud personalmente.")}</p>
      <div className="promo-field">
        <label htmlFor="promo-name">{tr('Gewenste quizmasternaam', 'Preferred quizmaster name', "Nombre de anfitrión que prefieres")}</label>
        <input id="promo-name" name="name" required maxLength={32} pattern={hostNamePattern} autoComplete="username" aria-describedby="promo-name-hint" />
        <small id="promo-name-hint">{hostNameHint}</small>
      </div>
      <div className="promo-field">
        <label htmlFor="promo-password">{tr('Kies een wachtwoord', 'Choose a password', "Elige una contraseña")}</label>
        <input id="promo-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-confirm">{tr('Herhaal je wachtwoord', 'Repeat your password', "Repite la contraseña")}</label>
        <input id="promo-confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-message">{tr('Waarom wil je quizzen organiseren?', 'Why do you want to host quizzes?', "¿Por qué quieres organizar concursos?")}</label>
        <textarea id="promo-message" name="message" required minLength={10} maxLength={300} rows={3} />
      </div>
      <div className="promo-field">
        <label htmlFor="promo-contact">{tr('Contact (optioneel, alleen zichtbaar voor de beheerder)', 'Contact (optional, only visible to the administrator)', "Contacto (opcional, solo visible para el administrador)")}</label>
        <input id="promo-contact" name="contact" maxLength={120} autoComplete="off" />
      </div>
      <div className="promo-trap" aria-hidden="true"><label htmlFor="promo-leave-empty">{tr('Laat dit leeg', 'Leave this empty', 'Deja este campo vacío')}</label><input id="promo-leave-empty" name="leave_empty" tabIndex={-1} autoComplete="off" /></div>
      {error && <p className="promo-error" role="alert">{error}</p>}
      <button type="submit" className="promo-button promo-primary" disabled={busy}>{tr('Aanvraag versturen', 'Send request', "Enviar solicitud")}</button>
    </form>
  );
}
