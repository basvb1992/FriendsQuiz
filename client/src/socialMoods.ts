import type { SocialLevel } from './api';
import { tr } from './language';

export const socialLevels: SocialLevel[] = [1, 2, 3];

export function socialMoodName(level: number | undefined) {
  if (level === 2) return tr('Speels', 'Playful', 'Juguetón');
  if (level === 3) return tr('Gewaagd', 'Bold', 'Atrevido');
  return tr('Gezellig', 'Cosy', 'Acogedor');
}

export function socialMoodHint(level: number | undefined) {
  if (level === 2) return tr('Speelser: complimenten, twee waarheden en een leugen en een verboden woord erbij. Nog steeds geen drinkopdrachten.',
    'Playful: adds compliments, two truths and a lie, and a banned word. Still no drinking tasks.',
    'Más juguetón: añade cumplidos, dos verdades y una mentira, y una palabra prohibida. Sigue sin haber retos de beber.');
  if (level === 3) return tr('Gewaagd: gewaagde meningen, rode en groene vlaggen en een restaurantrecensie erbij. Mild: niets expliciets, passen mag altijd.',
    'Bold: adds bold opinions, red and green flags and a restaurant review. Still mild: nothing explicit, passing is always fine.',
    'Atrevido: añade opiniones audaces, banderas rojas y verdes y una reseña de restaurante. Sigue siendo suave: nada explícito y siempre se puede pasar.');
  return tr('Warm en laagdrempelig: toasts, kleine dilemma’s, een waterronde en veilig thuis. Past bij elke groep.',
    'Warm and easy-going: toasts, small dilemmas, a water round and getting home safely. Suits any group.',
    'Cálido y accesible: brindis, pequeños dilemas, una ronda de agua y volver a casa seguros. Encaja con cualquier grupo.');
}
