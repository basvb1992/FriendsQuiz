import { expect, test } from '@playwright/test';

const copy = {
  nl: { rule: 'de keuze met de meeste stemmen scoort', beta: 'Bèta: aanvragen worden handmatig beoordeeld.', contact: 'Contact:', host: 'Organiseer een avond' },
  en: { rule: 'the choice with the most votes scores', beta: 'Beta: requests are reviewed by hand.', contact: 'Contact:', host: 'Host a night' },
  es: { rule: 'puntúa la opción con más votos', beta: 'Beta: las solicitudes se revisan manualmente.', contact: 'Contacto:', host: 'Organiza una velada' },
} as const;

for (const [language, text] of Object.entries(copy)) {
  test(`the homepage states the rule, the beta status and a contact route in ${language}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.goto('/?utm_source=audit&utm_medium=test');
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(page.locator('#meerderheidsregel')).toContainText(text.rule);
    await expect(page.locator('#beta-status')).toContainText(text.beta);
    await expect(page.locator('#beta')).toContainText(text.contact);
    await expect(page.locator('#deelnemers')).toBeAttached();

    const hero = page.locator('#hero');
    await expect(hero.locator('a.promo-primary')).toHaveCount(1);
    await expect(hero.locator('a.promo-primary')).toHaveText(text.host);
    await expect(hero.locator('a[href="/?demo=1"]')).toHaveCount(1);

    const body = (await page.locator('#hero, #zo-werkt-het, #gelegenheden, #beta, #organiseer').allInnerTexts()).join(' ').toLowerCase();
    expect(body).not.toMatch(/gratis|\bfree\b|gratuito|€|\beuros?\b|prijs|pricing|precio|\bprice\b/);
    expect(body).not.toContain('direct hosten');
  });
}

test('the page loads no tracking scripts', async ({ page }) => {
  await page.goto('/?utm_source=audit');
  await expect(page.locator('#hero-title')).toBeVisible();
  const sources = await page.locator('script[src]').evaluateAll(nodes => nodes.map(node => (node as HTMLScriptElement).src));
  expect(sources.filter(src => /googletagmanager|google-analytics|facebook|doubleclick|clarity\.ms/.test(src))).toEqual([]);
});
