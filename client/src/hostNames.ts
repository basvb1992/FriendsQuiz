import { tr } from './language';

export const hostNamePattern = '[A-Za-z0-9_\\-]{3,32}';
export const hostNameHint = tr('Gebruik 3 tot 32 letters (A-Z), cijfers, streepjes of underscores. Geen e-mailadres.',
  'Use 3 to 32 letters (A–Z), numbers, hyphens or underscores. Do not use an email address.',
  'Usa entre 3 y 32 letras (A–Z), números, guiones o guiones bajos. No uses una dirección de correo.');
