import { Mate, MateSprite } from './Mates';
import { Wordmark } from './Mark';
import { tr } from './language';
import { PromoUtility } from './PromoUtility';
import { RitualScreen, SocialStageMock } from './borrelStage';
import {
  faqs, moodCards, moodExample, pageDescription, pageTitle, regularPagePath, ritualGroupTitle, ritualParts, rituals, ritualsAt,
  ritualText, ritualTitle, rules, socialPagePath, socialTemplatesPath, steps,
} from './borrelContent';
import { JoinCodeForm, NewsForm, RequestForm } from './promoForms';
import { useActionBarHidden, usePageHead } from './promoHooks';
import { joinPath, loginPath } from './promoPaths';
import { cast, JoinScreen, LobbyScreen } from './promoStage';
import { socialLevels, socialMoodHint, socialMoodName } from './socialMoods';
import { ArtFrame, CutOut } from './BrandArt';
import './promotion.css';
import './borrel.css';

const noPoints = () => tr('Geen punten', 'No points', 'Sin puntos');
const passing = () => tr('Passen mag altijd', 'Passing is always fine', 'Siempre se puede pasar');
const heroRitual = 'social-toast';
const stepRitual = 'social-dilemma';
const moodFaces = [cast[0], cast[4], cast[8]];

export function Borrel() {
  usePageHead(pageTitle(), pageDescription());
  const barHidden = useActionBarHidden();

  return <div className="promo">
    <MateSprite />
    <a className="promo-skip" href="#inhoud">{tr('Naar de inhoud', 'Skip to content', 'Saltar al contenido')}</a>
    <header className="promo-header">
      <div className="promo-wrap promo-header-inner">
        <a className="promo-logo" href={socialPagePath} aria-label="Roundmates"><Wordmark /></a>
        <nav aria-label={tr('Hoofdnavigatie', 'Main navigation', 'Navegación principal')}>
          <a className="promo-nav-detail" href="#zo-werkt-het">{tr('Zo werkt het', 'How it works', 'Cómo funciona')}</a>
          <a className="promo-nav-detail" href="#sfeer">{tr('Sfeer', 'Mood', 'Ambiente')}</a>
          <a className="promo-nav-detail" href="#rituelen">{tr('Rituelen', 'Rituals', 'Rituales')}</a>
          <a className="promo-nav-detail" href="#vragen">{tr('Vragen', 'Questions', 'Preguntas')}</a>
          <a className="promo-switch" href={regularPagePath}>{tr('Gewone quiz', 'Regular quiz', 'Concurso normal')}</a>
          <a className="promo-login" href={loginPath}>{tr('Inloggen', 'Sign in', 'Iniciar sesión')}</a>
          <a className="promo-button promo-primary promo-button-small promo-nav-cta" href="#organiseer">{tr('Organiseer een avond', 'Host a night', 'Organiza una velada')}</a>
        </nav>
      </div>
    </header>
    <PromoUtility />

    <main id="inhoud">
      <div className="borrel-notice" role="note">
        <strong>18+</strong>
        <span>{tr('Voor volwassenen. Roundmates controleert geen leeftijd: het is een afspraak binnen jullie groep. Met of zonder alcohol, en rijd nooit na alcoholgebruik.',
          'For adults. Roundmates does not check age: it is an agreement within your group. With or without alcohol, and never drive after drinking.',
          'Para adultos. Roundmates no comprueba la edad: es un acuerdo dentro del grupo. Con o sin alcohol, y no conduzcas nunca después de beber alcohol.')}</span>
      </div>

      <section className="promo-hero" id="hero" aria-labelledby="hero-title">
        <div className="promo-wrap promo-hero-grid">
          <div className="promo-hero-copy">
            <p className="promo-badge">{tr('18+ · Met of zonder alcohol', '18+ · With or without alcohol', '18+ · Con o sin alcohol')}</p>
            <h1 id="hero-title">{tr('Een borrel met een quiz erbij.', 'A night out with a quiz built in.', 'Una quedada con concurso incluido.')}</h1>
            <p className="promo-lead">{tr('De borrelquiz op tv en telefoon, voor een avond met vrienden.',
              'The social quiz on TV and phones, for a night with friends.', 'El concurso social en la tele y el móvil, para una noche con amigos.')}</p>
            <p className="promo-sub">{tr('Groepsvragen over jullie eigen avond, plus kleine tafelrituelen tussendoor. Met of zonder alcohol: niemand hoeft te drinken en niemand krijgt een drinkopdracht.',
              'Group questions about your own night, plus small table rituals in between. With or without alcohol: nobody has to drink and nobody gets a drinking task.',
              'Preguntas de grupo sobre vuestra propia velada, más pequeños rituales de mesa entre medias. Con o sin alcohol: nadie tiene que beber y nadie recibe un reto de beber.')}</p>
            <div className="promo-actions" id="hero-acties">
              <a className="promo-button promo-primary promo-button-large" href="#organiseer">{tr('Organiseer een borrelavond', 'Host a social night', 'Organiza una velada social')}</a>
              <JoinCodeForm id="code-hero" label={tr('Heb je al een kamercode?', 'Already have a room code?', '¿Ya tienes un código de sala?')} />
            </div>
            <ul className="promo-trust">
              <li>{tr('Alcohol is optioneel', 'Alcohol is optional', 'El alcohol es opcional')}</li>
              <li>{tr('Geen drinkstraffen of drinkopdrachten', 'No drinking penalties or tasks', 'Sin castigos ni retos de beber')}</li>
              <li>{passing()}</li>
            </ul>
          </div>
          <SocialStageMock
            label={tr('Voorbeeld met demo-gegevens: op de tv staat een borrelritueel, de toast, en op de telefoon staat de titel van het ritueel.',
              'Example with demo data: the TV shows a social ritual, the toast, and the phone shows the title of the ritual.',
              'Ejemplo con datos ficticios: la tele muestra un ritual social, el brindis, y el móvil muestra el título del ritual.')}
            eyebrow={`${tr('Borrelritueel (18+)', 'Social ritual (18+)', 'Ritual social (18+)')} · ${noPoints()}`}
            mood={socialMoodName(1)}
            text={ritualText(heroRitual)}
            hint={tr('Met elk drankje of zonder. Geen drinkstraffen, geen consumptie bijhouden.',
              'Any drink or none. No drinking penalties, no consumption tracking.',
              'Con cualquier bebida o sin ella. Sin castigos por beber ni registro del consumo.')}
            dock={tr('Tussen twee vragen', 'Between two questions', 'Entre dos preguntas')}
            title={ritualTitle(heroRitual)}
            note={passing()}
            caption={tr('Demo-gegevens. De tv toont het ritueel, iedereen volgt mee op de eigen telefoon.',
              'Demo data. The TV shows the ritual, everyone follows along on their own phone.',
              'Datos ficticios. La tele muestra el ritual y cada persona lo sigue en su móvil.')}
          />
        </div>
      </section>

      <div className="borrel-night">
        <div className="promo-wrap">
          <ArtFrame id="borrel-hero-night" decorative sizes="(min-width: 64rem) 60rem, calc(100vw - 2.5rem)"
            caption={tr('Een hoge tafel, de tv aan de muur, ieders telefoon erbij. Met of zonder alcohol.',
              'A high table, the TV on the wall, everyone’s phone out. With or without alcohol.',
              'Una mesa alta, la tele en la pared, el móvil de cada persona. Con o sin alcohol.')} />
        </div>
      </div>

      <section className="promo-section" id="zo-werkt-het" aria-labelledby="stappen">
        <div className="promo-wrap">
          <h2 id="stappen">{tr('Zo ziet een borrelavond eruit.', 'This is what a social night looks like.', 'Así es una velada social.')}</h2>
          <p className="promo-section-lead">{tr('Dezelfde drie handelingen als bij de gewone quiz, met rituelen tussen de vragen. Alle schermen hieronder zijn voorbeelden met fictieve spelers.',
            'The same three moves as the regular quiz, with rituals between the questions. All screens below are examples with fictional players.',
            'Los mismos tres pasos que en el concurso normal, con rituales entre las preguntas. Todas las pantallas de abajo son ejemplos con participantes ficticios.')}</p>
          <ol className="promo-steps">
            {steps.map((step, index) => <li key={step.screen}>
              <div className="promo-step-art">
                {step.screen === 'lobby' ? <LobbyScreen />
                  : step.screen === 'join' ? <JoinScreen />
                    : <RitualScreen mood={socialMoodName(1)} title={ritualTitle(stepRitual)} note={passing()} />}
              </div>
              <span className="promo-step-number" aria-hidden="true">{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>)}
          </ol>
        </div>
      </section>

      <section className="promo-section promo-tint" id="sfeer" aria-labelledby="sfeer-title">
        <div className="promo-wrap">
          <h2 id="sfeer-title">{tr('Kies de sfeer van de avond.', 'Choose the mood of the night.', 'Elige el ambiente de la velada.')}</h2>
          <p className="promo-section-lead">{tr(
            `${socialMoodName(1)}, ${socialMoodName(2)} of ${socialMoodName(3)}: de quizmaster kiest de sfeer in de editor en bepaalt daarmee welke rituelen beschikbaar zijn. Alles blijft mild: niets expliciets en passen mag altijd.`,
            `${socialMoodName(1)}, ${socialMoodName(2)} or ${socialMoodName(3)}: the quizmaster picks the mood in the editor, which decides which rituals are available. Everything stays mild: nothing explicit, and passing is always fine.`,
            `${socialMoodName(1)}, ${socialMoodName(2)} o ${socialMoodName(3)}: el anfitrión elige el ambiente en el editor y con ello decide qué rituales están disponibles. Todo se mantiene suave: nada explícito y siempre se puede pasar.`)}</p>
          <ul className="promo-occasions borrel-moods">
            {moodCards.map((card, index) => <li key={card.level} data-level={card.level}>
              <span className="promo-occasion-face"><Mate id={moodFaces[index].id} fill={moodFaces[index].fill} size="100%" /></span>
              <h3>{socialMoodName(card.level)}</h3>
              <p>{socialMoodHint(card.level)}</p>
              <div className="borrel-example">
                <span>{tr('Voorbeeldvraag', 'Example question', 'Pregunta de ejemplo')}</span>
                <strong>{moodExample(card.level)}</strong>
              </div>
              <div className="borrel-stats">
                <span>{tr(`${card.rituals} rituelen`, `${card.rituals} rituals`, `${card.rituals} rituales`)}</span>
                <span>{tr(`${card.templates} voorbeeldquizzen`, `${card.templates} example quizzes`, `${card.templates} concursos de ejemplo`)}</span>
              </div>
            </li>)}
          </ul>
          <div className="borrel-cta">
            <a className="promo-button promo-primary" href={socialTemplatesPath}>{tr('Naar de borrelsjablonen', 'Go to the social templates', 'Ir a las plantillas sociales')}</a>
            <p className="promo-small">{tr('Je logt in als quizmaster en werkt in dezelfde editor als voor elke andere quiz.',
              'You sign in as a quizmaster and work in the same editor as for any other quiz.',
              'Inicias sesión como anfitrión y trabajas en el mismo editor que para cualquier otro concurso.')}</p>
          </div>
        </div>
      </section>

      <section className="promo-section" id="rituelen" aria-labelledby="rituelen-title">
        <div className="promo-wrap">
          <div className="borrel-rituals-intro">
            <div>
              <h2 id="rituelen-title">{tr(`${rituals.length} rituelen voor tussen de vragen.`, `${rituals.length} rituals for between the questions.`, `${rituals.length} rituales para entre preguntas.`)}</h2>
              <p className="promo-section-lead">{tr('Een ritueel verschijnt op de tv en de telefoons, levert geen punten op en verdwijnt zodra de volgende vraag opent. Elke sfeer bevat ook de rituelen van de vorige.',
                'A ritual appears on the TV and the phones, earns no points and disappears as soon as the next question opens. Every mood also includes the rituals of the previous one.',
                'Un ritual aparece en la tele y en los móviles, no da puntos y desaparece en cuanto se abre la siguiente pregunta. Cada ambiente incluye también los rituales del anterior.')}</p>
            </div>
            <ArtFrame id="borrel-toast" decorative sizes="(min-width: 48rem) 24rem, calc(100vw - 2.5rem)"
              caption={tr('Proost, met of zonder.', 'Cheers, with or without.', 'Salud, con o sin alcohol.')} />
          </div>
          {socialLevels.map(level => <div className="borrel-group" key={level} data-level={level}>
            <h3 className="promo-group-title">{ritualGroupTitle(level)}</h3>
            <ul className="borrel-rituals">
              {ritualsAt(level).map(ritual => {
                const { title, description } = ritualParts(ritual.text);
                return <li key={ritual.id}><h4>{title}</h4><p>{description}</p></li>;
              })}
            </ul>
          </div>)}
        </div>
      </section>

      <section className="promo-section promo-tint" id="afspraken" aria-labelledby="afspraken-title">
        <div className="promo-wrap">
          <h2 id="afspraken-title">{tr('Afspraken voor een goede avond.', 'House rules for a good night.', 'Normas para una buena velada.')}</h2>
          <p className="promo-section-lead">{tr('Roundmates houdt het eenvoudig en mild. Dit mag je van de borrelquiz verwachten.',
            'Roundmates keeps it simple and mild. This is what to expect from the social quiz.',
            'Roundmates lo mantiene sencillo y suave. Esto es lo que puedes esperar del concurso social.')}</p>
          <dl className="promo-rules">
            {rules.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="promo-section" id="vragen" aria-labelledby="vragen-title">
        <div className="promo-wrap promo-faq-grid">
          <div className="promo-faq-intro">
            <h2 id="vragen-title">{tr('Vragen over de borrelquiz.', 'Questions about the social quiz.', 'Preguntas sobre el concurso social.')}</h2>
            <p>{tr('Eerlijke antwoorden, ook over wat Roundmates niet doet.', 'Honest answers, also about what Roundmates does not do.', 'Respuestas claras, también sobre lo que Roundmates no hace.')}</p>
            <p className="borrel-more"><a href="/#vragen">{tr('Algemene vragen en privacy', 'General questions and privacy', 'Preguntas generales y privacidad')}</a></p>
          </div>
          <div className="promo-faq">
            {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="promo-section promo-final" id="organiseer" aria-labelledby="organiseer-title">
        <div className="promo-wrap promo-final-grid">
          <div className="promo-final-copy">
            <h2 id="organiseer-title">{tr('Organiseer een borrelavond.', 'Host a social night.', 'Organiza una velada social.')}</h2>
            <p className="promo-lead">{tr('Vraag een avond aan, of vul de kamercode in als jullie al spelen.', 'Request a night, or enter the room code if your game is already on.', 'Solicita organizar una velada o introduce el código de sala si ya estáis jugando.')}</p>
            <JoinCodeForm id="code-slot" label={tr('Heb je al een kamercode?', 'Already have a room code?', '¿Ya tienes un código de sala?')} />
            <ul className="promo-trust">
              <li>{tr('Elke quizmaster is handmatig goedgekeurd', 'Every quizmaster is approved by hand', 'Cada anfitrión recibe aprobación manual')}</li>
              <li>{tr('Geen app of account nodig', 'No app or account needed', 'No hace falta app ni cuenta')}</li>
              <li>{tr('2–50 spelers', '2–50 players', '2–50 participantes')}</li>
            </ul>
          </div>
          <RequestForm />
        </div>
      </section>
    </main>

    <footer className="promo-footer">
      <section className="promo-wrap promo-news" id="nieuws" aria-labelledby="news-title">
        <div className="promo-news-copy">
          <ArtFrame id="scene-newsletter" decorative sizes="6.5rem" className="promo-news-art" />
          <h2 id="news-title">{tr('Blijf op de hoogte', 'Stay in the loop', 'Mantente al día')}</h2>
          <p className="promo-sub">{tr('Af en toe nieuws, tips en nieuwe spellen van Roundmates, rechtstreeks in je mailbox.',
            'Occasional news, tips and new games from Roundmates, straight to your inbox.',
            'De vez en cuando, novedades, consejos y juegos nuevos de Roundmates, directamente en tu correo.')}</p>
        </div>
        <NewsForm />
      </section>
      <div className="promo-wrap promo-footer-inner">
        <div className="promo-footer-brand">
          <CutOut id="emblem-ring" decorative sizes="4.5rem" className="promo-emblem" />
          <Wordmark />
          <p>{tr('Een goede reden om weer af te spreken.', 'A good reason to get together again.', 'Un buen motivo para volver a reuniros.')}</p>
          <p className="promo-small">{tr('De demo’s en schermen op deze pagina bevatten fictieve spelers.', 'The demos and screens on this page use fictional players.', 'Las demos y las pantallas de esta página usan participantes ficticios.')}</p>
        </div>
        <nav aria-label={tr('Voettekst', 'Footer', 'Pie de página')}>
          <a href="/#deelnemers">{tr('Deelnemersgids', 'Player guide', 'Guía para participantes')}</a>
          <a href="/#quizmastergids">{tr('Quizmastergids', 'Host guide', 'Guía para anfitriones')}</a>
          <a href="/#vragen">{tr('Vragen & privacy', 'FAQ & privacy', 'Preguntas frecuentes y privacidad')}</a>
          <a href="#nieuws">{tr('Nieuws ontvangen', 'Get news', 'Recibir novedades')}</a>
          <a href={regularPagePath}>{tr('Gewone quiz', 'Regular quiz', 'Concurso normal')}</a>
          <a href="/?host=admin&tab=quizmasters">{tr('Quizmaster uitnodigen', 'Invite a quizmaster', 'Invitar a un anfitrión')}</a>
          <a href={`${loginPath}&request=1`}>{tr('Quizmaster worden', 'Become a quizmaster', 'Ser anfitrión')}</a>
          <a href={joinPath}>{tr('Meedoen', 'Join', 'Entrar')}</a>
        </nav>
      </div>
    </footer>

    <div className="promo-bar" data-hidden={barHidden}>
      <a className="promo-button" href={joinPath}>{tr('Ik doe mee', 'Join', 'Entrar')}</a>
      <a className="promo-button promo-primary" href="#organiseer">{tr('Organiseer een avond', 'Host a night', 'Organiza una velada')}</a>
    </div>
  </div>;
}
