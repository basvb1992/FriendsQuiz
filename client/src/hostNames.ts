import { tr } from './language';

export const hostNamePattern = '[A-Za-z0-9_\\-]{3,32}';
export const hostNameHint = tr('Gebruikersnaam: 3 tot 32 letters (A-Z), cijfers, streepjes of underscores. Spaties zijn niet toegestaan. Geen e-mailadres.',
  'Username: 3 to 32 letters (A–Z), numbers, hyphens or underscores. Spaces are not allowed. Do not use an email address.',
  'Nombre de usuario: entre 3 y 32 letras (A–Z), números, guiones o guiones bajos. No se permiten espacios. No uses una dirección de correo.');
export const hostDisplayNameHint = tr('Weergavenaam: 1 tot 60 tekens. Spaties en accenten zijn toegestaan. Je meldt je aan met je gebruikersnaam, niet met deze naam.',
  'Display name: 1 to 60 characters. Spaces and accents are allowed. Sign in with your username, not this name.',
  'Nombre para mostrar: entre 1 y 60 caracteres. Se permiten espacios y acentos. Inicia sesión con tu nombre de usuario, no con este nombre.');
