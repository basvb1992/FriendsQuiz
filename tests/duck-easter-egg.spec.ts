import { expect, test, type Page } from '@playwright/test';
import type { Phase } from '../client/src/api';

async function mount(page: Page, roomCode = 'DUCK', phase: Phase = 'Lobby') {
  await page.evaluate(async ({ roomCode, phase, moduleUrl }) => {
    const loaded = performance.getEntriesByType('resource').map(entry => entry.name);
    const dependency = (name: string) => {
      const url = loaded.find(entry => new URL(entry).pathname.endsWith(`/deps/${name}.js`));
      if (!url) throw new Error(`Missing Vite dependency: ${name}`);
      return url;
    };
    const [react, dom, component] = await Promise.all([
      import(/* @vite-ignore */ dependency('react')),
      import(/* @vite-ignore */ dependency('react-dom_client')),
      import(/* @vite-ignore */ moduleUrl),
    ]);
    const state = window as unknown as { duckTestRoot?: { render: (node: unknown) => void } };
    if (!state.duckTestRoot) {
      const host = document.createElement('div');
      host.id = 'duck-test';
      document.body.prepend(host);
      state.duckTestRoot = (dom.default ?? dom).createRoot(host);
    }
    state.duckTestRoot!.render((react.default ?? react).createElement(component.DuckEasterEgg, { roomCode, phase }));
  }, { roomCode, phase, moduleUrl: '/src/DuckEasterEgg.tsx' });
}

test('keyboard discovery unlocks a local room badge without affecting the quiz', async ({ page }) => {
  await page.goto('/');
  await mount(page);
  const duck = page.locator('#duck-test');
  const trigger = duck.getByRole('button', { name: 'Ontdek de eend' });
  await expect(duck.getByText('Eendenspotter')).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(duck.getByText('Alleen voor de lol · geen punten')).toBeVisible();
  const quack = duck.getByRole('button', { name: 'Nog een kwak' });
  await quack.focus();
  await page.keyboard.press('Space');
  await expect(duck.getByText('Mijn favoriete antwoord? Brood.')).toBeVisible();
  await quack.click();
  await expect(duck.getByText('Geen punten, wel veren.')).toBeVisible();
  await quack.click();
  await expect(duck.getByText('Eendenspotter')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('friendsquiz:duck:DUCK'))).toBe('1');

  await mount(page, 'OTHER');
  await duck.getByRole('button', { name: 'Ontdek de eend' }).click();
  await expect(duck.getByText('Eendenspotter')).toHaveCount(0);
  await mount(page, 'DUCK');
  await duck.getByRole('button', { name: 'Ontdek de eend' }).click();
  await expect(duck.getByText('Eendenspotter')).toBeVisible();

  await page.reload();
  await mount(page);
  await duck.getByRole('button', { name: 'Ontdek de eend' }).click();
  await expect(duck.getByText('Eendenspotter')).toBeVisible();
});

test('disappears during answer and minigame play and stays closed afterwards', async ({ page }) => {
  await page.goto('/');
  await mount(page);
  const duck = page.locator('#duck-test');
  await duck.getByRole('button', { name: 'Ontdek de eend' }).click();
  for (const phase of ['QuestionActive', 'CollectingAnswers', 'ReviewingAnswers', 'Paused', 'QuestionReady', 'RoundIntroduction', 'VotingClosed', 'ResultsRevealed'] as const) {
    await mount(page, 'DUCK', phase);
    await expect(duck.locator('.duck-egg')).toHaveCount(0);
  }
  await mount(page, 'DUCK', 'Leaderboard');
  await expect(duck.getByRole('button', { name: 'Ontdek de eend' })).toHaveAttribute('aria-expanded', 'false');
  await expect(duck.getByRole('button', { name: 'Nog een kwak' })).toHaveCount(0);
});

test('English, narrow touch screens and reduced motion remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await page.goto('/');
  await mount(page);
  const duck = page.locator('#duck-test');
  const trigger = duck.getByRole('button', { name: 'Discover the duck' });
  const box = await trigger.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await trigger.hover();
  await expect(trigger).toHaveCSS('transform', 'none');
  await expect(trigger).toHaveCSS('transition-duration', '0s');
  await trigger.click();
  await expect(duck.getByText('Just for fun · no points')).toBeVisible();
  await expect(duck.getByRole('button', { name: 'Another quack' })).toBeVisible();
  expect(await duck.evaluate(element => element.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await duck.getByRole('button', { name: 'Close the duck' }).last().click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});
