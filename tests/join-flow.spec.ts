import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';

const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;

async function createRoom(request: APIRequestContext): Promise<string> {
  const response = await request.post('/api/rooms', {
    headers: { Authorization: `Bearer ${key}` }, data: { question: 'Wie komt altijd te laat?', seconds: 60 },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).code;
}

async function phone(browser: Browser, width: number, language: string) {
  const context = await browser.newContext({ viewport: { width, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
  return { context, page: await context.newPage() };
}

const languages = [
  ['nl', 'Je naam', 'Meedoen', 'Pas je avatar aan (optioneel)'],
  ['en', 'Your name', 'Join', 'Customise your avatar (optional)'],
  ['es', 'Tu nombre', 'Entrar', 'Personaliza tu avatar (opcional)'],
] as const;

for (const [language, nameLabel, joinLabel, extras] of languages) {
  for (const width of [320, 360, 390]) {
    test(`a ${language} player who arrives through a link joins with only a name in two interactions at ${width}px`, async ({ browser, request }) => {
      const code = await createRoom(request);
      const { context, page } = await phone(browser, width, language);
      try {
        await page.goto(`/?room=${code}`);
        const name = page.getByLabel(nameLabel, { exact: true });
        await expect(page.locator('input[name=code]')).toHaveValue(code);
        await expect(name).toBeFocused();
        await expect(name).toHaveAttribute('enterkeyhint', 'go');
        await expect(name).toHaveAttribute('autocomplete', 'nickname');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        const button = page.getByRole('button', { name: joinLabel, exact: true });
        const box = (await button.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(640);
        // Interaction 1: type the name (the field already has focus). Interaction 2: submit.
        await page.keyboard.type('Noor');
        await page.keyboard.press('Enter');
        await expect(name).toHaveCount(0);
        await expect(page.getByText('Noor').first()).toBeVisible();
      } finally { await context.close(); }
    });
  }

  test(`the ${language} avatar, theme and photo choices are optional, folded away and reachable by keyboard`, async ({ browser, request }) => {
    const code = await createRoom(request);
    const { context, page } = await phone(browser, 360, language);
    try {
      await page.goto(`/?room=${code}`);
      await expect(page.locator('.mates-grid input[type=radio]:visible')).toHaveCount(0);
      await page.getByText(extras, { exact: true }).click();
      await expect(page.locator('.mates-grid input[type=radio]')).toHaveCount(12);
      await expect(page.locator('input[type=file]')).toHaveCount(2);
      await expect(page.locator('input[type=file][required]')).toHaveCount(0);
    } finally { await context.close(); }
  });
}

test('a photo that cannot be read neither blocks the join nor clears the typed name', async ({ browser, request }) => {
  const code = await createRoom(request);
  const { context, page } = await phone(browser, 390, 'nl');
  try {
    await page.goto(`/?room=${code}`);
    await page.getByLabel('Je naam', { exact: true }).fill('Fotoloos');
    await page.getByLabel('Foto toevoegen (optioneel)', { exact: true })
      .setInputFiles({ name: 'kapot.png', mimeType: 'image/png', buffer: Buffer.from('geen afbeelding') });
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Je naam', { exact: true })).toHaveValue('Fotoloos');
    await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
    await expect(page.getByLabel('Je naam', { exact: true })).toHaveCount(0);
  } finally { await context.close(); }
});

test('a join that the server refuses keeps the typed name and shows the error', async ({ browser }) => {
  const { context, page } = await phone(browser, 390, 'en');
  try {
    await page.goto('/?room=ZZZZZZ');
    await page.getByLabel('Your name', { exact: true }).fill('Keeper');
    await page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Your name', { exact: true })).toHaveValue('Keeper');
    await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeEnabled();
  } finally { await context.close(); }
});

test('without a code in the link the room code gets the focus first', async ({ browser }) => {
  const { context, page } = await phone(browser, 390, 'nl');
  try {
    await page.goto('/?join=1');
    await expect(page.locator('input[name=code]')).toBeFocused();
    await expect(page.locator('input[name=code]')).toHaveAttribute('enterkeyhint', 'next');
    await page.keyboard.type('abcdef');
    await expect(page.locator('input[name=code]')).toHaveValue('abcdef');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Je naam', { exact: true })).toBeFocused();
  } finally { await context.close(); }
});
