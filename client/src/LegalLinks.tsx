import { tr } from './language';
import './legal.css';

/** The links to the legal pages for the home page and the join, login and request screens. Kept apart from the page texts so those load only on the legal pages. */
export function LegalLinks({ current }: { current?: 'privacy' | 'voorwaarden' | 'contact' }) {
  const links = [
    { id: 'privacy', href: '/privacy/', label: tr('Privacyverklaring', 'Privacy statement', 'Declaración de privacidad') },
    { id: 'voorwaarden', href: '/voorwaarden/', label: tr('Spelregels en voorwaarden', 'House rules and terms', 'Normas y condiciones') },
    { id: 'contact', href: '/contact/', label: tr('Contact en verzoeken', 'Contact and requests', 'Contacto y solicitudes') },
  ] as const;
  return <nav className="legal-links" aria-label={tr('Juridische pagina’s', 'Legal pages', 'Páginas legales')}>
    {links.map(link => <a key={link.id} href={link.href} aria-current={current === link.id ? 'page' : undefined}>{link.label}</a>)}
  </nav>;
}
