import { language, switchLanguage, tr } from './language';

export function LanguageSelector({ className = 'locale-toggle' }: { className?: string }) {
  return <select className={className} aria-label={tr('Taal', 'Language', 'Idioma')} value={language}
    onChange={event => {
      const next = event.target.value;
      if (next === 'nl' || next === 'en' || next === 'es') switchLanguage(next);
    }}>
    <option value="nl" lang="nl">Nederlands</option>
    <option value="en" lang="en">English</option>
    <option value="es" lang="es">Español</option>
  </select>;
}
