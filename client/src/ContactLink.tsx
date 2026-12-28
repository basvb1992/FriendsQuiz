import { type ReactNode, useState } from 'react';
import { ApiError, contactApi, errorMessage, type ContactOutcome } from './api';
import { tr } from './language';
import './contact.css';

export type ContactLinkAction = 'confirm' | 'unsubscribe' | 'delete';
type Result = ContactOutcome | 'unsubscribed' | 'deleted' | 'invalid';

/**
 * The page behind the links in the mails. Opening the link changes nothing: mail scanners and link previews open links too,
 * so only a click on a button here confirms, unsubscribes or deletes.
 */
export function ContactLink({ action, token }: { action: ContactLinkAction; token: string }) {
  const [busy, setBusy] = useState<ContactLinkAction | ''>('');
  const [result, setResult] = useState<Result | ''>(token ? '' : 'invalid');
  const [error, setError] = useState('');

  async function run(kind: ContactLinkAction) {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'confirm') setResult((await contactApi.confirm(token)).outcome);
      else if (kind === 'unsubscribe') {
        await contactApi.unsubscribe(token);
        setResult('unsubscribed');
      } else {
        await contactApi.erase(token);
        setResult('deleted');
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) setResult('invalid');
      else setError(errorMessage(failure));
    } finally {
      setBusy('');
    }
  }

  const remove = <button type="button" className="button" disabled={busy !== ''} onClick={() => void run('delete')}>
    {tr('Verwijder mijn gegevens', 'Delete my data', 'Borrar mis datos')}</button>;
  const signUp = <a className="text-link" href="/#nieuws">{tr('Opnieuw aanmelden voor nieuws', 'Sign up for news again', 'Volver a suscribirme a las novedades')}</a>;

  let eyebrow = tr('Je gegevens', 'Your data', 'Tus datos');
  let title = '';
  let text = '';
  let actions: ReactNode = null;
  let after: ReactNode = null;

  if (result === 'invalid') {
    title = tr('Deze link werkt niet', 'This link does not work', 'Este enlace no funciona');
    text = tr('De link is ongeldig of verlopen. Heb je je gegevens al laten verwijderen, dan is er niets meer te doen.',
      'The link is invalid or has expired. If you already had your data deleted, there is nothing left to do.',
      'El enlace no es válido o ha caducado. Si ya borraste tus datos, no queda nada por hacer.');
  } else if (result === 'deleted') {
    title = tr('Je gegevens zijn verwijderd', 'Your data has been deleted', 'Tus datos se han borrado');
    text = tr('We bewaren je e-mailadres niet meer en sturen je niets meer.',
      'We no longer keep your email address and will not send you anything.',
      'Ya no guardamos tu correo y no te enviaremos nada más.');
  } else if (action === 'confirm') {
    eyebrow = tr('Nieuws van Roundmates', 'News from Roundmates', 'Novedades de Roundmates');
    if (result === '') {
      title = tr('Bevestig je aanmelding', 'Confirm your subscription', 'Confirma tu suscripción');
      text = tr('Klik op de knop om af en toe nieuws, tips en aanbiedingen van Roundmates per e-mail te ontvangen. Je kunt je altijd weer afmelden.',
        'Press the button to receive occasional news, tips and offers from Roundmates by email. You can unsubscribe at any time.',
        'Pulsa el botón para recibir de vez en cuando novedades, consejos y ofertas de Roundmates por correo. Puedes darte de baja cuando quieras.');
      actions = <button type="button" className="button primary" disabled={busy !== ''} onClick={() => void run('confirm')}>
        {tr('Ja, ik wil nieuws ontvangen', 'Yes, send me news', 'Sí, quiero recibir novedades')}</button>;
    } else if (result === 'confirmed') {
      title = tr('Aanmelding bevestigd', 'Subscription confirmed', 'Suscripción confirmada');
      text = tr('Bedankt! Je ontvangt voortaan af en toe nieuws van Roundmates. Afmelden kan altijd, via de link in onze e-mails.',
        'Thank you! You will now receive occasional news from Roundmates. You can unsubscribe at any time with the link in our emails.',
        '¡Gracias! A partir de ahora recibirás de vez en cuando novedades de Roundmates. Puedes darte de baja cuando quieras con el enlace de nuestros correos.');
    } else if (result === 'already') {
      title = tr('Al bevestigd', 'Already confirmed', 'Ya confirmado');
      text = tr('Je aanmelding was al bevestigd. Je hoeft niets meer te doen.', 'Your subscription was already confirmed. There is nothing more to do.', 'Tu suscripción ya estaba confirmada. No tienes que hacer nada más.');
    } else {
      title = result === 'expired'
        ? tr('Deze link is verlopen', 'This link has expired', 'Este enlace ha caducado')
        : tr('Deze aanmelding is niet meer actief', 'This subscription is no longer active', 'Esta suscripción ya no está activa');
      text = result === 'expired'
        ? tr('Een bevestigingslink werkt zeven dagen. Meld je opnieuw aan, dan sturen we een nieuwe.', 'A confirmation link works for seven days. Sign up again and we will send a new one.', 'Un enlace de confirmación funciona siete días. Vuelve a suscribirte y te enviaremos otro.')
        : tr('Bijvoorbeeld omdat je je hebt afgemeld, of omdat de aanmelding vervallen is. Wil je toch nieuws ontvangen? Meld je dan opnieuw aan.',
          'For example because you unsubscribed, or because the request lapsed. Want news after all? Sign up again.',
          'Por ejemplo porque te diste de baja o porque la solicitud caducó. ¿Quieres recibir novedades? Vuelve a suscribirte.');
      after = signUp;
    }
  } else if (action === 'unsubscribe') {
    eyebrow = tr('Nieuws van Roundmates', 'News from Roundmates', 'Novedades de Roundmates');
    if (result === 'unsubscribed') {
      title = tr('Je bent afgemeld', 'You are unsubscribed', 'Te has dado de baja');
      text = tr('Je ontvangt geen nieuws meer van Roundmates. Is je adres ook bewaard voor een Roundmates-account, dan blijft het bewaard tot je het laat verwijderen.',
        'You will no longer receive news from Roundmates. If your address is also kept for a Roundmates account, it stays until you have it deleted.',
        'Ya no recibirás novedades de Roundmates. Si tu dirección también está guardada para una cuenta de Roundmates, se mantiene hasta que la borres.');
      actions = remove;
    } else {
      title = tr('Afmelden', 'Unsubscribe', 'Darse de baja');
      text = tr('Wil je geen nieuws meer van Roundmates ontvangen? Je kunt je alleen afmelden, of ook al je gegevens laten verwijderen.',
        'Do you no longer want news from Roundmates? You can just unsubscribe, or also have all your data deleted.',
        '¿Ya no quieres recibir novedades de Roundmates? Puedes darte de baja o, además, borrar todos tus datos.');
      actions = <>
        <button type="button" className="button primary" disabled={busy !== ''} onClick={() => void run('unsubscribe')}>{tr('Alleen afmelden', 'Only unsubscribe', 'Solo darme de baja')}</button>
        {remove}
      </>;
    }
  } else {
    title = tr('Verwijder je e-mailadres', 'Delete your email address', 'Borra tu correo');
    text = tr('Hiermee verwijderen we je e-mailadres en alles wat we daarbij hebben bewaard, ook een eventuele aanmelding voor nieuws.',
      'This deletes your email address and everything we stored with it, including any news subscription.',
      'Con esto borramos tu correo y todo lo que guardamos con él, incluida cualquier suscripción a novedades.');
    actions = remove;
  }

  return <section className="panel contact-page" aria-labelledby="contact-title">
    <p className="eyebrow">{eyebrow}</p>
    <h1 id="contact-title">{title}</h1>
    <p className="lead" role="status">{text}</p>
    {error && <p className="error" role="alert">{error}</p>}
    {actions && <div className="actions">{actions}</div>}
    {after}
    <a className="text-link" href="/">{tr('Naar Roundmates', 'Go to Roundmates', 'Ir a Roundmates')}</a>
  </section>;
}
