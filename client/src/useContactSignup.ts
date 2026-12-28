import { useState } from 'react';
import { contactApi, errorMessage, type ContactAnswer, type ContactSource } from './api';
import { language, tr } from './language';

export type ContactEntry = { email: string; accountInterest: boolean; marketing: boolean; leaveEmpty?: string };

/** Both forms (the finale card and the website footer) send the same request and show the same outcome. */
export function useContactSignup(source: ContactSource) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{ answer: ContactAnswer; chosen: ContactChoice } | null>(null);

  async function submit(entry: ContactEntry) {
    setBusy(true);
    setError('');
    try {
      const answer = await contactApi.save({ ...entry, email: entry.email.trim(), language, source });
      setSaved({ answer, chosen: { accountInterest: entry.accountInterest, marketing: entry.marketing } });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, done: saved !== null, note: saved ? mailNote(saved.answer, saved.chosen) : '', submit, fail: setError };
}

export type ContactChoice = Pick<ContactEntry, 'accountInterest' | 'marketing'>;

/**
 * What the visitor is told after saving. It depends only on what they ticked and on whether this server can send mail, never on whether
 * the address was already known, so the answer cannot be used to find out who is on the list.
 */
export function mailNote(answer: ContactAnswer, chosen: ContactChoice) {
  const sent = answer.confirmation === 'email';
  const parts: string[] = [];
  if (chosen.marketing) {
    parts.push(sent
      ? tr('Er is een bevestigingsmail onderweg, dat kan even duren. Open de link erin om je aanmelding te bevestigen; kijk ook in je spam. Zonder bevestiging ontvang je geen nieuws.',
        'A confirmation email is on its way and can take a few minutes. Open the link in it to confirm; check your spam folder too. Until you confirm, you receive no news.',
        'Hay un correo de confirmación en camino y puede tardar unos minutos. Abre el enlace para confirmar; mira también en el spam. Hasta que confirmes, no recibirás novedades.')
      : tr('Bevestigen per e-mail is nu niet beschikbaar. Je ontvangt pas nieuws nadat je bevestigd hebt, dus voorlopig ontvang je niets.',
        'Confirming by email is not available right now. You only receive news after you confirm, so for now you receive nothing.',
        'Ahora mismo no se puede confirmar por correo. Solo recibirás novedades después de confirmar, así que por ahora no recibirás nada.'));
  }
  if (chosen.accountInterest) {
    parts.push(chosen.marketing
      ? tr('Je e-mailadres is ook bewaard voor een Roundmates-account.',
        'Your email address is also saved for a Roundmates account.',
        'Tu correo también se ha guardado para una cuenta de Roundmates.')
      : tr('Je e-mailadres is bewaard voor een Roundmates-account.',
        'Your email address is saved for a Roundmates account.',
        'Tu correo se ha guardado para una cuenta de Roundmates.'));
    if (!chosen.marketing) {
      parts.push(sent
        ? tr('Je krijgt een korte e-mail met een link waarmee je je adres altijd weer kunt laten verwijderen; kijk ook in je spam. Heb je zo\'n mail net al gekregen, dan sturen we er niet nog een.',
          'You will get a short email with a link to have your address deleted again at any time; check your spam folder too. If you just received such an email, we will not send another.',
          'Recibirás un correo breve con un enlace para borrar tu dirección cuando quieras; mira también en el spam. Si acabas de recibir uno, no enviaremos otro.')
        : tr('E-mail versturen is nu niet beschikbaar, dus je krijgt voorlopig geen bevestiging met een verwijderlink.',
          'Sending email is not available right now, so for now you get no confirmation with a delete link.',
          'Ahora mismo no se pueden enviar correos, así que por ahora no recibirás una confirmación con un enlace para borrar.'));
    }
  }
  return parts.join(' ');
}
