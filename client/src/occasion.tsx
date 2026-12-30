import { ArtFrame, CutOut } from './BrandArt';
import { MateSprite } from './Mates';
import { ThemeSelector } from './ThemeSelector';
import { Wordmark } from './Mark';
import { copy } from './occasionContent';
import { JoinCodeForm } from './promoForms';
import { useActionBarHidden, usePageHead } from './promoHooks';
import { joinPath, loginPath } from './promoPaths';
import './promotion.css';
import './occasion.css';

const demoPath = '/?demo=1';

export function Occasion() {
  usePageHead(copy.title, copy.description);
  const barHidden = useActionBarHidden();
  const { chrome } = copy;
  const hostHref = `${copy.homePath}#organiseer`;

  return <div className="promo occ" lang={copy.code}>
    <MateSprite />
    <a className="promo-skip" href="#inhoud">{chrome.skip}</a>
    <header className="promo-header">
      <div className="promo-wrap promo-header-inner">
        <a className="promo-logo" href={copy.homePath} aria-label={chrome.logo}><Wordmark /></a>
        <nav aria-label={chrome.mainNav}>
          <a className="promo-nav-detail" href="#vragen-voorbeelden">{chrome.questions}</a>
          <a className="promo-nav-detail" href="#verloop">{chrome.plan}</a>
          <a className="promo-nav-detail" href="#tips">{chrome.tips}</a>
          <a className="promo-nav-detail" href="#faq">{chrome.faq}</a>
          <a className="promo-login" href={loginPath}>{copy.code === 'es' ? 'Iniciar sesión' : 'Sign in'}</a>
          <a className="promo-button promo-primary promo-button-small promo-nav-cta" href="#organiseer">{chrome.host}</a>
        </nav>
      </div>
    </header>
    <div className="promo-utility">
      <div className="promo-wrap promo-utility-inner">
        <nav className="occ-lang" aria-label={copy.code === 'es' ? 'Otros idiomas' : 'Other languages'}>
          <a href={copy.otherPath} hrefLang={chrome.otherLang} lang={chrome.otherLang}>{chrome.other}</a>
        </nav>
        <div className="promo-tools"><ThemeSelector /></div>
      </div>
    </div>

    <main id="inhoud">
      <section className="promo-hero" id="hero" aria-labelledby="hero-title">
        <div className="promo-wrap promo-hero-grid occ-hero-grid">
          <div className="promo-hero-copy">
            <p className="promo-badge">{copy.badge}</p>
            <h1 id="hero-title">{copy.heading}</h1>
            <p className="promo-lead">{copy.lead}</p>
            <p className="promo-sub">{copy.sub}</p>
            <div className="promo-actions" id="hero-acties">
              <a className="promo-button promo-primary promo-button-large" href={demoPath}>{chrome.tryRound}</a>
              <a className="promo-button promo-button-large" href="#organiseer">{chrome.host}</a>
            </div>
            <p className="occ-note">{chrome.demoNote}</p>
            <ul className="promo-trust">{copy.trust.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
          <figure className="occ-phone" aria-label={copy.sample.label}>
            <div className="occ-phone-screen">
              <p className="occ-phone-kind">{copy.sample.kind}</p>
              <p className="occ-phone-question">{copy.sample.question}</p>
              <ul className="occ-phone-options">{copy.sample.options.map((option, index) =>
                <li key={option} data-lead={index === 0}><span>{option}</span></li>)}</ul>
            </div>
            <figcaption>{copy.sample.note}</figcaption>
          </figure>
        </div>
      </section>

      <div className="occ-scene">
        <div className="promo-wrap">
          <ArtFrame id="scene-friends-evening" decorative sizes="(min-width: 64rem) 60rem, calc(100vw - 2.5rem)" />
        </div>
      </div>

      <section className="promo-section" id="vragen-voorbeelden" aria-labelledby="moments-title">
        <div className="promo-wrap">
          <h2 id="moments-title">{copy.momentsTitle}</h2>
          <p className="promo-section-lead">{copy.momentsLead}</p>
          <ol className="occ-moments">
            {copy.moments.map((moment, index) => <li key={moment.id} id={moment.id}>
              <span className="occ-moment-number" aria-hidden="true">{index + 1}</span>
              <h3>{moment.title}</h3>
              <p className="occ-kind">{moment.kind}</p>
              <p className="occ-hint">{moment.hint}</p>
              <ul className="occ-questions">{moment.questions.map(question => <li key={question}>{question}</li>)}</ul>
            </li>)}
          </ol>
        </div>
      </section>

      <section className="promo-section promo-tint" id="verloop" aria-labelledby="plan-title">
        <div className="promo-wrap">
          <h2 id="plan-title">{copy.planTitle}</h2>
          <p className="promo-section-lead">{copy.planLead}</p>
          <ol className="occ-plan">
            {copy.plan.map(step => <li key={step.title}>
              <span className="occ-plan-time">{step.time}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>)}
          </ol>
        </div>
      </section>

      <section className="promo-section" id="tips" aria-labelledby="tips-title">
        <div className="promo-wrap">
          <h2 id="tips-title">{copy.tipsTitle}</h2>
          <dl className="promo-rules">
            {copy.tips.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="promo-section promo-tint" id="faq" aria-labelledby="faq-title">
        <div className="promo-wrap promo-faq-grid">
          <div className="promo-faq-intro">
            <h2 id="faq-title">{copy.faqTitle}</h2>
            <p>{copy.faqLead}</p>
          </div>
          <div className="promo-faq">
            {copy.faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="promo-section promo-final" id="organiseer" aria-labelledby="organiseer-title">
        <div className="promo-wrap promo-final-grid">
          <div className="promo-final-copy">
            <h2 id="organiseer-title">{copy.finalTitle}</h2>
            <p className="promo-lead">{copy.finalLead}</p>
            <div className="occ-final-actions">
              <a className="promo-button" href={demoPath}>{chrome.tryRound}</a>
              <a className="promo-button promo-primary" href={hostHref}>{chrome.host}</a>
            </div>
          </div>
          <JoinCodeForm id="code-slot" label={chrome.joinLabel} />
        </div>
      </section>
    </main>

    <footer className="promo-footer">
      <div className="promo-wrap promo-footer-inner">
        <div className="promo-footer-brand">
          <CutOut id="emblem-ring" decorative sizes="4.5rem" className="promo-emblem" />
          <Wordmark />
          <p>{chrome.footer}</p>
          <p className="promo-small">{chrome.footerNote}</p>
        </div>
        <nav aria-label={copy.code === 'es' ? 'Pie de página' : 'Footer'}>
          <a href={copy.homePath}>{chrome.homeName}</a>
          <a href={copy.otherPath} hrefLang={chrome.otherLang} lang={chrome.otherLang}>{chrome.other}</a>
          <a href={joinPath}>{chrome.join}</a>
          <a href="/privacy/">Privacy</a>
          <a href="/contact/">{copy.code === 'es' ? 'Contacto' : 'Contact'}</a>
        </nav>
      </div>
    </footer>

    <div className="promo-bar" data-hidden={barHidden}>
      <a className="promo-button" href={joinPath}>{chrome.join}</a>
      <a className="promo-button promo-primary" href="#organiseer">{chrome.host}</a>
    </div>
  </div>;
}
