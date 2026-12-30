import { useEffect } from 'react';
import { Wordmark } from './Mark';
import { LanguageSelector } from './LanguageSelector';
import { language } from './language';
import { LegalLinks } from './LegalLinks';
import { legalChrome, legalText, type LegalPageId } from './legalContent';

const ids: LegalPageId[] = ['privacy', 'voorwaarden', 'contact'];

/** The page that belongs to the path, or null when the path is none of the legal pages. */
export function legalPageFor(pathname: string): LegalPageId | null {
  const segment = pathname.replace(/\/+$/, '').split('/').pop()?.toLowerCase();
  return ids.find(id => id === segment) ?? null;
}

export function LegalPage({ page }: { page: LegalPageId }) {
  const chrome = legalChrome[language];
  const text = legalText[language][page];

  useEffect(() => {
    document.title = `${text.title} · Roundmates`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', text.description);
  }, [text]);

  return <div className="legal-shell">
    <header className="legal-header">
      <a className="legal-logo" href="/" aria-label={chrome.home}><Wordmark /></a>
      <LanguageSelector />
    </header>
    <main className="legal-main" id="main">
      <LegalLinks current={page} />
      <article aria-labelledby="legal-title">
        <h1 id="legal-title">{text.title}</h1>
        <p className="legal-updated">{chrome.updated}</p>
        <aside className="legal-draft" aria-label={chrome.draftTitle}>
          <strong>{chrome.draftTitle}.</strong> {chrome.draft}
        </aside>
        <p className="legal-intro">{text.intro}</p>
        {text.sections.map(section => <section key={section.heading} className="legal-section">
          <h2>{section.heading}</h2>
          {section.paragraphs?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          {section.items && <ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul>}
        </section>)}
      </article>
    </main>
    <footer className="legal-footer">
      <a href="/">{chrome.home}</a>
    </footer>
  </div>;
}
