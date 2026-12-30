// Query parameters that open an app screen or room instead of the public home page. The same list is in server/SearchIndexing.cs
// (FunctionalParameters); tests/public-languages.spec.ts compares the two. Campaign parameters (utm_*, fbclid, ref, ...) are not in it.
export const appParameters = new Set([
  'room', 'host', 'screen', 'scoreboard', 'tv', 'account', 'contact', 'token', 'minigame', 'join', 'demo', 'preview',
  'stage', 'test', 'tab', 'topic', 'quiz', 'invite', 'activate', 'request', 'game', 'level', 'view',
]);

export const opensApp = (search: string) => [...new URLSearchParams(search).keys()].some(key => appParameters.has(key.toLowerCase()));
