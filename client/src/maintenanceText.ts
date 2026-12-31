import { locale, tr } from './language';

/** The maintenance message, with the expected end when the administrator gave one. */
export function maintenanceText(until?: string | null) {
  const base = tr('Roundmates is in onderhoud: nieuwe kamers en nieuwe aanvragen zijn even niet mogelijk. Lopende avonden gaan gewoon door.',
    'Roundmates is under maintenance: new rooms and new requests are not possible for a moment. Evenings that are already running carry on.',
    'Roundmates está en mantenimiento: por ahora no se pueden crear salas nuevas ni enviar solicitudes nuevas. Las veladas en curso continúan.');
  const end = until ? new Date(until) : null;
  if (!end || Number.isNaN(end.getTime())) return base;
  const when = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(end);
  return `${base} ${tr('Verwacht klaar:', 'Expected back:', 'Previsto:')} ${when}.`;
}
