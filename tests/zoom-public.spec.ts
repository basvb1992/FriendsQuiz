import { expect, test, type Page } from '@playwright/test';

// WCAG 1.4.4 / 1.4.10: 1280x720 at 200% zoom is a 640x360 CSS px viewport; 320 CSS px wide is the reflow limit (400% zoom).
const viewports = [
  { name: '200% zoom', width: 640, height: 360 },
  { name: '320 CSS px reflow', width: 320, height: 640 },
];
const paths = ['/', '/en/', '/es/', '/borrel/', '/privacy/', '/voorwaarden/', '/contact/', '/?demo=1'];

async function settle(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .map(animation => animation.finished.catch(() => undefined))));
}

for (const viewport of viewports) {
  for (const path of paths) {
    test(`${path} reflows without horizontal scrolling at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
      await page.goto(path);
      await settle(page);

      const overflow = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const wide = [...document.querySelectorAll<HTMLElement>('body *')]
          .filter(element => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            if (rect.width === 0 || style.position === 'fixed' || style.visibility === 'hidden' || element.closest('.promo-trap, .hp-field, .sr-only')) return false;
            // Content in a deliberately scrolling or clipping ancestor does not widen the page.
            for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
              const overflowX = getComputedStyle(parent).overflowX;
              if (overflowX !== 'visible') return false;
            }
            return rect.right > width + 1 || rect.left < -1;
          })
          .slice(0, 5)
          .map(element => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 40)}`);
        return { scrollWidth: document.documentElement.scrollWidth, width, wide };
      });
      expect(overflow.scrollWidth, `wide elements: ${overflow.wide.join(', ')}`).toBeLessThanOrEqual(overflow.width);
      expect(overflow.wide).toEqual([]);
    });
  }

  test(`the homepage keeps its navigation and call to action reachable at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
    await page.goto('/');
    await settle(page);

    const cta = page.locator('#hero a.promo-primary');
    await cta.scrollIntoViewIfNeeded();
    await expect(cta).toBeVisible();
    const box = await cta.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
    expect(box!.width).toBeGreaterThan(40);

    const links = page.locator('header a:visible, header button:visible, nav a:visible, nav button:visible');
    expect(await links.count()).toBeGreaterThan(0);
    for (const link of await links.all()) {
      const rect = await link.boundingBox();
      expect(rect, 'navigation control has a box').not.toBeNull();
      expect(rect!.x).toBeGreaterThanOrEqual(-1);
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width + 1);
    }
  });

  test(`keyboard focus stays visible and unclipped on public pages at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
    for (const path of ['/', '/privacy/']) {
      await page.goto(path);
      await settle(page);
      for (let step = 0; step < 6; step++) {
        await page.keyboard.press('Tab');
        const focus = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement;
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return {
            tag: element.tagName,
            outlined: (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none',
            inView: rect.right > 0 && rect.left < document.documentElement.clientWidth && rect.bottom > 0 && rect.top < innerHeight,
          };
        });
        expect(focus.tag).not.toBe('BODY');
        expect(focus.outlined, `${path} tab ${step + 1}`).toBe(true);
        expect(focus.inView, `${path} tab ${step + 1} scrolled into view`).toBe(true);
      }
    }
  });
}
