import { expect, test } from './support/built-app';

// Static delivery of the built client through the real server (see tests/support/built-app.ts): the app shell is compressed and the
// hashed assets are cached for good, while the API and the HTML entry are not.
test('hashed assets are compressed and immutable, the API is not compressed and the HTML is never cached for good', async ({ request }) => {
  const home = await (await request.get('/')).text();
  const asset = [...home.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(match => match[1])[0];
  expect(asset).toBeTruthy();

  const script = await request.get(asset, { headers: { 'Accept-Encoding': 'br' } });
  expect(script.status()).toBe(200);
  expect(script.headers()['content-encoding']).toBe('br');
  expect(script.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  expect(script.headers()['x-content-type-options']).toBe('nosniff');

  const gzip = await request.get(asset, { headers: { 'Accept-Encoding': 'gzip' } });
  expect(gzip.headers()['content-encoding']).toBe('gzip');

  const page = await request.get('/', { headers: { 'Accept-Encoding': 'br' } });
  expect(page.headers()['content-encoding']).toBe('br');
  expect(page.headers()['cache-control'] ?? '').not.toContain('immutable');
  expect(page.headers()['content-security-policy']).toContain("default-src 'self'");

  const api = await request.get('/api/site', { headers: { 'Accept-Encoding': 'br, gzip' } });
  expect(api.status()).toBe(200);
  expect(api.headers()['content-encoding']).toBeUndefined();
});
