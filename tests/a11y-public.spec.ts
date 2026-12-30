import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const paths = ['/', '/borrel/', '/privacy/', '/voorwaarden/', '/contact/', '/?demo=1'];
const runs = [
  ...(['light', 'dark'] as const).flatMap(mode => paths.map(path => ({ language: 'nl', mode, path }))),
  ...(['en', 'es'] as const).flatMap(language => (['light', 'dark'] as const).flatMap(mode => ['/', '/borrel/', '/privacy/'].map(path => ({ language, mode, path })))),
];

for (const { language, mode, path } of runs) {
  test(`public page ${path} has no serious accessibility violations in ${language} ${mode}`, async ({ page }) => {
    await page.addInitScript(({ language, mode }) => {
      localStorage.setItem('friendsquiz:language', language);
      localStorage.setItem('roundmates:color-mode', mode);
    }, { language, mode });
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map(animation => animation.finished.catch(() => undefined))));
    const { violations } = await new AxeBuilder({ page })    .analyze();
    const blocking = violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
          .map(v => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
    expect(blocking).toEqual([]);
  });
}

test('public pages keep a visible keyboard focus indicator and honour reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
  for (const path of ['/', '/privacy/']) {
    await page.goto(path);
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element);
      return { tag: document.activeElement?.tagName, width: parseFloat(style.outlineWidth), style: style.outlineStyle, shadow: style.boxShadow };
    });
    expect(outline.tag).not.toBe('BODY');
    expect((outline.style !== 'none' && outline.width > 0) || outline.shadow !== 'none').toBe(true);
  }
});
