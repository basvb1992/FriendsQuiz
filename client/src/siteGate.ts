import { maintenanceText } from './maintenanceText';
import { tr } from './language';

/** The friendly text for a refusal by the site gate (an emergency switch or a changed setting), by the stable code the server sends. */
export function gateMessage(code?: string, until?: string | null): string | undefined {
  switch (code) {
    case 'maintenance': return maintenanceText(until);
    case 'paused-rooms': return tr('Nieuwe kamers worden tijdelijk niet aangemaakt. Lopende avonden gaan gewoon door; probeer het later opnieuw.',
      'New rooms are paused for a moment. Evenings that are already running carry on; please try again later.',
      'La creación de salas nuevas está en pausa un momento. Las veladas en curso continúan; inténtalo de nuevo más tarde.');
    case 'paused-joining': return tr('Meedoen aan een nieuwe kamer is tijdelijk gepauzeerd. Wie al meedoet, speelt gewoon door; probeer het zo opnieuw.',
      'Joining a room is paused for a moment. Players who are already in keep playing; please try again shortly.',
      'Unirse a una sala está en pausa un momento. Quienes ya participan siguen jugando; inténtalo de nuevo en breve.');
    case 'paused-minigames': return tr('Minigames staan tijdelijk uit. De quiz gaat verder zonder; probeer het later opnieuw.',
      'Mini-games are switched off for now. The quiz carries on without them; try again later.',
      'Los minijuegos están desactivados por ahora. El concurso sigue sin ellos; inténtalo más tarde.');
    case 'paused-contact': return tr('Het contactformulier is tijdelijk niet beschikbaar. Probeer het later opnieuw.',
      'The contact form is temporarily unavailable. Please try again later.',
      'El formulario de contacto no está disponible por ahora. Inténtalo de nuevo más tarde.');
    case 'feature-off': return tr('Feedback geven staat op dit moment uit.', 'Giving feedback is switched off right now.',
      'Dar opinión está desactivado en este momento.');
    case 'style-off': return tr('Deze weergave is tijdelijk niet beschikbaar. Kies een andere.', 'This display is temporarily unavailable. Choose another one.',
      'Esta presentación no está disponible temporalmente. Elige otra.');
    case 'minigame-off': return tr('Deze minigame is tijdelijk niet beschikbaar. Kies een andere.', 'This mini-game is temporarily unavailable. Choose another one.',
      'Este minijuego no está disponible temporalmente. Elige otro.');
    default: return undefined;
  }
}
