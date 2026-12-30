import { expect, test, type Locator, type Page } from '@playwright/test';
import { ContrastAudit } from './contrast-helper';
import { layoutProblems } from './layout-helpers';

type Copy = { language: string; hero: string; link: string; label: string; question: string; count: string; headline: string; withGroup: string; host: string; code: string; again: string };
const copy: Copy[] = [
  { language: 'nl', hero: 'Wie kent jullie écht?', link: 'Probeer een ronde', label: 'Oefenronde met fictieve spelers', question: 'Wie zou altijd te laat komen voor het etentje?',
    count: '8 van 8 stemmen binnen (gesimuleerd)', headline: 'Noor krijgt de meeste stemmen', withGroup: 'Met de groep', host: 'Organiseer een avond', code: 'Ik heb een kamercode', again: 'Nog een keer proberen' },
  { language: 'en', hero: 'How well do you really know each other?', link: 'Try a round', label: 'Practice round with fictional players', question: 'Who would always be late for dinner?',
    count: '8 of 8 votes in (simulated)', headline: 'Noor gets the most votes', withGroup: 'With the group', host: 'Host a night', code: 'I have a room code', again: 'Try again' },
  { language: 'es', hero: '¿Cuánto os conocéis de verdad?', link: 'Prueba una ronda', label: 'Ronda de práctica con participantes ficticios', question: '¿Quién llegaría siempre tarde a la cena?',
    count: '8 de 8 votos recibidos (simulado)', headline: 'Noor recibe más votos', withGroup: 'Con el grupo', host: 'Organiza una velada', code: 'Tengo un código de sala', again: 'Probar otra vez' },
];
const [dutch] = copy;

const useLanguage = (page: Page, language: string) => page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
const nextCard = (page: Page, name: string) => page.getByRole('region', { name });

// Only requests made while the practice round is on screen count; the home page it was opened from may still be fetching.
function trackNetwork(page: Page) {
  const requests: string[] = [];
  const sockets: string[] = [];
  page.on('request', request => {
    if (request.frame().url().includes('demo=1')) requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  page.on('websocket', socket => sockets.push(socket.url()));
  return {
    // The Vite dev server keeps its own hot-reload socket open; only the game's /live hub counts.
    sockets: () => sockets.filter(url => new URL(url).pathname.startsWith('/live')),
    api: () => requests.filter(request => /^\w+ \/(api|live)(\/|$)/.test(request)),
    writes: () => requests.filter(request => !request.startsWith('GET ')),
  };
}

const stored = (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));

async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(element => element === document.activeElement)) return;
  }
  throw new Error('The Tab key never reached the target');
}

async function chartVotes(page: Page) {
  const rows = page.getByRole('list', { name: /Stemverdeling|Vote distribution|Distribución de votos/ }).getByRole('listitem');
  return Promise.all((await rows.all()).map(async row => (await row.innerText()).replace(/\s+/g, ' ').trim()));
}

test.describe('the practice round', () => {
  test('opens from the home page and plays through to the reveal', async ({ page }) => {
    await useLanguage(page, 'nl');
    await page.goto('/');
    await page.getByRole('link', { name: dutch.link, exact: true }).click();
    await expect(page).toHaveURL(/\/\?demo=1$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Probeer een ronde' })).toBeVisible();
    await expect(page.getByText(dutch.label)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: dutch.question })).toBeVisible();
    await expect(page.getByText('Nog geen stemmen. Kies eerst een naam.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Noor|Sam|Jip)$/ })).toHaveCount(3);
    await expect(nextCard(page, 'Dit kan ook met jullie eigen vrienden')).toHaveCount(0);

    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByRole('button', { name: /Noor.*Jouw keuze/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^Sam$/ })).toBeDisabled();
    await expect(page.getByText(dutch.count)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeFocused();
    await expect(page.getByText(dutch.withGroup, { exact: true })).toBeVisible();
    await expect(page.getByText('5 van 8 stemmen gingen naar Noor. Jij scoort 1 punt.')).toBeVisible();
    expect(await chartVotes(page)).toEqual([expect.stringMatching(/^Noor.*5$/), expect.stringMatching(/^Sam.*2$/), expect.stringMatching(/^Jip.*1$/)]);
    await expect(page.getByText('Bij een gelijke stand scoren alle winnaars.')).toBeVisible();
    await page.getByText('Wie stemde op wie? (gesimuleerd)').click();
    await expect(page.getByText('Mila → Noor')).toBeVisible();
    await expect(page.getByText('Noor → Sam')).toBeVisible();
    await expect(nextCard(page, 'Dit kan ook met jullie eigen vrienden')).toBeVisible();
  });

  test('a pick outside the largest group scores no point but is explained', async ({ page }) => {
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1&utm_source=audit');
    await page.getByRole('button', { name: 'Sam' }).click();
    await expect(page.getByText('Eigenwijs', { exact: true })).toBeVisible();
    await expect(page.getByText('3 van 8 stemmen gingen naar Sam, de meeste naar Noor. Dit keer geen punt voor jou.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeVisible();
    expect(await chartVotes(page)).toEqual([expect.stringMatching(/^Noor.*4$/), expect.stringMatching(/^Sam.*3$/), expect.stringMatching(/^Jip.*1$/)]);

    await page.getByRole('button', { name: dutch.again }).click();
    await expect(page.getByRole('heading', { level: 2, name: dutch.question })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Jip' })).toBeEnabled();
    await expect(nextCard(page, 'Dit kan ook met jullie eigen vrienden')).toHaveCount(0);
    await page.getByRole('button', { name: 'Jip' }).click();
    await expect(page.getByText('2 van 8 stemmen gingen naar Jip, de meeste naar Noor. Dit keer geen punt voor jou.')).toBeVisible();
  });

  test('the closing card leads to hosting, joining and back home', async ({ page }) => {
    await useLanguage(page, 'nl');
    const card = nextCard(page, 'Dit kan ook met jullie eigen vrienden');
    const finish = async () => {
      await page.goto('/?demo=1');
      await page.getByRole('button', { name: 'Noor' }).click();
      await expect(card).toBeVisible();
    };

    await finish();
    await card.getByRole('link', { name: dutch.host }).click();
    await expect(page).toHaveURL(/\/#organiseer$/);
    await expect(page.getByRole('heading', { level: 1, name: dutch.hero })).toBeVisible();
    await expect(page.locator('#organiseer')).toBeVisible();

    await finish();
    await card.getByRole('link', { name: dutch.code }).click();
    await expect(page).toHaveURL(/\/\?join=1$/);
    await expect(page.locator('input[name="code"]')).toBeVisible();

    await finish();
    await card.getByRole('link', { name: 'Terug naar home' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: dutch.hero })).toBeVisible();
  });

  test('the top bar leads back home before voting', async ({ page }) => {
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1');
    await page.getByRole('link', { name: 'Terug naar home' }).click();
    await expect(page.getByRole('heading', { level: 1, name: dutch.hero })).toBeVisible();
  });

  for (const text of copy) {
    test(`speaks ${text.language}`, async ({ page }) => {
      await useLanguage(page, text.language);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: text.hero })).toBeVisible();
      await page.getByRole('link', { name: text.link, exact: true }).click();
      await expect(page.getByText(text.label)).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: text.question })).toBeVisible();
      await page.getByRole('button', { name: 'Noor' }).click();
      await expect(page.getByText(text.count)).toBeVisible();
      await expect(page.getByRole('heading', { level: 3, name: text.headline })).toBeVisible();
      await expect(page.getByText(text.withGroup, { exact: true })).toBeVisible();
      const next = page.locator('.demo-next');
      await expect(next.getByRole('link', { name: text.host })).toHaveAttribute('href', '/#organiseer');
      await expect(next.getByRole('link', { name: text.code })).toHaveAttribute('href', '/?join=1');
      await expect(next.getByRole('button', { name: text.again })).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    });
  }
});

test.describe('the practice round stays on the device', () => {
  test('makes no API or live connection, stores nothing and is deterministic', async ({ page }) => {
    await useLanguage(page, 'nl');
    const network = trackNetwork(page);
    await page.addInitScript(() => {
      const random = Math.random;
      (window as unknown as { randomCalls: number }).randomCalls = 0;
      Math.random = () => { (window as unknown as { randomCalls: number }).randomCalls++; return random(); };
    });
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: 'Noor' })).toBeVisible();
    const before = await stored(page);
    const randomBefore = await page.evaluate(() => (window as unknown as { randomCalls: number }).randomCalls);

    await page.getByRole('button', { name: 'Jip' }).click();
    await expect(page.getByText(dutch.count)).toBeVisible();
    const first = await chartVotes(page);
    await page.getByRole('button', { name: dutch.again }).click();
    await page.getByRole('button', { name: 'Jip' }).click();
    await expect(page.getByText(dutch.count)).toBeVisible();
    expect(await chartVotes(page)).toEqual(first);

    expect(await stored(page)).toBe(before);
    expect(await page.evaluate(() => (window as unknown as { randomCalls: number }).randomCalls)).toBe(randomBefore);
    expect(network.api()).toEqual([]);
    expect(network.writes()).toEqual([]);
    expect(network.sockets()).toEqual([]);
  });

  test('keeps working offline once loaded', async ({ page, context }) => {
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Sam' }).click();
    await expect(page.getByText(dutch.count)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeVisible();
    await page.getByRole('button', { name: dutch.again }).click();
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByText('5 van 8 stemmen gingen naar Noor. Jij scoort 1 punt.')).toBeVisible();
    await context.setOffline(false);
  });

  test('the home page link needs no request to the app API either', async ({ page }) => {
    await useLanguage(page, 'nl');
    await page.goto('/');
    const network = trackNetwork(page);
    await page.getByRole('link', { name: dutch.link, exact: true }).click();
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByText(dutch.count)).toBeVisible();
    expect(network.api()).toEqual([]);
    expect(network.sockets()).toEqual([]);
  });
});

test.describe('motion', () => {
  test('votes arrive one by one when motion is allowed', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1');
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.locator('.demo-dock')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.demo-dock')).toHaveCount(0);
  });

  test('shows the full result at once and animates nothing with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await useLanguage(page, 'nl');
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('.demo-dock')) (window as unknown as { dockSeen: boolean }).dockSeen = true;
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/?demo=1');
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByText(dutch.count)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeVisible();
    await expect(page.locator('.demo-next')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { dockSeen?: boolean }).dockSeen ?? false)).toBe(false);
    expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  });
});

test.describe('keyboard and small screens', () => {
  test('can be completed with the keyboard alone', async ({ page }) => {
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1');
    await expect(page.getByRole('heading', { level: 2, name: dutch.question })).toBeVisible();

    await tabTo(page, page.getByRole('button', { name: 'Sam' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeFocused({ timeout: 10_000 });
    await expect(page.getByText('Eigenwijs', { exact: true })).toBeVisible();

    await tabTo(page, page.getByRole('button', { name: dutch.again }));
    await page.keyboard.press('Space');
    await expect(page.getByRole('heading', { level: 2, name: dutch.question })).toBeFocused();

    await tabTo(page, page.getByRole('button', { name: 'Noor' }));
    await page.keyboard.press('Space');
    await expect(page.getByText('Met de groep', { exact: true })).toBeVisible({ timeout: 10_000 });
    await tabTo(page, page.getByRole('link', { name: dutch.code }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/\?join=1$/);
  });

  test('fits a 320px phone before and after the vote', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await useLanguage(page, 'nl');
    const audit = new ContrastAudit(info);
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: 'Noor' })).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await audit.check(page, 'practice round question, 320px');
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByRole('heading', { level: 3, name: dutch.headline })).toBeVisible({ timeout: 10_000 });
    expect(await layoutProblems(page)).toEqual([]);
    await audit.check(page, 'practice round result, 320px');
    await audit.finish();
  });

  test('shows the phone and the big screen side by side on a desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await useLanguage(page, 'nl');
    await page.goto('/?demo=1');
    const phone = await page.locator('.demo-phone').boundingBox();
    const screen = await page.locator('.demo-screen').boundingBox();
    expect(phone && screen && phone.x + phone.width <= screen.x + 1 && Math.abs(phone.y - screen.y) < 4).toBe(true);
    expect(await layoutProblems(page)).toEqual([]);
  });
});
