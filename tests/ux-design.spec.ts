import { expect, test, type Browser, type Page } from '@playwright/test';

const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const longName = 'Wolfeschlegelsteinhausen';

async function createRoom(page: Page) {
  const response = await page.request.post('/api/rooms', {
    headers: { Authorization: `Bearer ${key}` }, data: { question: 'Wie komt altijd te laat?', seconds: 60 },
  });
  expect(response.status()).toBe(201);
  return await response.json() as { code: string; hostToken: string };
}

async function phone(browser: Browser, language = 'nl') {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
  return { context, page: await context.newPage() };
}

async function join(page: Page, code: string, name: string) {
  await page.goto(`/?room=${code}`);
  await page.getByLabel('Je naam', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
  await expect(page.getByLabel('Je naam', { exact: true })).toHaveCount(0);
}

test('an empty join form reports in the page language, marks the field invalid and focuses it', async ({ browser }) => {
  for (const [language, nameLabel, codeLabel, button, message] of [
    ['nl', 'Je naam', 'Kamercode', 'Meedoen', 'Vul je naam in.'],
    ['en', 'Your name', 'Room code', 'Join', 'Enter your name.'],
    ['es', 'Tu nombre', 'Código de sala', 'Entrar', 'Introduce tu nombre.'],
  ]) {
    const { context, page } = await phone(browser, language);
    try {
      await page.goto('/?room=ABCDEF');
      const name = page.getByLabel(nameLabel, { exact: true });
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(message);
      await expect(name).toBeFocused();
      await expect(name).toHaveAttribute('aria-invalid', 'true');
      await expect(name).toHaveAttribute('aria-describedby', 'join-error');
      await expect(page.getByLabel(codeLabel, { exact: true })).not.toHaveAttribute('aria-invalid', 'true');
    } finally { await context.close(); }
  }
});

test('a refused room code or duplicate name sends focus back to the offending field', async ({ browser }) => {
  const { context, page } = await phone(browser);
  try {
    await page.goto('/?room=ZZZZZZ');
    await page.getByLabel('Je naam', { exact: true }).fill('Noor');
    await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
    await expect(page.getByLabel('Kamercode', { exact: true })).toBeFocused();
    await expect(page.getByLabel('Kamercode', { exact: true })).toHaveAttribute('aria-invalid', 'true');

    const room = await createRoom(page);
    const other = await phone(browser);
    try {
      await join(other.page, room.code, 'Sam');
      await page.goto(`/?room=${room.code}`);
      await page.getByLabel('Je naam', { exact: true }).fill('Sam');
      await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByLabel('Je naam', { exact: true })).toBeFocused();
      await expect(page.getByLabel('Je naam', { exact: true })).toHaveAttribute('aria-describedby', 'join-error');
    } finally { await other.context.close(); }
  } finally { await context.close(); }
});

test('the skip link is the first tab stop on the player and host screens and moves focus into the content', async ({ browser }) => {
  const room = await createRoom((await phone(browser)).page);
  const player = await phone(browser, 'nl');
  const host = await phone(browser, 'es');
  try {
    await join(player.page, room.code, 'Noor');
    await host.context.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token), { code: room.code, token: room.hostToken });
    await host.page.goto(`/?host=${room.code}`);
    for (const [page, name] of [[player.page, 'Naar hoofdinhoud'], [host.page, 'Saltar al contenido principal']] as const) {
      const link = page.getByRole('link', { name });
      await expect(link).toHaveCount(1);
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      expect((await link.boundingBox())!.y).toBeGreaterThanOrEqual(0);
      await page.keyboard.press('Enter');
      await expect(page.locator('#game-content')).toBeFocused();
      await expect(link).not.toBeFocused();
    }
  } finally { await player.context.close(); await host.context.close(); }
});

test('forced colours keep the timer, selected state and focus ring visible', async ({ browser }) => {
  const room = await createRoom((await phone(browser)).page);
  const { context, page } = await phone(browser);
  try {
    await join(page, room.code, 'Noor');
    await page.emulateMedia({ forcedColors: 'active' });
    const styles = await page.evaluate(() => {
      const probe = (css: string, html: string) => {
        const host = document.createElement('div');
        host.innerHTML = html;
        host.setAttribute('style', css);
        document.body.append(host);
        const el = host.firstElementChild as HTMLElement;
        const cs = getComputedStyle(el);
        const result = { outline: cs.outlineStyle, outlineWidth: cs.outlineWidth, border: cs.borderTopStyle, bg: cs.backgroundColor };
        host.remove();
        return result;
      };
      return {
        pressed: probe('', '<button class="answer" aria-pressed="true">A</button>'),
        timer: probe('', '<div class="timer-bar"><i></i></div>'),
        dot: probe('', '<div class="voter-dock"><i class="is-in"></i></div>'),
        seat: probe('', '<div class="seat">X</div>'),
      };
    });
    expect(styles.pressed.outline).toBe('solid');
    expect(styles.pressed.outlineWidth).toBe('3px');
    expect(styles.timer.border).toBe('solid');
    expect(styles.seat.border).toBe('solid');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return [cs.outlineStyle, cs.outlineWidth]; });
    expect(focused).toEqual(['solid', '3px']);
  } finally { await context.close(); }
});

test('reduced motion leaves no running animation on the room screens', async ({ browser }) => {
  const room = await createRoom((await phone(browser)).page);
  const { context, page } = await phone(browser);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await join(page, room.code, 'Noor');
    await page.evaluate(() => {
      const wrap = document.createElement('div');
      wrap.id = 'motion-probe';
      wrap.innerHTML = '<div class="confetti"><i></i></div><div class="podium-step"></div><div class="bar"><div></div></div><div class="stage"></div>';
      document.body.append(wrap);
    });
    await page.waitForTimeout(100);
    const running = await page.evaluate(() => document.getAnimations()
      .filter(animation => animation.playState === 'running' && (Number(animation.effect?.getComputedTiming().activeDuration) || 0) > 1)
      .map(animation => (animation as CSSAnimation).animationName ?? 'transition'));
    expect(running).toEqual([]);
  } finally { await context.close(); }
});

test('the join error sits in the sticky bar above the button, fully in view, on small phones', async ({ browser }) => {
  const room = await createRoom((await phone(browser)).page);
  const first = await phone(browser);
  try {
    await join(first.page, room.code, 'Sam');
    for (const [width, height] of [[320, 568], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
      await context.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
      const page = await context.newPage();
      try {
        await page.goto(`/?room=${room.code}`);
        await page.getByLabel('Je naam', { exact: true }).fill('Sam');
        const button = page.getByRole('button', { name: 'Meedoen', exact: true });
        await button.click();
        const alert = page.getByRole('alert');
        await expect(alert).toBeVisible();
        const [a, b] = [(await alert.boundingBox())!, (await button.boundingBox())!];
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
        expect(b.y + b.height).toBeLessThanOrEqual(height);
        expect(await page.evaluate(() => { const r = document.querySelector('[role=alert]')!.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit?.closest('[role=alert]'); })).toBe(true);
      } finally { await context.close(); }
    }
  } finally { await first.context.close(); }
});

test('a long name at 200% text does not overflow a 360x640 player screen', async ({ browser }) => {
  const room = await createRoom((await phone(browser)).page);
  const { context, page } = await phone(browser);
  try {
    await join(page, room.code, longName);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.getByText(longName).first()).toBeVisible();
    const wide = await page.evaluate(() => [...document.querySelectorAll('main *')]
      .filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(el).position !== 'fixed')
      .map(el => `${el.tagName}.${el.className}`).slice(0, 5));
    expect(wide).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  } finally { await context.close(); }
});
