import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, launchBuiltApp, test } from './support/built-app';

// The headers the server sends, read from the production-like setup of tests/support/built-app.ts: the built client served by the
// real server. Vite's dev server, which the other specs use, sends none of them. server/SecurityHeaders.cs is the source of truth
// and docs/security-headers.md explains each directive.
const directives = (policy: string | undefined) => new Map((policy ?? '').split(';').map(part => part.trim()).filter(Boolean)
  .map(part => { const [name, ...sources] = part.split(/\s+/); return [name, sources] as const; }));

type Headers = Record<string, string>;

function expectHardened(headers: Headers) {
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  expect(headers['server']).toBeUndefined();
  const permissions = headers['permissions-policy'];
  expect(permissions).toContain('camera=(self)');
  for (const feature of ['microphone', 'geolocation', 'payment', 'usb', 'display-capture']) expect(permissions).toContain(`${feature}=()`);
  // Left out on purpose: listing them would stop the YouTube frames from being given these features.
  for (const feature of ['fullscreen', 'autoplay', 'encrypted-media']) expect(permissions).not.toContain(feature);
}

test('the public pages are served with an enforced policy that allows no inline script and no third party', async ({ request }) => {
  for (const url of ['/', '/en/', '/es/', '/privacy/', '/borrel/']) {
    const response = await request.get(url);
    expect(response.status(), url).toBe(200);
    expect(response.headers()['content-type'], url).toContain('text/html');
    const headers = response.headers();
    expectHardened(headers);
    expect(headers['content-security-policy-report-only'], url).toBeUndefined();
    const policy = directives(headers['content-security-policy']);
    expect(policy.get('default-src'), url).toEqual(["'self'"]);
    expect(policy.get('script-src'), url).toEqual(["'self'"]);
    expect(policy.get('style-src'), url).toEqual(["'self'"]);
    expect(policy.get('frame-src'), url).toEqual(["'none'"]);
    expect(policy.get('frame-ancestors'), url).toEqual(["'none'"]);
    expect(policy.get('object-src'), url).toEqual(["'none'"]);
    expect(policy.get('base-uri'), url).toEqual(["'self'"]);
    expect(policy.get('form-action'), url).toEqual(["'self'"]);
    expect(policy.has('upgrade-insecure-requests'), url).toBe(true);
    expect(headers['x-frame-options'], url).toBe('DENY');
  }
});

test('the app shell may show quiz media and the YouTube and Cast scripts, and nothing frames it but the builder preview', async ({ request }) => {
  const shell = await request.get('/?host=dashboard');
  const policy = directives(shell.headers()['content-security-policy']);
  expectHardened(shell.headers());
  expect(policy.get('script-src')).toContain("'self'");
  expect(policy.get('script-src')).toContain('https://www.youtube.com/iframe_api');
  expect(policy.get('script-src')).toContain('https://www.gstatic.com/cv/js/sender/v1/cast_sender.js');
  expect(policy.get('script-src')).not.toContain("'unsafe-inline'");
  expect(policy.get('script-src')).not.toContain("'unsafe-eval'");
  expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'blob:', 'https:']);
  expect(policy.get('connect-src')).toEqual(["'self'"]);
  expect(policy.get('frame-src')).toEqual(["'self'", 'https://www.youtube-nocookie.com']);
  expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
  expect(shell.headers()['x-frame-options']).toBe('DENY');

  const preview = await request.get('/?preview=frame&view=tv');
  expect(directives(preview.headers()['content-security-policy']).get('frame-ancestors')).toEqual(["'self'"]);
  expect(preview.headers()['x-frame-options']).toBe('SAMEORIGIN');
});

test('the Cast receiver is the one page with the Cast receiver framework and the Chromecast message bus, and it reports instead of blocking', async ({ request }) => {
  const receiver = await request.get('/cast-receiver/');
  expect(receiver.status()).toBe(200);
  expectHardened(receiver.headers());
  expect(receiver.headers()['content-security-policy']).toBeUndefined();
  const policy = directives(receiver.headers()['content-security-policy-report-only']);
  expect(policy.get('script-src')).toContain("'self'");
  expect(policy.get('script-src')).toContain('https://www.gstatic.com/cast/sdk/libs/');
  expect(policy.get('script-src')).not.toContain("'unsafe-inline'");
  expect(policy.get('connect-src')).toEqual(["'self'", 'ws://localhost:8008']);
  expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
  // The SDK talks to ws://localhost: an upgrade to wss would break it.
  expect(policy.has('upgrade-insecure-requests')).toBe(false);

  for (const url of ['/', '/?join=1', '/?host=dashboard']) {
    const other = directives((await request.get(url)).headers()['content-security-policy']);
    expect(other.get('script-src'), url).not.toContain('https://www.gstatic.com/cast/sdk/libs/');
    expect(other.get('connect-src'), url).toEqual(["'self'"]);
  }
});

test('assets and API answers carry nosniff, no server name and, for the API, a policy that renders nothing', async ({ request }) => {
  const home = await (await request.get('/')).text();
  const assets = [...home.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]);
  expect(assets.some(asset => asset.endsWith('.js'))).toBe(true);
  expect(assets.some(asset => asset.endsWith('.css'))).toBe(true);
  for (const asset of assets) {
    const response = await request.get(asset);
    expect(response.status(), asset).toBe(200);
    expectHardened(response.headers());
    expect(response.headers()['content-security-policy'], asset).toBeUndefined();
  }

  for (const url of ['/api/cast/config', '/health']) {
    const response = await request.get(url);
    expect(response.status(), url).toBe(200);
    expectHardened(response.headers());
    expect(response.headers()['content-security-policy'], url).toBe("default-src 'none'; frame-ancestors 'none'");
  }
  const cast = await request.get('/api/cast/config');
  expect(cast.headers()['content-type']).toContain('application/json');
  const missing = await request.get('/api/does-not-exist');
  expect(missing.status()).toBe(404);
  expectHardened(missing.headers());
  expect(missing.headers()['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
});

test('FRIENDSQUIZ_CSP_REPORT_ONLY=1 sends the same policy as report-only and keeps the other headers', async ({ request, playwright }) => {
  const enforced = (await request.get('/')).headers()['content-security-policy'];
  const reporting = await launchBuiltApp({ FRIENDSQUIZ_CSP_REPORT_ONLY: '1' });
  const probe = await playwright.request.newContext({ baseURL: reporting.url });
  try {
    for (const url of ['/', '/api/cast/config']) {
      const headers = (await probe.get(url)).headers();
      expect(headers['content-security-policy'], url).toBeUndefined();
      expectHardened(headers);
    }
    const headers = (await probe.get('/')).headers();
    expect(headers['content-security-policy-report-only']).toBe(enforced);
    expect(headers['x-frame-options']).toBe('DENY');
  } finally {
    await probe.dispose();
    await reporting.stop();
  }
});

test('no built page has an inline script, an inline style element or an event handler attribute', ({ built }) => {
  const pages = readdirSync(built.webRoot, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.html'));
  expect(pages.length).toBeGreaterThanOrEqual(12);
  for (const page of pages) {
    const html = readFileSync(path.join(built.webRoot, page), 'utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map(match => match[1]);
    // JSON-LD is data: a browser does not run it, and script-src does not apply to it.
    expect(scripts.filter(attributes => !/\bsrc=/.test(attributes) && !/type="application\/ld\+json"/.test(attributes)), `${page} inline scripts`).toEqual([]);
    expect(html.match(/<style\b/gi) ?? [], `${page} style elements`).toEqual([]);
    expect(html.match(/\son[a-z]+\s*=\s*["']/gi) ?? [], `${page} event handler attributes`).toEqual([]);
    expect(html.match(/(?:href|src)\s*=\s*["']\s*javascript:/gi) ?? [], `${page} javascript: URLs`).toEqual([]);
  }
});
