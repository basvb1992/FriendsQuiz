import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { AccountRequestAnswer, HostAccount, HostAudit } from '../client/src/api';
import { administrator, askAccess, csrf, message, overflowOf, password, removeAccount, unique, type Session } from './builder-helpers';
import { approveRequest, confirmSignup, setPassword } from './support/account-signup';
import { answerConfirm } from './support/confirm';

// The beta request asks for a name and an address only: the password is chosen after approval, through a link in the mail.
let adminSession: Session;
test.beforeAll(async ({ playwright, baseURL }) => { adminSession = await administrator(playwright, baseURL); });

const scenario = test.extend<{ admin: APIRequestContext; visitor: APIRequestContext }>({
  admin: async ({ playwright, baseURL }, use) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    await use(admin);
    await admin.dispose();
  },
  visitor: async ({ playwright, baseURL }, use) => {
    const visitor = await playwright.request.newContext({ baseURL });
    await use(visitor);
    await visitor.dispose();
  },
});

const phone = { width: 360, height: 740 };
const desktop = { width: 1280, height: 900 };
const listed = async (admin: APIRequestContext, name: string) =>
  (await (await admin.get('/api/host/accounts')).json() as HostAccount[]).find(account => account.name === name);
const historyOf = async (admin: APIRequestContext, name: string) =>
  await (await admin.get(`/api/host/accounts/${name}/audit`)).json() as HostAudit[];
const file = (client: APIRequestContext, name: string, extra: object = {}) =>
  client.post('/api/host/account/request', { headers: csrf, data: { name, email: `${name}@example.test`, language: 'nl', ...extra } });
const contrast = (page: Page, selector: string) => expect.poll(async () =>
  (await new AxeBuilder({ page }).include(selector).withRules(['color-contrast']).analyze()).violations.length, { timeout: 15_000 }).toBe(0);

for (const entry of ['dashboard', 'home'] as const) {
  scenario(`the request form on the ${entry} asks for no password and the reason is optional, on a phone`, async ({ page, admin }) => {
    const name = unique('opt');
    try {
      await page.setViewportSize(phone);
      await page.goto(entry === 'dashboard' ? '/?host=dashboard&request=1' : '/');
      if (entry === 'dashboard') {
        await page.getByLabel('Weergavenaam', { exact: true }).fill('Optional Test');
        await page.getByLabel('Gewenste gebruikersnaam', { exact: true }).fill(name);
        await page.getByLabel('E-mailadres', { exact: true }).fill(`${name}@example.test`);
      } else {
        await page.locator('#promo-name').fill(name);
        await page.locator('#promo-contact').fill(`${name}@example.test`);
      }
      const send = page.getByRole('button', { name: 'Aanvraag versturen', exact: true });
      const form = page.locator('form').filter({ has: send });
      await expect(form.locator('input[type="password"]')).toHaveCount(0);
      await expect(form.locator('textarea[name="message"]')).not.toHaveAttribute('required', '');
      await expect(form.locator('textarea[name="message"]')).toHaveAttribute('maxlength', '300');
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);

      const sent = page.waitForRequest(request => new URL(request.url()).pathname === '/api/host/account/request' && request.method() === 'POST');
      await send.click();
      const body = (await sent).postDataJSON() as Record<string, unknown>;
      expect(Object.keys(body)).not.toContain('password');
      expect(body.message).toBe('');
      if (entry === 'home') await expect(page.getByRole('heading', { name: 'Aanvraag verstuurd.' })).toBeVisible();
      else await expect(page.getByText('Je aanvraag is opgeslagen').first()).toBeVisible();
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);

      const account = await listed(admin, name);
      expect(account).toMatchObject({ state: 'requested', email: `${name}@example.test`, emailConfirmedUtc: null });
      expect(account?.message ?? null).toBeNull();
      expect(account?.requestId).toMatch(/^[0-9a-f]{12}$/);
      expect(await historyOf(admin, name)).toMatchObject([{ action: 'requested', actor: 'applicant', requestId: account?.requestId }]);
    } finally { await removeAccount(admin, name); }
  });
}

scenario('the reason may be left out, keeps its length cap and is still sanitised', async ({ admin, visitor }) => {
  const [none, empty, full, tooLong, control] = ['none', 'empty', 'full', 'long', 'ctrl'].map(kind => unique(kind));
  try {
    expect((await file(visitor, none)).status()).toBe(200);
    expect((await file(visitor, empty, { message: '' })).status()).toBe(200);
    expect((await file(visitor, full, { message: 'x'.repeat(300) })).status()).toBe(200);
    expect((await file(visitor, tooLong, { message: 'x'.repeat(301) })).status()).toBe(400);
    expect((await file(visitor, control, { message: 'hallo\u0007wereld' })).status()).toBe(400);
    expect((await listed(admin, none))?.message ?? null).toBeNull();
    expect((await listed(admin, empty))?.message ?? null).toBeNull();
    expect((await listed(admin, full))?.message).toHaveLength(300);
    expect(await listed(admin, tooLong)).toBeUndefined();
    expect(await listed(admin, control)).toBeUndefined();
    // A password in the body is ignored, never stored and never echoed.
    const ignored = unique('ign');
    const answer = await file(visitor, ignored, { password: 'a password nobody asked for' });
    expect(answer.status()).toBe(200);
    expect(await answer.text()).not.toContain('nobody asked for');
    expect((await visitor.post('/api/host/account/login', { headers: csrf, data: { name: ignored, password: 'a password nobody asked for' } })).status()).toBe(401);
    await removeAccount(admin, ignored);
  } finally { for (const name of [none, empty, full]) await removeAccount(admin, name); }
});

scenario('answers never reveal whether an address is known, and a busy address is answered like any other', async ({ admin, visitor }) => {
  const id = unique('busy');
  const names = ['a', 'b', 'c', 'd', 'e'].map(suffix => `${id}-${suffix}`);
  const email = `${id}@example.test`;
  try {
    const answers: AccountRequestAnswer[] = [];
    for (const name of names.slice(0, 3)) {
      const response = await file(visitor, name, { email });
      expect(response.status()).toBe(200);
      answers.push(await response.json());
    }
    for (const answer of answers) expect(answer.devToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // The address has asked as often as it may today: the next requests, with or without a +tag, look like any other
    // answer but file nothing and send nothing.
    for (const [name, address] of [[names[3], email], [names[4], `${id}+tag@example.test`], [names[4], email.toUpperCase()]]) {
      const response = await file(visitor, name, { email: address });
      expect(response.status(), address).toBe(200);
      const body = await response.json() as AccountRequestAnswer;
      expect(Object.keys(body).sort()).toEqual(['confirmation', 'devToken']);
      expect(body).toEqual({ confirmation: 'unavailable', devToken: null });
      expect(await listed(admin, name), `${name} must not exist`).toBeUndefined();
    }
    // Resending looks the same whatever the request: wrong address, unknown name, empty body or a request made just now.
    const resends = [];
    for (const data of [{ name: names[0], email: 'someone-else@example.test' }, { name: `nobody-${id}`, email }, { name: names[0], email }, {}]) {
      const response = await visitor.post('/api/host/account/resend', { headers: csrf, data });
      resends.push([response.status(), await response.json()]);
    }
    expect(new Set(resends.map(entry => JSON.stringify(entry))).size).toBe(1);
    expect(resends[0]).toEqual([200, { confirmation: 'unavailable', devToken: null }]);
    // Unknown, mangled and used links give the same answers too.
    const confirm = async (token: string) => await (await visitor.post('/api/host/account/confirm', { headers: csrf, data: { token } })).json();
    expect(await confirm('')).toEqual(await confirm('x'.repeat(43)));
    expect(await confirm('x'.repeat(43))).toEqual({ outcome: 'unavailable' });
    await confirmSignup(visitor, { status: () => 200, json: async () => answers[0] });
    const redeem = async (code: string) => {
      const response = await visitor.post('/api/host/account/redeem', { headers: csrf, data: { code, password } });
      return [response.status(), (await response.json() as { title: string }).title];
    };
    const approval = await approveRequest(admin, names[0]);
    await setPassword(visitor, approval.devToken, password);
    expect(await redeem(approval.devToken)).toEqual(await redeem('y'.repeat(43)));
    expect((await redeem('y'.repeat(43)))[0]).toBe(400);
  } finally { for (const name of names) await removeAccount(admin, name); }
});

const words = {
  nl: { heading: 'Kies je wachtwoord', fresh: 'Nieuw wachtwoord', again: 'Herhaal wachtwoord', save: 'Wachtwoord instellen', mismatch: 'De wachtwoorden komen niet overeen.',
    done: 'Je wachtwoord is ingesteld.', signIn: 'Naar aanmelden', incomplete: 'Deze link is onvolledig.' },
  en: { heading: 'Choose your password', fresh: 'New password', again: 'Confirm password', save: 'Set password', mismatch: 'The passwords do not match.',
    done: 'Your password is set.', signIn: 'Go to sign in', incomplete: 'This link is incomplete.' },
  es: { heading: 'Elige tu contraseña', fresh: 'Nueva contraseña', again: 'Confirmar contraseña', save: 'Establecer contraseña', mismatch: 'Las contraseñas no coinciden.',
    done: 'Tu contraseña está establecida.', signIn: 'Ir a iniciar sesión', incomplete: 'Este enlace está incompleto.' },
} as const;

for (const language of ['nl', 'en', 'es'] as const) {
  scenario(`the mailed link lets the applicant choose a password once (${language}, on a phone)`, async ({ page, admin, visitor }) => {
    const t = words[language];
    const name = unique('set');
    // The link lives in the fragment, so every visit starts from a blank page to force a real load.
    const visit = async (url: string) => { await page.goto('about:blank'); await page.goto(url); };
    try {
      expect((await askAccess(visitor, name)).status()).toBe(200);
      const approval = await approveRequest(admin, name);
      expect(await listed(admin, name)).toMatchObject({ state: 'pending' });
      await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
      await page.setViewportSize(phone);
      await visit(`/?account=setup#${approval.devToken}`);
      await expect(page.getByRole('heading', { name: t.heading, level: 1 })).toBeVisible();
      await contrast(page, '#account-setup');

      await page.getByLabel(t.fresh, { exact: true }).fill(password);
      await page.getByLabel(t.again, { exact: true }).fill(`${password} but different`);
      await page.getByRole('button', { name: t.save, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.mismatch);
      expect(await listed(admin, name)).toMatchObject({ state: 'pending' });
      expect((await visitor.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(401);

      await page.getByLabel(t.again, { exact: true }).fill(password);
      await page.getByRole('button', { name: t.save, exact: true }).click();
      await expect(page.getByRole('status')).toContainText(t.done);
      expect(new URL(page.url()).hash).toBe('');
      await expect(page.getByRole('link', { name: t.signIn, exact: true })).toHaveAttribute('href', '/?host=dashboard');
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);
      await contrast(page, '#account-setup');
      expect(await listed(admin, name)).toMatchObject({ state: 'active' });
      expect((await visitor.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);

      // The link is single-use: opening it again offers the form but the server refuses it.
      await visit(`/?account=setup#${approval.devToken}`);
      await page.getByLabel(t.fresh, { exact: true }).fill(`${password} second`);
      await page.getByLabel(t.again, { exact: true }).fill(`${password} second`);
      await page.getByRole('button', { name: t.save, exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByRole('status')).toHaveCount(0);
      expect((await visitor.post('/api/host/account/login', { headers: csrf, data: { name, password: `${password} second` } })).status()).toBe(401);
      expect((await visitor.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);

      await visit('/?account=setup');
      await expect(page.getByRole('status')).toContainText(t.incomplete);
      await expect(page.locator('#account-setup form')).toHaveCount(0);
    } finally { await removeAccount(admin, name); }
  });
}

const history = {
  nl: { requests: 'Aanvragen', hosts: 'Quizmasters', summary: 'Verloop van deze aanvraag', id: 'Aanvraag-ID', requested: 'Toegang aangevraagd',
    confirmed: 'E-mailadres bevestigd', approved: 'Aanvraag goedgekeurd', declined: 'Aanvraag afgewezen', password: 'Wachtwoord gekozen',
    applicant: 'Aanvrager', administrator: 'Beheerder', approve: (name: string) => `Keur ${name} goed`, decline: (name: string) => `Wijs ${name} af`,
    waiting: 'Goedgekeurd, kiest wachtwoord', active: 'Actief' },
  en: { requests: 'Requests', hosts: 'Quizmasters', summary: 'History of this request', id: 'Request ID', requested: 'Access requested',
    confirmed: 'Email address confirmed', approved: 'Request approved', declined: 'Request declined', password: 'Password chosen',
    applicant: 'Applicant', administrator: 'Administrator', approve: (name: string) => `Approve ${name}`, decline: (name: string) => `Decline ${name}`,
    waiting: 'Approved, choosing password', active: 'Active' },
  es: { requests: 'Solicitudes', hosts: 'Anfitriones', summary: 'Historial de esta solicitud', id: 'ID de solicitud', requested: 'Acceso solicitado',
    confirmed: 'Correo confirmado', approved: 'Solicitud aprobada', declined: 'Solicitud rechazada', password: 'Contraseña elegida',
    applicant: 'Solicitante', administrator: 'Administrador', approve: (name: string) => `Aprobar a ${name}`, decline: (name: string) => `Rechazar a ${name}`,
    waiting: 'Aprobado, eligiendo contraseña', active: 'Activo' },
} as const;

for (const [language, size, label] of [['nl', desktop, 'desktop'], ['nl', phone, '360px'], ['en', phone, '360px'], ['es', phone, '360px']] as const) {
  scenario(`the administrator sees every step of a request with time and actor (${language}, ${label})`, async ({ page, admin, visitor }) => {
    test.setTimeout(120_000);
    const t = history[language];
    const [yes, no] = [unique('hist'), unique('hist')];
    const row = (name: string) => page.locator('ul.admin-list li.admin-row').filter({ hasText: name });
    const card = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const tab = (text: string) => page.getByRole('tab', { name: new RegExp(`^${text}`) });
    const open = async (scope: ReturnType<typeof card>) => {
      await scope.locator('details.admin-history > summary').click();
      await expect(scope.locator('details.admin-history')).toHaveAttribute('open', '');
      return scope.locator('ol.admin-history-list > li');
    };
    try {
      const response = await file(visitor, yes, { message });
      expect(response.status()).toBe(200);
      expect((await file(visitor, no)).status()).toBe(200);
      const requestId = (await listed(admin, yes))!.requestId!;
      if (language !== 'nl') await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
      await page.setViewportSize(size);
      await page.context().addCookies(adminSession.cookies);
      await page.goto('/?host=admin&tab=requests');

      let steps = await open(card(yes));
      await expect(steps).toHaveCount(1);
      await expect(steps.first()).toContainText(t.requested);
      await expect(steps.first()).toContainText(t.applicant);
      await expect(steps.first().locator('time')).toHaveAttribute('datetime', /^\d{4}-\d\d-\d\dT/);
      await expect(card(yes).locator('details.admin-history')).toContainText(`${t.id}: ${requestId}`);
      await expect(card(yes).locator('details.admin-history')).toContainText(t.summary);
      await contrast(page, '#admin-panel-requests');
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);

      await confirmSignup(visitor, response);
      await page.reload();
      steps = await open(card(yes));
      await expect(steps).toHaveText([new RegExp(t.confirmed), new RegExp(t.requested)]);

      const decided = page.waitForResponse(reply => reply.url().endsWith(`/api/host/accounts/${yes}/approve`));
      await card(yes).getByRole('button', { name: t.approve(yes) }).click();
      await answerConfirm(page, true);
      const { devToken } = await (await decided).json() as { devToken: string };
      await expect(card(yes)).toHaveCount(0);
      await card(no).getByRole('button', { name: t.decline(no) }).click();
      await answerConfirm(page, true);
      await expect(card(no)).toHaveCount(0);

      await tab(t.hosts).click();
      await expect(row(yes).locator('.admin-badge')).toContainText(t.waiting);
      const trailOf = (name: string) => row(name).locator('ol.admin-history-list > li');
      await row(yes).locator('details.admin-history > summary').click();
      await expect(trailOf(yes)).toHaveCount(3);
      await expect(trailOf(yes).nth(0)).toContainText(t.approved);
      await expect(trailOf(yes).nth(0)).toContainText(new RegExp(`${t.administrator} \\S+`));
      await expect(trailOf(yes).nth(1)).toContainText(t.confirmed);
      await expect(trailOf(yes).nth(2)).toContainText(t.requested);
      await row(no).locator('details.admin-history > summary').click();
      await expect(trailOf(no)).toHaveCount(2);
      await expect(trailOf(no).first()).toContainText(t.declined);
      await expect(trailOf(no).first()).toContainText(new RegExp(`${t.administrator} \\S+`));
      await contrast(page, '#admin-panel-quizmasters');
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);

      // Choosing the password completes the trail; the administrator sees it after the next visit.
      await setPassword(visitor, devToken, password);
      await page.goto('about:blank');
      await page.goto('/?host=admin&tab=quizmasters');
      await expect(row(yes).locator('.admin-badge')).toContainText(t.active);
      await row(yes).locator('details.admin-history > summary').click();
      await expect(trailOf(yes)).toHaveCount(4);
      await expect(trailOf(yes).nth(0)).toContainText(t.password);
      await expect(trailOf(yes).nth(0)).toContainText(t.applicant);
      await expect(trailOf(yes).nth(1)).toContainText(t.approved);
      const shown = await row(yes).locator('details.admin-history').innerText();
      expect(shown).not.toContain(password);
      expect(shown).not.toContain(devToken);
      await contrast(page, '#admin-panel-quizmasters');
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);

      const trail = await historyOf(admin, yes);
      expect(trail.map(entry => entry.action)).toEqual(['password-set', 'approved', 'email-confirmed', 'requested']);
      for (const entry of trail) {
        expect(entry).toMatchObject({ name: yes, requestId });
        expect(Date.parse(entry.occurredUtc)).toBeGreaterThan(Date.now() - 600_000);
        expect(JSON.stringify(entry)).not.toMatch(/@/);
        expect(JSON.stringify(entry)).not.toContain(devToken);
      }
      expect(trail[1].actor).not.toBe('applicant');
      expect((await visitor.get(`/api/host/accounts/${yes}/audit`)).status()).toBe(403);
    } finally { for (const name of [yes, no]) await removeAccount(admin, name); }
  });
}
