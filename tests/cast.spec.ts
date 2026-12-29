import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { fakeSenderSdk, namespace, senderScript } from './cast-fixtures';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const hostHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const offset = Number(process.env.FRIENDSQUIZ_E2E_PORT_OFFSET ?? 0);
const receiverScript = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js**';

const quiz = {
  title: 'Chromecast', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions: [
    { text: 'Pizza of sushi?', seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['Pizza', 'Sushi'], excludedNames: [] },
  ] }],
} as Quiz;

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

// Creates a prepared quiz and an open room with one player named "Mila".
async function createRoom(request: APIRequestContext, anonymous: APIRequestContext, content: Quiz = quiz) {
  const created = await request.post('/api/host/quizzes', { headers: csrf, data: content });
  expect(created.status()).toBe(200);
  const saved: SavedQuiz = await created.json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  expect((await anonymous.post(`/api/rooms/${room.code}/join`, { data: { name: 'Mila' } })).status()).toBe(200);
  return { saved, room };
}

async function pairingCode(request: APIRequestContext, room: RoomAccess) {
  const response = await request.post(`/api/rooms/${room.code}/screen-code`, { headers: hostHeader(room.hostToken) });
  expect(response.status()).toBe(200);
  return (await response.json()).pairingCode as string;
}

async function remove(request: APIRequestContext, saved?: SavedQuiz) {
  if (saved) expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
}

// The real storage of the page, read through a same-origin frame because the receiver replaces window.sessionStorage.
const realSessionStorage = (page: Page) => page.evaluate(() => {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  document.body.append(frame);
  const values = JSON.stringify(Object.entries(frame.contentWindow!.sessionStorage));
  frame.remove();
  return values;
});

// Chromium before 99 has no cascade layers, which is how the receiver page recognises a Chromecast that is too old.
const oldChromium = () => { Object.defineProperty(window, 'CSSLayerBlockRule', { value: undefined, configurable: true }); };

// Renders the real CastButton into a page that already runs the receiver bundle. Vite serves bare imports from pre-bundled URLs;
// the ones this page already loaded are reused so React stays a single instance.
const mountCastButton = (page: Page, room: RoomAccess) => page.evaluate(async ({ code, token, buttonUrl }) => {
  const loaded = performance.getEntriesByType('resource').map(entry => entry.name);
  const dependency = (name: string) => loaded.find(url => new URL(url).pathname.endsWith(`/deps/${name}.js`))!;
  const [react, dom, button] = await Promise.all([import(/* @vite-ignore */ dependency('react')),
    import(/* @vite-ignore */ dependency('react-dom_client')), import(/* @vite-ignore */ buttonUrl)]);
  document.getElementById('cast-test')?.remove();
  const host = document.createElement('div');
  host.id = 'cast-test';
  host.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;padding:1rem';
  document.body.append(host);
  (dom.default ?? dom).createRoot(host).render((react.default ?? react).createElement(button.CastButton, { code, token }));
}, { code: room.code, token: room.hostToken, buttonUrl: '/src/cast/CastButton.tsx' });

const fakeReceiverSdk = `(() => {
  const handlers = { message: {} };
  const fake = { sent: [], options: null, stopped: false, senders: [],
    connect(id) { fake.senders.push(id); (handlers.senderconnected || []).forEach(fn => fn({ senderId: id })); },
    disconnect(id) { fake.senders = fake.senders.filter(sender => sender !== id); (handlers.senderdisconnected || []).forEach(fn => fn({ senderId: id })); },
    message(ns, senderId, data) { handlers.message[ns]({ data, senderId }); },
    namespaces() { return Object.keys(handlers.message); } };
  const context = {
    setLoggerLevel() {},
    addCustomMessageListener(ns, listener) { handlers.message[ns] = listener; },
    addEventListener(type, listener) { (handlers[type] = handlers[type] || []).push(listener); },
    sendCustomMessage(ns, senderId, data) { fake.sent.push({ ns, senderId, data }); },
    getSenders() { return fake.senders.map(id => ({ id })); },
    start(options) { fake.options = options; },
    stop() { fake.stopped = true; },
  };
  window.cast = { framework: {
    CastReceiverContext: { getInstance: () => context },
    CastReceiverOptions: function () {},
    LoggerLevel: { ERROR: 4 },
    system: { EventType: { READY: 'ready', SENDER_CONNECTED: 'senderconnected', SENDER_DISCONNECTED: 'senderdisconnected' }, MessageType: { JSON: 'JSON' } },
  } };
  window.__fakeCast = fake;
})();`;

test('the cast configuration is public, uncacheable and carries no secrets', async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    const response = await anonymous.get('/api/cast/config');
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toContain('no-store');
    expect(await response.json()).toEqual({ enabled: true, applicationId: 'ABCD1234', namespace });
  } finally { await anonymous.dispose(); }
});

test('the cast feature stays off unless the application id is a valid 8-character id', async () => {
  test.setTimeout(120_000);
  const dll = resolve(offset ? `.artifacts/test-${offset}` : '.artifacts/test', 'bin', 'FriendsQuiz.Api', 'debug', 'FriendsQuiz.Api.dll');
  const cases = [undefined, '', 'ABCD-123', 'ABCDEFGHI', 'ABC123', 'ABCD 123'];
  const servers = cases.map((applicationId, index) => {
    const port = 15075 + offset + 200 + index;
    const env: Record<string, string | undefined> = {
      ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', FRIENDSQUIZ_HOST_KEY: key,
      FRIENDSQUIZ_STORAGE_CONNECTION: `DefaultEndpointsProtocol=http;AccountName=quiztest;AccountKey=${process.env.FRIENDSQUIZ_E2E_STORAGE_KEY};TableEndpoint=http://127.0.0.1:${10102 + offset}/quiztest`,
    };
    delete env.Cast__ApplicationId;
    if (applicationId !== undefined) env.Cast__ApplicationId = applicationId;
    const child = spawn('dotnet', [dll, '--urls', `http://127.0.0.1:${port}`], { cwd: 'server', env, stdio: ['ignore', 'pipe', 'pipe'] });
    const output = { text: '' };
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output.text = (output.text + chunk).slice(-1500); });
    return { applicationId, url: `http://127.0.0.1:${port}`, child, output };
  });
  try {
    for (const { applicationId, url, child, output } of servers) {
      const latest: { response?: Response } = {};
      await expect.poll(async () => {
        if (child.exitCode !== null) return `server for ${JSON.stringify(applicationId)} exited with ${child.exitCode}: ${output.text}`;
        try { latest.response = await fetch(`${url}/api/cast/config`); return latest.response.status; } catch { return 0; }
      }, { timeout: 60_000, intervals: [250, 500, 1000] }).toBe(200);
      expect(latest.response!.headers.get('cache-control')).toContain('no-store');
      expect(await latest.response!.json(), `application id ${JSON.stringify(applicationId)}`)
        .toEqual({ enabled: false, applicationId: null, namespace });
    }
  } finally {
    for (const { child } of servers) child.kill();
  }
});

test('the receiver pairs through the single-use code, keeps the screen token in memory and never logs it', async ({ page, request, playwright, baseURL }) => {
  await login(request);
  const anonymous = await playwright.request.newContext({ baseURL });
  const { saved, room } = await createRoom(request, anonymous);
  try {
    const logged: string[] = [];
    const urls: string[] = [];
    page.on('console', message => logged.push(message.text()));
    page.on('pageerror', error => logged.push(error.message));
    page.on('request', item => urls.push(item.url()));

    await page.goto('/cast-receiver/?test=1');
    await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
    await expect(page.locator('.cast-wait')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
    await expect(page.locator('.cast-wait h1')).toHaveCSS('color', 'rgb(251, 243, 228)');
    expect(await page.evaluate(() => typeof window.__roundmatesCastPair)).toBe('function');

    expect(await page.evaluate(() => window.__roundmatesCastPair!({ room: 'ABCDEF', code: 'AAAAAAAA' }))).toBe(false);
    await expect(page.getByRole('heading', { name: 'Koppelen mislukt' })).toBeVisible();
    expect(await page.evaluate(() => window.__roundmatesCastPair!({ room: 'x', code: 'y' }))).toBe(false);

    const code = await pairingCode(request, room);
    const exchange = page.waitForResponse(item => item.url().endsWith(`/api/rooms/${room.code}/pair-screen`));
    expect(await page.evaluate(message => window.__roundmatesCastPair!(message), { room: room.code, code })).toBe(true);
    const paired = await (await exchange).json();
    expect(Object.keys(paired)).toEqual(['token']);
    const token: string = paired.token;
    expect(token).toHaveLength(43);

    await expect(page.locator('.room-code')).toHaveText(room.code);
    await expect(page.getByText('Mila')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toHaveCount(0);

    // The token is not read-only data in a URL, storage or log.
    await expect.poll(() => page.url()).not.toContain(token);
    expect(new URL(page.url()).pathname).toBe('/cast-receiver/');
    expect(new URL(page.url()).hash).toBe('');
    const local = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
    const real = await realSessionStorage(page);
    for (const secret of [token, code, room.hostToken]) {
      expect(local).not.toContain(secret);
      expect(real).not.toContain(secret);
      expect(logged.join('\n')).not.toContain(secret);
      expect(urls.filter(url => url.includes(secret))).toEqual([]);
    }
    expect(logged.join('\n')).not.toContain('Mila');
    expect(await page.evaluate(() => Object.keys(localStorage).filter(item => item.startsWith('friendsquiz:screen:') || item.startsWith('friendsquiz:display:')))).toEqual([]);

    // The pairing code is single use, and the screen token cannot control the room.
    const again = await anonymous.post(`/api/rooms/${room.code}/pair-screen`, { headers: csrf, data: { pairingCode: code } });
    expect(again.status()).toBe(400);
    expect((await anonymous.post(`/api/rooms/${room.code}/control`, { headers: hostHeader(token), data: { action: 'start' } })).status()).toBe(403);

    // A new code for the room that is already shown is not exchanged: the current screen stays and no slot is used up.
    const spare = await pairingCode(request, room);
    expect(await page.evaluate(message => window.__roundmatesCastPair!(message), { room: room.code, code: spare })).toBe(true);
    expect(urls.filter(url => url.endsWith(`/api/rooms/${room.code}/pair-screen`))).toHaveLength(1);
    await expect(page.locator('.room-code')).toHaveText(room.code);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('the receiver registers the pairing namespace, ignores anything but a pair message and returns to waiting after the last sender leaves', async ({ page, request, playwright, baseURL }) => {
  await login(request);
  const anonymous = await playwright.request.newContext({ baseURL });
  const { saved, room } = await createRoom(request, anonymous, { ...quiz, language: 'es' });
  try {
    const urls: string[] = [];
    page.on('request', item => urls.push(item.url()));
    await page.route(receiverScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeReceiverSdk }));
    await page.clock.install();
    await page.goto('/cast-receiver/');
    await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
    expect(await page.evaluate(() => typeof window.__roundmatesCastPair)).toBe('undefined');

    const fake = <T>(script: string, ...args: unknown[]) => page.evaluate(
      ([source, values]) => new Function('values', `return (async () => { const fake = window.__fakeCast; ${source} })();`)(values) as T,
      [script, args] as const);
    expect(await fake<string[]>('return fake.namespaces();')).toEqual([namespace]);
    expect(await fake<unknown>('return fake.options;')).toEqual({ customNamespaces: { [namespace]: 'JSON' }, disableIdleTimeout: true, skipPlayersLoad: true, statusText: 'Roundmates' });

    await fake('fake.connect("host-1");');
    expect(await fake<unknown>('return fake.sent;')).toEqual([{ ns: namespace, senderId: 'host-1', data: { type: 'status', state: 'waiting' } }]);

    const code = await pairingCode(request, room);
    const ignored = ['not json', '{"type":"cast"}', { type: 'pair', room: 'bad', code }, { type: 'pair', room: room.code, code: 'short' },
      { type: 'pair', room: room.code }, [room.code, code], null, `{"type":"pair","room":"${room.code}","code":"${code}","padding":"${'x'.repeat(400)}"}`];
    for (const message of ignored) await fake('fake.message(values[0], "host-1", values[1]);', namespace, message);
    await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
    expect(urls.filter(url => url.includes('/pair-screen'))).toEqual([]);

    await fake('fake.message(values[0], "host-1", values[1]);', namespace, { type: 'pair', room: room.code.toLowerCase(), code: code.toLowerCase(), extra: 'ignored' });
    await expect(page.locator('.room-code')).toHaveText(room.code);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByText('Mila')).toBeVisible();
    expect((await fake<{ data: unknown }[]>('return fake.sent;')).at(-1)!.data).toEqual({ type: 'status', state: 'paired' });
    expect(urls.filter(url => url.includes('/pair-screen'))).toHaveLength(1);
    await expect.poll(() => page.url()).toBe(`${baseURL}/cast-receiver/?screen=${room.code}`);

    // Another host connects: leaving of the first one is not the last sender, so the quiz stays on screen.
    await fake('fake.connect("host-2"); fake.disconnect("host-1");');
    await page.clock.fastForward('00:31');
    await expect(page.locator('.room-code')).toHaveText(room.code);

    // A short reconnect inside the grace period keeps the quiz, too.
    await fake('fake.disconnect("host-2");');
    await page.clock.fastForward('00:10');
    await fake('fake.connect("host-3");');
    await page.clock.fastForward('00:31');
    await expect(page.locator('.room-code')).toHaveText(room.code);

    // The last sender leaves: after the grace period the TV forgets the room and the token.
    await fake('fake.disconnect("host-3");');
    await page.clock.fastForward('00:31');
    await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(page.locator('.room-code')).toHaveCount(0);
    expect(await realSessionStorage(page)).toBe('[]');
    expect(await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)))).toBe('[]');
    expect(new URL(page.url()).search).toBe('');
    expect(await fake<boolean>('return fake.stopped;')).toBe(false);
    await page.clock.fastForward('10:30');
    expect(await fake<boolean>('return fake.stopped;')).toBe(true);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('the receiver explains itself when the Cast SDK is blocked', async ({ page }) => {
  await page.route(receiverScript, route => route.abort());
  await page.goto('/cast-receiver/');
  await expect(page.getByRole('heading', { name: 'Dit is de Chromecast-ontvanger van Roundmates' })).toBeVisible();
  expect(await page.evaluate(() => typeof window.__roundmatesCastPair)).toBe('undefined');
});

test('the sender validates configuration, builds the pair message and loads Google\'s script only on request', async ({ page }) => {
  const scriptRequests: string[] = [];
  await page.route(senderScript, route => { scriptRequests.push(route.request().url()); return route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }); });
  await page.goto('/cast-receiver/?test=1');
  const modules = { sender: '/src/cast/sender.ts', protocol: '/src/cast/protocol.ts', namespace };
  const result = await page.evaluate(async ({ sender: senderUrl, protocol: protocolUrl, namespace: ns }) => {
    const sender = await import(/* @vite-ignore */ senderUrl);
    const protocol = await import(/* @vite-ignore */ protocolUrl);
    const valid = { enabled: true, applicationId: 'ABCD1234', namespace: ns };
    const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    const capable = (agent: string, secure = true) => sender.isCastCapableBrowser(agent, secure);
    const attempt = (action: () => unknown) => { try { return action(); } catch { return 'throws'; } };
    return {
      configs: [valid, { ...valid, enabled: false }, { ...valid, applicationId: 'ABCD-123' }, { ...valid, applicationId: null },
        { ...valid, namespace: 'urn:x-cast:other' }, { applicationId: 'ABCD1234' }, null, 'enabled', []].map(value => protocol.parseCastConfig(value)),
      browsers: {
        chrome: capable(chrome), edge: capable(chrome + ' Edg/126.0.0.0'), android: capable(chrome.replace('Windows NT 10.0; Win64; x64', 'Linux; Android 14; Pixel 8')),
        insecure: capable(chrome, false), firefox: capable('Mozilla/5.0 (Windows NT 10.0; rv:127.0) Gecko/20100101 Firefox/127.0'),
        safari: capable('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'),
        iosChrome: capable('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1'),
        samsung: capable(chrome + ' SamsungBrowser/25.0'), webview: capable('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36'),
      },
      built: protocol.buildPairMessage(' abc234 ', ' abcd2345 '),
      invalid: [attempt(() => protocol.buildPairMessage('ABC', 'ABCD2345')), attempt(() => protocol.buildPairMessage('ABC234', 'ABCD234!'))],
      parsed: [protocol.parsePairMessage('{"type":"pair","room":"abc234","code":"abcd2345","x":1}'), protocol.parsePairMessage({ type: 'pair', room: 'ABC234', code: 'ABCD2345' }),
        protocol.parsePairMessage({ type: 'unpair', room: 'ABC234', code: 'ABCD2345' }), protocol.parsePairMessage('{'), protocol.parsePairMessage(42)],
      scriptBefore: typeof (window as { cast?: unknown }).cast,
    };
  }, modules);
  expect(result.configs).toEqual([{ applicationId: 'ABCD1234', namespace }, null, null, null, null, null, null, null, null]);
  expect(result.browsers).toEqual({ chrome: true, edge: true, android: true, insecure: false, firefox: false, safari: false, iosChrome: false, samsung: false, webview: false });
  expect(result.built).toEqual({ type: 'pair', room: 'ABC234', code: 'ABCD2345' });
  expect(result.invalid).toEqual(['throws', 'throws']);
  expect(result.parsed).toEqual([{ room: 'ABC234', code: 'ABCD2345' }, { room: 'ABC234', code: 'ABCD2345' }, null, null, null]);
  expect(result.scriptBefore).toBe('undefined');
  expect(scriptRequests).toEqual([]);
});

test('the sender asks for a session first, then sends exactly one pair message, and handles cancel and failures', async ({ page }) => {
  const scriptRequests: string[] = [];
  await page.route(senderScript, route => { scriptRequests.push(route.request().url()); return route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }); });
  await page.goto('/cast-receiver/?test=1');
  expect(scriptRequests).toEqual([]);
  const result = await page.evaluate(async ({ url, ns }) => {
    const { CastSender } = await import(/* @vite-ignore */ url);
    const options = { applicationId: 'ABCD1234', room: 'ABC234' };
    let codes = 0;
    const createCode = async () => `ABCD234${++codes}`;
    const sender = new CastSender();
    const first = sender.start({ ...options, createCode });
    const connecting = sender.getState();
    await first;
    const fake = (window as unknown as { __fakeSender: { options: unknown; sent: unknown[]; ended: unknown[]; listeners: Record<string, (...args: unknown[]) => void>; outcome: string; requested: number } }).__fakeSender;
    const connected = { state: sender.getState(), options: fake.options, sent: [...fake.sent], requested: fake.requested };
    // A second press while connected does nothing.
    await sender.start({ ...options, createCode });
    const pressedTwice = fake.sent.length;
    // The receiver restarts on a connected TV and asks again: a fresh code is sent once.
    fake.listeners[ns](ns, JSON.stringify({ type: 'status', state: 'paired' }));
    fake.listeners[ns](ns, JSON.stringify({ type: 'status', state: 'waiting' }));
    fake.listeners[ns](ns, JSON.stringify({ type: 'status', state: 'waiting' }));
    await new Promise(done => setTimeout(done, 50));
    const repaired = fake.sent.length;
    sender.stop();
    const stopped = { state: sender.getState(), ended: [...fake.ended] };
    // Cancelling the device picker is not an error.
    fake.outcome = 'cancel';
    const cancelled = new CastSender();
    await cancelled.start({ ...options, createCode });
    const cancelState = cancelled.getState();
    // No Chromecast on the network.
    fake.outcome = 'receiver_unavailable';
    const noDevice = new CastSender();
    await noDevice.start({ ...options, createCode });
    const noDeviceState = noDevice.getState();
    // The server refuses to create a pairing code: the session is ended and a retry is possible.
    fake.outcome = 'ok';
    const failing = new CastSender();
    const before = fake.ended.length;
    await failing.start({ ...options, createCode: async () => { throw new Error('nope'); } });
    const failedState = failing.getState();
    const endedAfterFailure = fake.ended.slice(before);
    // The receiver rejects the code.
    const rejected = new CastSender();
    await rejected.start({ ...options, createCode });
    fake.listeners[ns](ns, JSON.stringify({ type: 'status', state: 'error' }));
    const rejectedState = rejected.getState();
    return { connecting, connected, pressedTwice, repaired, stopped, cancelState, noDeviceState, failedState, endedAfterFailure, rejectedState };
  }, { url: '/src/cast/sender.ts', ns: namespace });
  expect(result.connecting).toEqual({ kind: 'connecting' });
  expect(result.connected).toEqual({
    state: { kind: 'connected', device: 'Woonkamer' }, options: { receiverApplicationId: 'ABCD1234', autoJoinPolicy: 'page_scoped' },
    sent: [{ ns: namespace, message: { type: 'pair', room: 'ABC234', code: 'ABCD2341' } }], requested: 1,
  });
  expect(result.pressedTwice).toBe(1);
  expect(result.repaired).toBe(2);
  expect(result.stopped).toEqual({ state: { kind: 'idle' }, ended: [true] });
  expect(result.cancelState).toEqual({ kind: 'idle' });
  expect(result.noDeviceState).toEqual({ kind: 'error', reason: 'nodevice' });
  expect(result.failedState).toEqual({ kind: 'error', reason: 'pairing' });
  expect(result.endedAfterFailure).toEqual([true]);
  expect(result.rejectedState).toEqual({ kind: 'error', reason: 'pairing' });
  expect(scriptRequests).toHaveLength(1);
});

test('the sender reports an unavailable Chromecast when Google\'s script is blocked, and can retry', async ({ page }) => {
  let blocked = true;
  const scriptRequests: string[] = [];
  await page.route(senderScript, route => {
    scriptRequests.push(route.request().url());
    return blocked ? route.abort() : route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk });
  });
  await page.goto('/cast-receiver/?test=1');
  const run = () => page.evaluate(async url => {
    const { CastSender } = await import(/* @vite-ignore */ url);
    const sender = new CastSender();
    await sender.start({ applicationId: 'ABCD1234', room: 'ABC234', createCode: async () => 'ABCD2345' });
    return sender.getState();
  }, '/src/cast/sender.ts');
  expect(await run()).toEqual({ kind: 'error', reason: 'unavailable' });
  expect(scriptRequests).toEqual([expect.stringContaining('loadCastFramework=1')]);
  blocked = false;
  expect(await run()).toEqual({ kind: 'connected', device: 'Woonkamer' });
});

test('the sender treats a closed picker or a failed start the same, whether the SDK rejects or resolves with the error code', async ({ page }) => {
  await page.route(senderScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }));
  await page.goto('/cast-receiver/?test=1');
  const states = await page.evaluate(async url => {
    const { CastSender, loadCastFramework } = await import(/* @vite-ignore */ url);
    await loadCastFramework();
    const fake = (window as unknown as { __fakeSender: { outcome: string; resolves: boolean } }).__fakeSender;
    const result: Record<string, unknown> = {};
    for (const resolves of [false, true]) {
      for (const outcome of ['cancel', 'receiver_unavailable', 'session_error', 'timeout', 'api_not_initialized']) {
        Object.assign(fake, { outcome, resolves });
        const sender = new CastSender();
        await sender.start({ applicationId: 'ABCD1234', room: 'ABC234', createCode: async () => 'ABCD2345' });
        result[`${resolves ? 'resolved' : 'rejected'} ${outcome}`] = sender.getState();
      }
    }
    return result;
  }, '/src/cast/sender.ts');
  const expected = {
    cancel: { kind: 'idle' }, receiver_unavailable: { kind: 'error', reason: 'nodevice' }, session_error: { kind: 'error', reason: 'receiver' },
    timeout: { kind: 'error', reason: 'receiver' }, api_not_initialized: { kind: 'error', reason: 'unavailable' },
  };
  expect(states).toEqual(Object.fromEntries(['rejected', 'resolved'].flatMap(how => Object.entries(expected).map(([code, state]) => [`${how} ${code}`, state]))));
});

test('the sender waits a few seconds for a session that starts late and gives up when it never starts', async ({ page }) => {
  await page.route(senderScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }));
  await page.clock.install();
  await page.goto('/cast-receiver/?test=1');
  const run = (session: 'soon' | 'never') => page.evaluate(async ({ url, session }) => {
    const { CastSender, loadCastFramework } = await import(/* @vite-ignore */ url);
    await loadCastFramework();
    (window as unknown as { __fakeSender: { session: string } }).__fakeSender.session = session;
    const sender = new CastSender();
    await sender.start({ applicationId: 'ABCD1234', room: 'ABC234', createCode: async () => 'ABCD2345' });
    const state = sender.getState();
    sender.stop();
    return state;
  }, { url: '/src/cast/sender.ts', session });
  expect(await run('soon')).toEqual({ kind: 'connected', device: 'Woonkamer' });
  const gaveUp = run('never');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fakeSender: { requested: number } }).__fakeSender.requested)).toBe(2);
  await page.clock.fastForward(9_000);
  expect(await gaveUp).toEqual({ kind: 'error', reason: 'unavailable' });
});

test('the cast button is hidden when cast is off, and a fake cast session pairs a receiver end to end', async ({ page, browser, request, playwright, baseURL }) => {
  await login(request);
  const anonymous = await playwright.request.newContext({ baseURL });
  const { saved, room } = await createRoom(request, anonymous);
  const receiverContext = await browser.newContext({ baseURL });
  try {
    await page.context().addCookies((await request.storageState()).cookies);
    const scriptRequests: string[] = [];
    await page.route(senderScript, route => { scriptRequests.push(route.request().url()); return route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }); });
    const mount = () => mountCastButton(page, room);

    // Cast switched off on the server: nothing is rendered and nothing is loaded from Google.
    await page.route('**/api/cast/config', route => route.fulfill({ json: { enabled: false, applicationId: null, namespace } }));
    const disabled = page.waitForResponse('**/api/cast/config');
    await page.goto('/cast-receiver/?test=1');
    await mount();
    await disabled;
    for (let frame = 0; frame < 3; frame++) await page.evaluate(() => new Promise(done => requestAnimationFrame(done)));
    await expect(page.locator('#cast-test')).toBeEmpty();
    await expect(page.getByRole('button', { name: /cast/i })).toHaveCount(0);
    expect(scriptRequests).toEqual([]);

    // Cast switched on: the button appears, still without loading Google's script.
    await page.unroute('**/api/cast/config');
    await page.reload();
    await mount();
    const castButton = page.getByRole('button', { name: 'Cast naar tv' });
    await expect(castButton).toBeVisible();
    expect(scriptRequests).toEqual([]);
    expect(await page.evaluate(() => typeof window.cast)).toBe('undefined');

    await castButton.click();
    await expect(page.getByText('Verbonden met Woonkamer')).toBeVisible();
    expect(scriptRequests).toHaveLength(1);
    const sent = await page.evaluate(() => (window as unknown as { __fakeSender: { sent: { ns: string; message: { type: string; room: string; code: string } }[] } }).__fakeSender.sent);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ ns: namespace, message: { type: 'pair', room: room.code, code: expect.stringMatching(/^[A-Z0-9]{8}$/) } });

    // The message the host sent is exactly what the receiver accepts.
    const tv = await receiverContext.newPage();
    await tv.goto('/cast-receiver/?test=1');
    expect(await tv.evaluate(message => window.__roundmatesCastPair!(message), sent[0].message)).toBe(true);
    await expect(tv.locator('.room-code')).toHaveText(room.code);
    await expect(tv.getByText('Mila')).toBeVisible();

    await page.getByRole('button', { name: 'Stop casten' }).click();
    await expect(castButton).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __fakeSender: { ended: boolean[] } }).__fakeSender.ended)).toEqual([true]);
  } finally {
    await receiverContext.close();
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('the notice for a Chromecast with an old Chromium follows the device language and falls back to Dutch', async ({ browser, baseURL }) => {
  const cases = [
    ['nl-NL', 'nl', 'Deze Chromecast is te oud voor Roundmates'], ['en-GB', 'en', 'This Chromecast is too old for Roundmates'],
    ['es-ES', 'es', 'Este Chromecast es demasiado antiguo para Roundmates'], ['de-DE', 'nl', 'Deze Chromecast is te oud voor Roundmates'],
  ] as const;
  for (const [locale, lang, title] of cases) {
    const context = await browser.newContext({ baseURL, locale });
    try {
      await context.addInitScript(oldChromium);
      const tv = await context.newPage();
      await tv.route(receiverScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeReceiverSdk }));
      await tv.goto('/cast-receiver/');
      await expect(tv.getByRole('heading', { name: title })).toBeVisible();
      await expect(tv.getByRole('heading')).toHaveCount(1);
      await expect(tv.locator('html')).toHaveAttribute('lang', lang);
      await expect(tv.locator('#cast-legacy')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
    } finally {
      await context.close();
    }
  }
});

test('a modern Chromecast never shows the old-Chromium notice', async ({ page }) => {
  await page.route(receiverScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeReceiverSdk }));
  await page.goto('/cast-receiver/');
  await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
  await expect(page.locator('#cast-legacy')).toBeHidden();
  expect(await page.evaluate(() => [window.__castUnsupported, document.documentElement.classList.contains('cast-legacy')])).toEqual([undefined, false]);
});

test('a Chromecast with an old Chromium shows a notice, answers "unsupported" and the host gets the tab-casting advice', async ({ page, browser, request, playwright, baseURL }) => {
  await login(request);
  const anonymous = await playwright.request.newContext({ baseURL });
  const { saved, room } = await createRoom(request, anonymous);
  const receiverContext = await browser.newContext({ baseURL, locale: 'nl-NL' });
  try {
    await receiverContext.addInitScript(oldChromium);
    const tv = await receiverContext.newPage();
    const urls: string[] = [];
    tv.on('request', item => urls.push(item.url()));
    await tv.route(receiverScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeReceiverSdk }));
    await tv.goto('/cast-receiver/');
    await expect(tv.getByRole('heading', { name: 'Deze Chromecast is te oud voor Roundmates' })).toBeVisible();
    await expect(tv.locator('#root')).toBeEmpty();
    expect(await tv.evaluate(() => [window.__castUnsupported, typeof window.__roundmatesCastPair])).toEqual([true, 'undefined']);
    // The notice still registers the pairing namespace, so a sender gets an answer instead of a timeout.
    expect(await tv.evaluate(() => (window as unknown as { __fakeCast: { options: unknown } }).__fakeCast.options))
      .toEqual({ customNamespaces: { [namespace]: 'JSON' }, skipPlayersLoad: true, statusText: 'Roundmates' });

    await page.context().addCookies((await request.storageState()).cookies);
    await page.route(senderScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }));
    await page.goto('/cast-receiver/?test=1');
    await mountCastButton(page, room);
    await page.getByRole('button', { name: 'Cast naar tv' }).click();
    await expect(page.getByText('Verbonden met Woonkamer')).toBeVisible();
    const sent = await page.evaluate(() => (window as unknown as { __fakeSender: { sent: { message: unknown }[] } }).__fakeSender.sent);
    expect(sent).toHaveLength(1);

    // The TV gets the same messages a real sender would deliver: its connection, then the pair message.
    await tv.evaluate(([ns, message]) => {
      const fake = (window as unknown as { __fakeCast: { connect(id: string): void; message(ns: string, id: string, data: unknown): void } }).__fakeCast;
      fake.connect('host-1');
      fake.message(ns, 'host-1', message);
    }, [namespace, sent[0].message] as const);
    const replies = await tv.evaluate(() => (window as unknown as { __fakeCast: { sent: { ns: string; senderId: string; data: unknown }[] } }).__fakeCast.sent);
    const unsupported = { ns: namespace, senderId: 'host-1', data: { type: 'status', state: 'unsupported' } };
    expect(replies).toEqual([unsupported, unsupported]);
    await page.evaluate(([ns, reply]) => (window as unknown as { __fakeSender: { listeners: Record<string, (...args: unknown[]) => void> } })
      .__fakeSender.listeners[ns](ns, JSON.stringify(reply)), [namespace, replies[1].data] as const);

    await expect(page.getByRole('alert')).toHaveText('Deze Chromecast is te oud voor Roundmates. Open de tv-link in een eigen Chrome-tabblad en cast dat tabblad via het Chrome-menu.');
    await expect(page.getByRole('button', { name: 'Cast naar tv' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __fakeSender: { ended: boolean[] } }).__fakeSender.ended)).toEqual([true]);
    // The old TV never contacted the API, so no screen slot was used and no token exists on it.
    expect(urls.filter(url => url.includes('/api/'))).toEqual([]);
    await expect(tv.getByRole('heading', { name: 'Deze Chromecast is te oud voor Roundmates' })).toBeVisible();
  } finally {
    await receiverContext.close();
    await anonymous.dispose();
    await remove(request, saved);
  }
});
