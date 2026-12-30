import { expect, test, type Page } from '@playwright/test';

const heading: Record<string, string> = {
  nl: 'Wie kent jullie écht?',
  en: 'How well do you really know each other?',
  es: '¿Cuánto os conocéis de verdad?',
};

async function openPromotion(page: Page, url: string, language = 'nl') {
  await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: heading[language] })).toBeVisible();
  await expect(page.locator('#deelnemers')).toBeAttached();
  await expect(page.locator('input[name="code"]')).toHaveCount(0);
}

test.describe('campaign links keep showing the public page', () => {
  const campaigns = [
    '/?utm_source=audit',
    '/?utm_source=linkedin&utm_medium=social&utm_campaign=beta&utm_content=a',
    '/?fbclid=IwAR123',
    '/?gclid=abc&msclkid=def',
    '/?ref=vriend&source=whatsapp',
    '/?utm_source=audit#deelnemers',
  ];
  for (const url of campaigns) {
    test(`shows the public page for ${url}`, async ({ page }) => {
      await openPromotion(page, url);
    });
  }

  for (const language of ['en', 'es']) {
    test(`shows the public page in ${language} for a utm link`, async ({ page }) => {
      await openPromotion(page, '/?utm_source=share&utm_medium=chat', language);
    });
  }

  test('an unknown empty parameter does not open the player form', async ({ page }) => {
    await openPromotion(page, '/?room=&utm_source=x');
  });
});

test.describe('functional parameters still win over campaign parameters', () => {
  test('a room code with utm parameters opens the join form with that code', async ({ page }) => {
    await page.goto('/?room=ABCDEF&utm_source=whatsapp');
    await expect(page.locator('input[name="code"]')).toHaveValue('ABCDEF');
  });

  test('join=1 with utm parameters opens the join form', async ({ page }) => {
    await page.goto('/?join=1&utm_campaign=beta');
    await expect(page.locator('input[name="code"]')).toBeVisible();
  });

  test('the host dashboard route still resolves with campaign parameters', async ({ page }) => {
    await page.goto('/?host=dashboard&utm_source=mail');
    await expect(page.getByRole('heading', { level: 1, name: heading.nl })).toHaveCount(0);
    await expect(page.locator('main')).toBeVisible();
  });
});
