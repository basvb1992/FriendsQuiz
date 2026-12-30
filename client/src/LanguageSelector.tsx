import { language, switchLanguage, tr, type Language } from './language';
import './language-selector.css';

const languages: { code: Language; name: string }[] = [
  { code: 'nl', name: 'Nederlands' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
];

function Flag({ code }: { code: Language }) {
  return <svg className="language-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
    {code === 'nl' ? <>
      <path fill="#ae1c28" d="M0 0h30v7H0z" /><path fill="#fff" d="M0 7h30v6H0z" /><path fill="#21468b" d="M0 13h30v7H0z" />
    </> : code === 'es' ? <>
      <path fill="#aa151b" d="M0 0h30v20H0z" /><path fill="#f1bf00" d="M0 5h30v10H0z" />
      <path fill="#aa151b" d="M8 7h3v6H8z" />
    </> : <>
      <path fill="#012169" d="M0 0h30v20H0z" />
      <path stroke="#fff" strokeWidth="4" d="M0 0l30 20M30 0L0 20" />
      <path stroke="#c8102e" strokeWidth="1.5" d="M0 0l30 20M30 0L0 20" />
      <path stroke="#fff" strokeWidth="6" d="M15 0v20M0 10h30" />
      <path stroke="#c8102e" strokeWidth="3" d="M15 0v20M0 10h30" />
    </>}
  </svg>;
}

export function LanguageSelector() {
  return <div className="language-selector" role="group" aria-label={tr('Taal kiezen', 'Choose language', 'Elegir idioma')}>
    <span className="language-label">{tr('Taal', 'Language', 'Idioma')}</span>
    <div className="language-options">{languages.map(({ code, name }) =>
      <button key={code} type="button" className="language-option" aria-label={name} title={name}
        lang={code} aria-pressed={language === code} onClick={() => { if (language !== code) switchLanguage(code); }}>
        <Flag code={code} /><span className="language-code" data-code={code.toUpperCase()} aria-hidden="true" />
      </button>)}</div>
  </div>;
}
