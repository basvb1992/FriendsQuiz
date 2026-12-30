import { expect, test, type Page } from '@playwright/test';

const pages = [
  { path: '/privacy/', nl: 'Privacyverklaring', en: 'Privacy statement', es: 'Declaración de privacidad' },
  { path: '/voorwaarden/', nl: 'Spelregels en voorwaarden', en: 'House rules and terms', es: 'Normas y condiciones' },
  { path: '/contact/', nl: 'Contact en verzoeken', en: 'Contact and requests', es: 'Contacto y solicitudes' },
] as const;
const draft = { nl: 'concept', en: 'draft', es: 'borrador' } as const;

async function open(page: Page, url: string, language: 'nl' | 'en' | 'es') {
  await page.addInitScript(value => { if (!localStorage.getItem('friendsquiz:language')) localStorage.setItem('friendsquiz:language', value); }, language);
    await page.goto(url);
}

for (const language of ['nl', 'en', 'es'] as const) {
  for (const legal of pages) {
    test(`${legal.path} renders in ${language} with landmarks, one h1 and a draft notice`, async ({ page }) => {
      await open(page, legal.path, language);
      await expect(page.getByRole('heading', { level: 1, name: legal[language] })).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('header')).toHaveCount(1);
      await expect(page.locator('footer')).toHaveCount(1);
      expect(await page.locator('h2').count()).toBeGreaterThanOrEqual(3);
      await expect(page.locator('.legal-draft')).toContainText(draft[language], { ignoreCase: true });
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page).toHaveTitle(new RegExp(legal[language]));
    });
  }
}



test('the privacy text names the real retention periods and the absence of trackers', async ({ page }) => {
  await open(page, '/privacy/', 'nl');
  const text = await page.locator('main').innerText();
  for (const fact of ['90 dagen', '7 dagen', 'Azure OpenAI', 'Google Analytics', 'Table Storage']) expect(text).toContain(fact);
});

test('the language switch changes the page and the choice is kept across pages', async ({ page }) => {
  await open(page, '/privacy/', 'nl');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy statement' })).toBeVisible();
  await page.getByRole('link', { name: 'Contact and requests' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Contact and requests' })).toBeVisible();
  await page.getByRole('button', { name: 'Español' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Contacto y solicitudes' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('the legal pages link to each other and back home', async ({ page }) => {
  await open(page, '/privacy/', 'nl');
  const links = page.getByRole('navigation', { name: 'Juridische pagina’s' });
  await expect(links.getByRole('link', { name: 'Privacyverklaring' })).toHaveAttribute('aria-current', 'page');
  await links.getByRole('link', { name: 'Spelregels en voorwaarden' }).click();
  await expect(page).toHaveURL(/\/voorwaarden\/$/);
  await page.locator('.legal-footer').getByRole('link', { name: 'Naar Roundmates' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('header.promo-header')).toBeVisible();
});

test('the home page footer links to the legal pages in every language', async ({ page }) => {
  for (const language of ['nl', 'en', 'es'] as const) {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.goto('/');
    const footer = page.locator('footer.promo-footer');
    for (const legal of pages) await expect(footer.getByRole('link', { name: legal[language] })).toHaveAttribute('href', legal.path);
  }
  await page.getByRole('link', { name: 'Declaración de privacidad' }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
});

for (const [name, url] of [['join', '/?join=1'], ['login', '/?host=dashboard'], ['request', '/?host=dashboard&request=1']] as const) {
  test(`the ${name} screen links to the legal pages`, async ({ page }) => {
    await open(page, url, 'nl');
    const links = page.getByRole('navigation', { name: 'Juridische pagina’s' });
    await expect(links.getByRole('link', { name: 'Privacyverklaring' })).toHaveAttribute('href', '/privacy/');
    await expect(links.getByRole('link', { name: 'Spelregels en voorwaarden' })).toHaveAttribute('href', '/voorwaarden/');
    await expect(links.getByRole('link', { name: 'Contact en verzoeken' })).toHaveAttribute('href', '/contact/');
  });
}

test('the legal pages load nothing from other origins and set no cookie', async ({ page, context }) => {
  const foreign: string[] = [];
  const own = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1').origin;
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== own) foreign.push(request.url());
  });
  for (const legal of pages) {
    await open(page, legal.path, 'nl');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  expect(foreign).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});
