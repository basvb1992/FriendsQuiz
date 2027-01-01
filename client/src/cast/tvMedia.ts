// A Chromecast has no pointer or keyboard, so media on the receiver may not wait for a click.
export const onCastReceiver = () => location.pathname.startsWith('/cast-receiver');

// A browser on a TV often has only a remote: OK or play/pause drives the media on screen.
export function pressTvMedia() {
  const player = document.querySelector<HTMLMediaElement>('.tv-main .question-media:not(.music-fragment) :is(audio, video)');
  if (player) {
    if (player.paused) void player.play().catch(() => undefined);
    else player.pause();
    return true;
  }
  const button = document.querySelector<HTMLButtonElement>('.tv-main .music-fragment[data-playing] button[data-stop]')
    ?? document.querySelector<HTMLButtonElement>('.tv-main .question-media button:not(:disabled)');
  button?.click();
  return Boolean(button);
}
