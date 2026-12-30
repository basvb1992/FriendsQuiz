import { expect, test, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { HostAccount } from '../client/src/api';
import { quizTemplatesFor } from '../client/src/quizTemplates';
import { confirmSignup } from './support/account-signup';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';

const copy = {
  nl: { heading: 'Je eerste avond in vier stappen', templates: 'Sjablonen bekijken', tv: 'Open het tv-scherm', start: 'Eerste quiz starten', hide: 'Verberg de quickstart', show: 'Toon de quickstart', checklist: 'Avond-checklist', print: 'Print de checklist' },
  en: { heading: 'Your first evening in four steps', templates: 'Browse templates', tv: 'Open the TV screen', start: 'Start the first quiz', hide: 'Hide the quickstart', show: 'Show the quickstart', checklist: 'Evening checklist', print: 'Print the checklist' },
  es: { heading: 'Tu primera velada en cuatro pasos', templates: 'Ver plantillas', tv: 'Abrir la pantalla de TV', start: 'Empezar el primer concurso', hide: 'Ocultar el inicio rápido', show: 'Mostrar el inicio rápido', checklist: 'Lista para la velada', print: 'Imprimir la lista' },
} as const;

test.describe('quickstart for a brand-new host', () => {
  test.describe.configure({ mode: 'serial' });
  let admin: APIRequestContext;
  let host: APIRequestContext;
  let name: string;
  let quizId = '';

  test.beforeAll(async ({ playwright, baseURL }) => {
    name = `quick-${Math.random().toString(36).slice(2, 8)}`;
    admin = await playwright.request.newContext({ baseURL });
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    host = await playwright.request.newContext({ baseURL });
    const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
    await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: { name, password, message, email: `${name}@example.test` } }));
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  });

  test.afterAll(async () => {
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    const listed = accounts.find(account => account.name === name);
    if (listed?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf }).catch(() => undefined);
    if (listed) await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf }).catch(() => undefined);
    await host.dispose();
    await admin.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.context().addCookies((await host.storageState()).cookies);
  });

  test('shows four steps that lead to real actions, and is dismissable and remembered', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const quickstart = page.locator('#host-quickstart');
    await expect(quickstart.getByRole('heading', { name: copy.nl.heading })).toBeVisible();
    await expect(quickstart.getByRole('listitem').filter({ has: page.locator('strong') })).toHaveCount(4);
    await expect(quickstart.getByRole('link', { name: copy.nl.tv })).toHaveAttribute('href', '/tv');
    await expect(quickstart.getByRole('button', { name: copy.nl.start })).toBeDisabled();

    await quickstart.getByRole('button', { name: copy.nl.templates }).click();
    await expect(page.getByRole('button', { name: 'Gebruik Vriendenavond', exact: true })).toBeVisible();

    const checklist = quickstart.locator('summary', { hasText: copy.nl.checklist });
    await checklist.click();
    await expect(quickstart.getByRole('checkbox')).toHaveCount(6);
    await expect(quickstart.getByRole('button', { name: copy.nl.print })).toBeVisible();
    const box = await quickstart.locator('.evening-checklist').boundingBox();
    expect(box!.height).toBeLessThan(420);

    await quickstart.getByRole('button', { name: copy.nl.hide }).click();
    await expect(quickstart.getByRole('heading', { name: copy.nl.heading })).toHaveCount(0);
    await expect(quickstart.getByRole('button', { name: copy.nl.show })).toBeFocused();
    await page.reload();
    await expect(page.locator('#host-quickstart').getByRole('button', { name: copy.nl.show })).toBeVisible();
    await expect(page.getByRole('heading', { name: copy.nl.heading })).toHaveCount(0);

    await page.locator('#host-quickstart').getByRole('button', { name: copy.nl.show }).click();
    await expect(page.getByRole('heading', { name: copy.nl.heading })).toBeFocused();
    await page.reload();
    await expect(page.getByRole('heading', { name: copy.nl.heading })).toBeVisible();
  });

  test('is keyboard accessible and has no accessibility violations', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const quickstart = page.locator('#host-quickstart');
    await expect(quickstart.getByRole('heading', { name: copy.nl.heading })).toBeVisible();
    await quickstart.getByRole('button', { name: copy.nl.templates }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#quiz-templates summary')).toBeFocused();

    await quickstart.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(quickstart.getByRole('checkbox').first()).toBeVisible();
    await quickstart.getByRole('checkbox').first().focus();
    await page.keyboard.press('Space');
    await expect(quickstart.getByRole('checkbox').first()).toBeChecked();

    await quickstart.getByRole('button', { name: copy.nl.hide }).focus();
    await page.keyboard.press('Enter');
    await expect(quickstart.getByRole('button', { name: copy.nl.show })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: copy.nl.heading })).toBeFocused();

    const results = await new AxeBuilder({ page }).include('#host-quickstart').analyze();
    expect(results.violations).toEqual([]);
  });

  for (const language of ['en', 'es'] as const) {
    test(`is available in ${language}`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
      await page.goto('/?host=dashboard');
      const quickstart = page.locator('#host-quickstart');
      await expect(quickstart.getByRole('heading', { name: copy[language].heading })).toBeVisible();
      await expect(quickstart.getByRole('link', { name: copy[language].tv })).toBeVisible();
      await expect(quickstart.getByRole('button', { name: copy[language].templates })).toBeVisible();
      await expect(quickstart.getByRole('button', { name: copy[language].start })).toBeVisible();
      await quickstart.locator('summary', { hasText: copy[language].checklist }).click();
      await expect(quickstart.getByRole('button', { name: copy[language].print })).toBeVisible();
      await quickstart.getByRole('button', { name: copy[language].hide }).click();
      await expect(quickstart.getByRole('button', { name: copy[language].show })).toBeVisible();
    });
  }

  test('the start step plays the first published quiz and opens the start-up guide', async ({ page }) => {
    const quiz = quizTemplatesFor('nl')[0].create();
    const response = await host.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, draft: false } });
    expect(response.ok()).toBeTruthy();
    quizId = (await response.json() as { id: string }).id;

    await page.goto('/?host=dashboard');
    const start = page.locator('#host-quickstart').getByRole('button', { name: copy.nl.start });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.getByRole('heading', { name: 'Voordat jullie beginnen' })).toBeVisible();
    expect(quizId).not.toBe('');
  });
});
