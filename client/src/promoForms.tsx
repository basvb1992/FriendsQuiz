import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage, hostApi } from './api';
import { useContactSignup } from './useContactSignup';
import { hostNameHint, hostNamePattern } from './hostNames';
import { ArtFrame, Sticker } from './BrandArt';
import { language, tr } from './language';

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
  const [confirmation, setConfirmation] = useState<'queued' | 'unavailable'>('unavailable');
  const [emailAvailable, setEmailAvailable] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    hostApi.auth().then(auth => {
      if (current) {
        setOpen(auth.requestsOpen !== false);
        setEmailAvailable(auth.development || auth.accountEmail === true);
      }
    }).catch(reason => { if (current) setError(errorMessage(reason)); });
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
      const answer = await hostApi.requestAccess({
        name: String(data.get('name')).trim(), password, message: String(data.get('message')),
        email: String(data.get('email')), language, leaveEmpty: String(data.get('leave_empty')),
      });
      form.reset();
      setConfirmation(answer.confirmation);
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
        <p>{confirmation === 'queued'
          ? tr('Bevestig eerst je e-mailadres via de mail die je ontvangt. Daarna beslist de beheerder; bij goedkeuring krijg je bericht. Controleer ook je spammap.',
            'First confirm your email address using the email we send. The administrator then decides; you are notified when approved. Check your spam folder too.',
            'Primero confirma tu correo con el mensaje que recibirás. Después decide el administrador; te avisamos si se aprueba. Revisa también el correo no deseado.')
          : tr('Je aanvraag is opgeslagen. In deze ontwikkelomgeving wordt geen e-mail verstuurd.',
            'Your request was saved. This development environment does not send email.',
            'Tu solicitud se ha guardado. Este entorno de desarrollo no envía correos.')}</p>
        <a className="promo-button" href={login}>{tr('Naar inloggen', 'Go to sign in', "Ir al inicio de sesión")}</a>
      </div>
    );
  }

  return (
    <form className="promo-request" onSubmit={event => void submit(event)}>
      <div className="promo-request-head">
        <ArtFrame id="scene-beta-signup" decorative sizes="6rem" className="promo-request-art" />
        <div className="promo-request-title">
          <Sticker>{tr('Bèta', 'Beta', 'Beta')}</Sticker>
          <h3>{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</h3>
        </div>
      </div>
      <p className="promo-request-intro">{tr('Roundmates is in bèta. We keuren quizmasteraanvragen handmatig goed. Kies een naam en wachtwoord en vertel kort waarom je quizzen wilt organiseren.',
        'Roundmates is in beta. We review and approve quizmaster requests by hand. Choose a name and password and briefly say why you want to host quizzes.',
        'Roundmates está en fase beta. Revisamos y aprobamos manualmente las solicitudes de anfitrión. Elige un nombre y una contraseña y explica brevemente por qué quieres organizar concursos.')}</p>
      <p className="promo-small">{tr('Verloop: je bevestigt je e-mailadres, een beheerder beoordeelt je aanvraag handmatig, daarna kun je inloggen. Vragen? Zet ze in je bericht.',
        'Steps: you confirm your email address, an administrator reviews your request by hand, then you can sign in. Questions? Put them in your message.',
        'Pasos: confirmas tu correo, un administrador revisa tu solicitud manualmente y después puedes iniciar sesión. ¿Preguntas? Escríbelas en tu mensaje.')}</p>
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
        <label htmlFor="promo-contact">{tr('E-mailadres', 'Email address', 'Correo electrónico')}</label>
        <input id="promo-contact" name="email" type="email" required maxLength={254} autoComplete="email" aria-describedby="promo-email-hint" />
        <small id="promo-email-hint">{tr('Verplicht voor bevestiging en accountmeldingen, niet voor marketing.',
          'Required for verification and account notifications, not marketing.',
          'Obligatorio para verificar la cuenta y recibir avisos, no publicidad.')}</small>
      </div>
      <div className="promo-trap" aria-hidden="true"><label htmlFor="promo-leave-empty">{tr('Laat dit leeg', 'Leave this empty', 'Deja este campo vacío')}</label><input id="promo-leave-empty" name="leave_empty" tabIndex={-1} autoComplete="off" /></div>
      {error && <p className="promo-error" role="alert">{error}</p>}
      {!emailAvailable && <p role="status">{tr('Aanmelden is tijdelijk niet beschikbaar: e-mail is niet ingesteld.',
        'Sign-up is temporarily unavailable: email is not configured.', 'El registro no está disponible temporalmente: el correo no está configurado.')}</p>}
      <button type="submit" className="promo-button promo-primary" disabled={busy || !emailAvailable}>{tr('Aanvraag versturen', 'Send request', "Enviar solicitud")}</button>
    </form>
  );
}
