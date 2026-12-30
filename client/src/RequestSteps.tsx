import { tr } from './language';

export type RequestStage = 'before' | 'sent' | 'sent-dev';

// The four steps of the beta request, shown before the form and again, with progress, after sending.
export function RequestSteps({ stage }: { stage: RequestStage }) {
  const sent = stage !== 'before';
  const mail = stage === 'sent';
  const steps = [
    { id: 'confirm', current: mail,
      title: tr('Bevestig je e-mailadres', 'Confirm your email address', 'Confirma tu correo'),
      text: tr('Je ontvangt een e-mail met een bevestigingslink. Kijk ook in je spammap.',
        'You receive an email with a confirmation link. Check your spam folder too.', 'Recibirás un correo con un enlace de confirmación. Mira también en el correo no deseado.') },
    { id: 'review', current: false,
      title: tr('We beoordelen je aanvraag', 'We review your request', 'Revisamos tu solicitud'),
      text: tr('Een beheerder bekijkt je aanvraag handmatig, pas nadat je e-mailadres is bevestigd.',
        'An administrator reviews your request by hand, once your email address is confirmed.', 'Un administrador revisa tu solicitud manualmente, una vez confirmado tu correo.') },
    { id: 'password', current: false,
      title: tr('Kies je wachtwoord via een link in de mail', 'Choose your password with a link in the email', 'Elige tu contraseña con un enlace del correo'),
      text: tr('Na goedkeuring sturen we een e-mail met een persoonlijke link. Daarmee kies je zelf je wachtwoord. De link werkt één keer en is zeven dagen geldig.',
        'After approval we send an email with a personal link. You use it to choose your own password. The link works once and is valid for seven days.',
        'Tras la aprobación te enviamos un correo con un enlace personal. Con él eliges tu propia contraseña. El enlace funciona una vez y es válido durante siete días.') },
    { id: 'access', current: false,
      title: tr('Je krijgt toegang', 'You get access', 'Obtienes acceso'),
      text: tr('Daarna meld je je aan met je gebruikersnaam en het wachtwoord dat je zelf hebt gekozen.',
        'Then sign in with your username and the password you chose yourself.', 'Después inicia sesión con tu nombre de usuario y la contraseña que elegiste.') },
  ];
  return <section className="rq-steps" id="rq-steps" aria-labelledby="rq-steps-title" data-stage={stage}>
    <h3 id="rq-steps-title">{sent
      ? tr('Je aanvraag is verstuurd: dit gebeurt er nu', 'Your request is sent: what happens now', 'Tu solicitud está enviada: esto es lo que pasa ahora')
      : tr('Zo gaat het na je aanvraag', 'What happens after you request access', 'Qué pasa después de tu solicitud')}</h3>
    {sent && <p className="rq-steps-state">{mail
      ? tr('Wat jij nu moet doen: open de e-mail die we je sturen en bevestig je e-mailadres. Daarna beoordelen we je aanvraag.',
        'What you do now: open the email we send you and confirm your email address. We then review your request.',
        'Lo que debes hacer ahora: abre el correo que te enviamos y confirma tu correo. Después revisamos tu solicitud.')
      : tr('Je aanvraag is opgeslagen, maar in deze ontwikkelomgeving wordt geen e-mail verstuurd.',
        'Your request was saved, but this development environment does not send email.',
        'Tu solicitud se ha guardado, pero este entorno de desarrollo no envía correos.')}</p>}
    <ol className="rq-steps-list">
      {steps.map((step, index) => <li key={step.id} data-step={step.id} aria-current={step.current ? 'step' : undefined}>
        <strong>{index + 1}. {step.title}</strong>
        {mail && <span className="rq-steps-badge">{index === 0
          ? tr('Nu jij', 'Your turn', 'Tu turno')
          : tr('Daarna', 'Next', 'Después')}</span>}
        <span className="rq-steps-text">{step.text}</span>
      </li>)}
    </ol>
  </section>;
}
