/** The browser bar follows what the visitor sees: the body background, whichever rule (stored choice, OS scheme, quiz theme, TV stage, custom appearance) painted it. */
export function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  const background = getComputedStyle(document.body).backgroundColor;
  const channels = background.startsWith('rgb(') ? background.match(/\d+(?:\.\d+)?/g)?.map(Number) : undefined;
  if (!meta || channels?.length !== 3) return;
  meta.setAttribute('content', `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('').toUpperCase()}`);
}
