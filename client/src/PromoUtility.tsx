import { LanguageSelector } from './LanguageSelector';
import { ThemeSelector } from './ThemeSelector';
import { tr } from './language';

// The quiet row under the pinned bar: the two guides, appearance and language. It scrolls away with the page,
// so the pinned bar stays one row high.
export function PromoUtility() {
  return <div className="promo-utility">
    <div className="promo-wrap promo-utility-inner">
      <nav className="promo-guides" aria-label={tr('Gidsen', 'Guides', 'Guías')}>
        <a href="/#deelnemers">{tr('Deelnemersgids', 'Player guide', 'Guía para participantes')}</a>
        <a href="/#quizmastergids">{tr('Quizmastergids', 'Host guide', 'Guía para anfitriones')}</a>
      </nav>
      <div className="promo-tools">
        <ThemeSelector />
        <LanguageSelector />
      </div>
    </div>
  </div>;
}
