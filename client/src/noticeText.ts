import { tr } from './language';

/** The words for an announcement's audience, severity and status in the admin console and its trail. */
export const audienceLabels: Record<string, string> = {
  quizmasters: tr('Quizmasters', 'Quizmasters', 'Anfitriones'),
  players: tr('Spelers', 'Players', 'Jugadores'),
  everyone: tr('Iedereen', 'Everyone', 'Todos'),
};

export const severityLabels: Record<string, string> = {
  info: tr('Informatie', 'Information', 'Información'),
  warning: tr('Waarschuwing', 'Warning', 'Aviso'),
};

export const statusLabels: Record<string, string> = {
  off: tr('Uit', 'Off', 'Desactivado'),
  scheduled: tr('Gepland', 'Scheduled', 'Programado'),
  live: tr('Zichtbaar', 'Live', 'Visible'),
  ended: tr('Afgelopen', 'Ended', 'Finalizado'),
};

export const noticeSectionLabel = (section: string) => section === 'maintenance'
  ? tr('Onderhoudsmodus', 'Maintenance mode', 'Modo de mantenimiento') : tr('Aankondiging', 'Announcement', 'Anuncio');

const tokens: Record<string, () => string> = {
  aan: () => tr('aan', 'on', 'activado'),
  uit: () => tr('uit', 'off', 'desactivado'),
  'open-ended': () => tr('zonder einddatum', 'no end time', 'sin hora de fin'),
};

/** A line of the trail as the server writes it (language-neutral words) in the language of the console. */
export const noticeTrailText = (value: string) => value.split(' · ').map(part => {
  const until = /^until (.+)$/.exec(part);
  return tokens[part]?.() ?? audienceLabels[part] ?? severityLabels[part] ?? (until ? tr(`tot ${until[1]}`, `until ${until[1]}`, `hasta ${until[1]}`) : part);
}).join(' · ');
