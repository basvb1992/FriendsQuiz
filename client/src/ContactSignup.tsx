import { type FormEvent, useId } from 'react';
import { useContactSignup } from './useContactSignup';
import { tr } from './language';
import { useSite } from './siteSettings';
import './contact.css';

/** Offered to players on their own phone once the quiz is over, never on the TV. What is typed here is not linked to the player, the room or the host. */
export function ContactSignup() {
  const id = useId();
  const { busy, error, done, note, submit, fail } = useContactSignup('participant');
  const site = useSite();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const entry = {
      email: String(data.get('email')),
      accountInterest: data.has('account'),
      marketing: data.has('news'),
      leaveEmpty: String(data.get('leave_empty') ?? ''),
    };
    if (!entry.accountInterest && !entry.marketing) {
      fail(tr('Kies waarvoor we je e-mailadres mogen bewaren.', 'Choose what we may keep your email address for.', 'Elige para qué podemos guardar tu correo.'));
      return;
    }
    await submit(entry);
  }

  if (site && !site.contactForm && !done) return null;

  return <section className="contact-card" aria-labelledby={`${id}-title`}>
    <p className="eyebrow">{tr('Blijf in contact', 'Stay in touch', 'Mantente en contacto')}</p>
    <h2 id={`${id}-title`}>{done ? tr('Bedankt!', 'Thank you!', '¡Gracias!') : tr('Bewaar je e-mailadres', 'Save your email address', 'Guarda tu correo')}</h2>
    {!done && <>
      <p>{tr('Helemaal optioneel. Je adres staat los van je naam, deze kamer en de quizmaster; die zien het nooit.',
        'Completely optional. Your address is kept apart from your name, this room and the quizmaster, who never see it.',
        'Totalmente opcional. Tu dirección se guarda aparte de tu nombre, esta sala y el anfitrión, que nunca la ven.')}</p>
      <form onSubmit={event => void save(event)}>
        <label>{tr('E-mailadres', 'Email address', 'Correo electrónico')}
          <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required /></label>
        <fieldset>
          <legend>{tr('Waarvoor mogen we je adres bewaren?', 'What may we keep your address for?', '¿Para qué podemos guardar tu dirección?')}</legend>
          <div className="contact-check">
            <label className="check"><input name="account" type="checkbox" aria-describedby={`${id}-account`} />
              {tr('Bewaar mijn adres voor een Roundmates-account', 'Keep my address for a Roundmates account', 'Guarda mi dirección para una cuenta de Roundmates')}</label>
            <small id={`${id}-account`}>{tr('Spelersaccounts bestaan nog niet. We gebruiken je adres alleen om je te laten weten wanneer je er een kunt maken. Dit is geen aanmelding voor nieuws.',
              'Player accounts do not exist yet. We only use your address to tell you when you can create one. This is not a news subscription.',
              'Las cuentas de jugador aún no existen. Solo usamos tu dirección para avisarte cuando puedas crear una. No es una suscripción a novedades.')}</small>
          </div>
          <div className="contact-check">
            <label className="check"><input name="news" type="checkbox" aria-describedby={`${id}-news`} />
              {tr('Stuur mij nieuws, tips en aanbiedingen van Roundmates per e-mail', 'Send me news, tips and offers from Roundmates by email', 'Envíame novedades, consejos y ofertas de Roundmates por correo')}</label>
            <small id={`${id}-news`}>{tr('Je krijgt eerst een bevestigingsmail; zonder klik op de link ontvang je niets. Afmelden kan altijd.',
              'You first get a confirmation email; until you click the link in it you receive nothing. You can unsubscribe at any time.',
              'Primero recibirás un correo de confirmación; hasta que hagas clic en el enlace no recibirás nada. Puedes darte de baja cuando quieras.')}</small>
          </div>
        </fieldset>
        <div className="hp-field" aria-hidden="true"><label>{tr('Laat dit leeg', 'Leave this empty', 'Deja este campo vacío')}<input name="leave_empty" tabIndex={-1} autoComplete="off" /></label></div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions"><button className="button primary" disabled={busy}>{tr('Opslaan', 'Save', 'Guardar')}</button></div>
      </form>
      <details>
        <summary>{tr('Wat gebeurt er met mijn e-mailadres?', 'What happens to my email address?', '¿Qué pasa con mi correo?')}</summary>
        <p>{tr('Het wordt apart bewaard, los van je naam, deze kamer en de quiz. De quizmaster en het tv-scherm zien het nooit.',
          'It is stored apart from your name, this room and the quiz. The quizmaster and the TV screen never see it.',
          'Se guarda aparte de tu nombre, esta sala y el concurso. El anfitrión y la pantalla de TV nunca lo ven.')}</p>
        <p>{tr('We gebruiken het alleen waarvoor je een vinkje zet. Elke e-mail die we sturen bevat een link om je af te melden of je gegevens te laten verwijderen.',
          'We only use it for what you tick. Every email we send contains a link to unsubscribe or have your data deleted.',
          'Solo lo usamos para lo que marques. Cada correo que enviamos incluye un enlace para darte de baja o borrar tus datos.')}</p>
        <p>{tr('Een aanmelding voor nieuws die je niet bevestigt, vervalt na 14 dagen. Een adres dat alleen voor een account is bewaard, verwijderen we na twee jaar zonder activiteit. Een bevestigde aanmelding blijft tot je je afmeldt.',
          'A news request you do not confirm lapses after 14 days. An address kept only for an account is deleted after two years without activity. A confirmed subscription stays until you unsubscribe.',
          'Una suscripción que no confirmes caduca a los 14 días. Una dirección guardada solo para una cuenta se borra tras dos años sin actividad. Una suscripción confirmada se mantiene hasta que te des de baja.')}</p>
      </details>
    </>}
    <div role="status">{done && <p>{note}</p>}</div>
  </section>;
}
