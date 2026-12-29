import type { Page } from '@playwright/test';

export type LayoutOptions = { taps?: boolean; sticky?: boolean; scroll?: boolean };

// Reports layout defects a player or quizmaster would notice on a small screen. An empty array means the page fits.
export function layoutProblems(page: Page, { taps = true, sticky = true, scroll = false }: LayoutOptions = {}) {
  return page.evaluate(({ taps, sticky, scroll }) => {
    const words = (heading: Element) => {
      const broken: string[] = [];
      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        // Very long words, such as a player's chosen name, may have to wrap.
        for (const match of node.textContent!.matchAll(/\p{L}{2,18}(?!\p{L})/gu)) {
          if (/\p{L}/u.test(node.textContent![match.index - 1] ?? '')) continue;
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          if (new Set([...range.getClientRects()].map(box => Math.round(box.top))).size > 1) broken.push(match[0]);
        }
      }
      return broken;
    };
    const problems: string[] = [];
    const width = innerWidth;
    const height = innerHeight;
    const label = (element: Element) => `${element.tagName.toLowerCase()} "${((element as HTMLElement).innerText ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
    const ignored = (element: Element) => element.closest('.hp-field, .promo-trap, .sr-only, [inert]') !== null;
    const scrollingStrip = (element: Element) => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowX;
        if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) return true;
      }
      return false;
    };
    const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button]')]
      .filter(element => !ignored(element) && element.checkVisibility());

    if (document.documentElement.scrollWidth > width) problems.push(`page is ${document.documentElement.scrollWidth}px wide in a ${width}px viewport`);
    for (const heading of document.querySelectorAll('h1, h2, h3')) {
      if (ignored(heading) || !heading.checkVisibility()) continue;
      for (const word of words(heading)) problems.push(`"${word}" breaks mid-word in ${label(heading)}`);
    }
    for (const element of controls) {
      const box = element.getBoundingClientRect();
      if (box.width < 4 || box.height < 4 || scrollingStrip(element)) continue;
      if (box.left < -1 || box.right > width + 1) problems.push(`${label(element)} spans ${Math.round(box.left)}-${Math.round(box.right)} of ${width}`);
    }

    if (taps) {
      for (const element of controls) {
        const box = element.getBoundingClientRect();
        const inline = element.tagName === 'A' && element.closest('p, li, dd, label, small, footer') !== null;
        const field = element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio');
        const target = field ? (element.closest('label') ?? element).getBoundingClientRect() : box;
        if (inline || box.width === 0 || box.height === 0 || scrollingStrip(element)) continue;
        if (target.width < 24 || target.height < 24) problems.push(`${label(element)} is only ${Math.round(target.width)}x${Math.round(target.height)}px to tap`);
      }
    }

    if (sticky) {
      const findBars = () => [...document.querySelectorAll('body *')].filter(element => {
        const style = getComputedStyle(element);
        if (style.position !== 'fixed' && style.position !== 'sticky') return false;
        const box = element.getBoundingClientRect();
        return element.checkVisibility() && box.width >= width * 0.5 && box.height > 20 && box.bottom >= height - 2 && box.top > 0;
      });
      const bars = findBars();
      if (bars.length) {
        const top = Math.min(...bars.map(bar => bar.getBoundingClientRect().top));
        if ((height - top) / height > 0.4) problems.push(`the bottom bar covers ${Math.round(((height - top) / height) * 100)}% of a ${height}px viewport`);
      }
      if (scroll && bars.length) {
        // Sticky bars release at the end of their container, so look at what is pinned once the page is fully scrolled.
        const before = scrollY;
        scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        const pinned = findBars();
        if (pinned.length) {
          const top = Math.min(...pinned.map(bar => bar.getBoundingClientRect().top));
          for (const element of controls) {
            if (pinned.some(candidate => candidate.contains(element))) continue;
            const box = element.getBoundingClientRect();
            if (box.height > 0 && box.bottom > top + 2 && box.top < height) problems.push(`${label(element)} stays behind the bottom bar (${label(pinned[0])}) at the end of the page`);
          }
        }
        scrollTo({ top: before, behavior: 'instant' });
      }
    }
    return problems;
  }, { taps, sticky, scroll });
}
