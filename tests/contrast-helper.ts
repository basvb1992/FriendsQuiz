import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

type Finding = {
  state: string;
  selector: string;
  text: string;
  foreground?: string;
  background?: string;
  ratio?: number;
  expected?: string;
  reason?: string;
  source: 'axe' | 'visible-text' | 'pixels';
  layers?: string[];
};

export class ContrastAudit {
  readonly failures: Finding[] = [];
  readonly incomplete: Finding[] = [];
  readonly states: string[] = [];
  readonly pixelChecks: Finding[] = [];
  private reported = new Set<string>();

  constructor(private readonly info: TestInfo) {}

  async check(page: Page, state: string) {
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => {
      // Content inside a closed <details> is styled lazily: a pending colour transition only starts once its style is read.
      for (const element of document.querySelectorAll('body *')) getComputedStyle(element).backgroundColor;
      return document.getAnimations().filter(animation => {
        const timing = animation.effect?.getComputedTiming();
        return animation.playState === 'running' && timing && Number.isFinite(timing.endTime);
      }).length;
    }), { message: `${state}: finite entrance/fade animations must finish`, timeout: 15_000 }).toBe(0);
    const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    this.states.push(state);
    for (const [kind, results] of [['failures', result.violations], ['incomplete', result.incomplete]] as const) {
      for (const violation of results) for (const node of violation.nodes) {
        const checks = [...node.any, ...node.all, ...node.none];
        const data = checks.find(check => check.data?.fgColor || check.data?.contrastRatio != null)?.data;
        this[kind].push({
          state, selector: node.target.join(' > '), text: node.html,
          foreground: data?.fgColor, background: data?.bgColor, ratio: data?.contrastRatio,
          expected: data?.expectedContrastRatio,
          reason: node.failureSummary ?? checks.map(check => check.message).join('; '), source: 'axe',
        });
      }
    }
    // Solid-color checks also cover off-viewport text that axe reports as overlapped,
    // and user-visible disabled/aria-hidden answers, picks and tile labels.
    const visible = await page.evaluate(() => {
      type Color = [number, number, number, number];
      const swatch = document.createElement('canvas');
      swatch.width = 1; swatch.height = 1;
      const swatchContext = swatch.getContext('2d', { willReadFrequently: true })!;
      const parse = (value: string): Color | null => {
        const match = value.match(/^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\)$/);
        if (match) return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] ?? 1)];
        if (!CSS.supports('color', value)) return null;
        // Chromium preserves color(srgb ...) for color-mix; let its own color
        // parser normalize solid CSS colors without flattening background images.
        swatchContext.clearRect(0, 0, 1, 1);
        swatchContext.fillStyle = value;
        swatchContext.fillRect(0, 0, 1, 1);
        const pixel = swatchContext.getImageData(0, 0, 1, 1).data;
        return [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
      };
      const blend = (front: Color, back: Color): Color => [
        ...front.slice(0, 3).map((channel, index) => channel * front[3] + back[index] * (1 - front[3])), 1,
      ] as Color;
      const hex = (color: Color) => '#' + color.slice(0, 3).map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
      const luminance = (color: Color) => color.slice(0, 3).map(value => {
        const channel = value / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
      const selector = (node: HTMLElement) => {
        const parts: string[] = [];
        for (let element: HTMLElement | null = node; element && element !== document.body; element = element.parentElement) {
          if (element.id) { parts.unshift(`#${CSS.escape(element.id)}`); break; }
          let part = element.tagName.toLowerCase() + [...element.classList].map(name => `.${CSS.escape(name)}`).join('');
          const siblings = element.parentElement ? [...element.parentElement.children].filter(item => item.tagName === element!.tagName) : [];
          if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(element) + 1})`;
          parts.unshift(part);
        }
        return parts.join(' > ');
      };
      const findings: Array<{
        selector: string; text: string; foreground?: string; background?: string; ratio?: number;
        expected?: string; reason?: string; layers: string[]; incomplete: boolean;
      }> = [];
      for (const element of document.querySelectorAll<HTMLElement>('body *')) {
        if (!(element instanceof HTMLElement)) continue;
        const text = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
          .map(node => node.textContent).join(' ').trim();
        if (!/[\p{L}\p{N}]/u.test(text)) continue;
        const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
        if (!rect.width || !rect.height || style.visibility !== 'visible' ||
          style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') continue;
        const chain: HTMLElement[] = [];
        for (let node: HTMLElement | null = element; node; node = node.parentElement) chain.unshift(node);
        let background: Color = [255, 255, 255, 1];
        const before: Color[] = [], layers: string[] = [];
        let complex = false;
        for (const node of chain) {
          const css = getComputedStyle(node), color = parse(css.backgroundColor);
          before.push(background);
          if (color) {
            if (color[3] === 1) { complex = false; layers.length = 0; }
            background = blend(color, background);
          } else complex = true;
          if (css.backgroundImage !== 'none') { complex = true; layers.push(css.backgroundImage); }
          if (css.mixBlendMode !== 'normal' || css.filter !== 'none' || css.backdropFilter !== 'none') {
            complex = true; layers.push(`${css.mixBlendMode}; ${css.filter}; ${css.backdropFilter}`);
          }
        }
        const color = parse(style.color);
        if (!color || style.textShadow !== 'none') {
          complex = true; layers.push(`color=${style.color}; text-shadow=${style.textShadow}`);
        }
        let foreground = color ? blend(color, background) : background;
        for (let index = chain.length - 1; index >= 0; index--) {
          const opacity = Number(getComputedStyle(chain[index]).opacity);
          foreground = blend([...foreground.slice(0, 3), opacity] as Color, before[index]);
          background = blend([...background.slice(0, 3), opacity] as Color, before[index]);
        }
        const fg = luminance(foreground), bg = luminance(background);
        const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
        const large = parseFloat(style.fontSize) >= 24 || parseFloat(style.fontSize) >= 18.667 && Number(style.fontWeight) >= 700;
        const expected = large ? 3 : 4.5;
        if (complex || ratio < expected) findings.push({
          selector: selector(element), text, foreground: hex(foreground), background: hex(background),
          ratio: complex ? undefined : Number(ratio.toFixed(3)), expected: `${expected}:1`,
          reason: complex ? 'Complex background/shadow: numerical solid-color result is not conclusive.' : 'Rendered text must remain readable, including selected/disabled answers and off-viewport text.',
          layers, incomplete: complex,
        });
      }
      return findings;
    });
    for (const { incomplete, ...finding } of visible) {
      this[incomplete ? 'incomplete' : 'failures'].push({ state, ...finding, source: 'visible-text' });
    }
    // axe cannot determine text contrast over gradients. Sample the actual rendered
    // background with only the target text hidden, restoring its original inline style.
    for (const element of await page.locator('.spotlight p, .answer-bubbles .answer-name, .answer-bubbles .answer-picked').all()) {
      if (!await element.isVisible()) continue;
      const details = await element.evaluate(node => {
        const style = getComputedStyle(node);
        const range = document.createRange();
        range.selectNodeContents(node);
        const bounds = node.getBoundingClientRect();
        let opacity = 1;
        for (let parent: Element | null = node; parent; parent = parent.parentElement) opacity *= Number(getComputedStyle(parent).opacity);
        return {
          inline: node.getAttribute('style'), foreground: style.color, text: node.textContent ?? '',
          fontSize: parseFloat(style.fontSize), bold: Number(style.fontWeight) >= 700, opacity,
          bounds: { x: bounds.x + scrollX, y: bounds.y + scrollY, width: bounds.width, height: bounds.height },
          textBounds: [...range.getClientRects()].map(rect => ({
            x: rect.x - bounds.x, y: rect.y - bounds.y, width: rect.width, height: rect.height,
          })),
        };
      });
      if (!/[\p{L}\p{N}]/u.test(details.text)) continue;
      let png: Buffer, black: Buffer, white: Buffer;
      try {
        await element.evaluate(node => {
          const target = node as HTMLElement;
          target.style.setProperty('color', 'transparent', 'important');
          target.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
          target.style.setProperty('text-shadow', 'none', 'important');
        });
        png = await page.screenshot({ fullPage: true, clip: details.bounds, animations: 'disabled' });
        for (const color of ['#000000', '#ffffff']) {
          await element.evaluate((node, value) => {
            const target = node as HTMLElement;
            target.style.setProperty('color', value, 'important');
            target.style.setProperty('-webkit-text-fill-color', value, 'important');
          }, color);
          const mask = await page.screenshot({ fullPage: true, clip: details.bounds, animations: 'disabled' });
          if (color === '#000000') black = mask; else white = mask;
        }
      } finally {
        await element.evaluate((node, inline) => {
          if (inline === null) node.removeAttribute('style'); else node.setAttribute('style', inline);
        }, details.inline);
      }
      const measured = await page.evaluate(async ({ image, black, white, foreground, opacity, bounds, textBounds }) => {
        const decode = async (png: string) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${png}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width; canvas.height = picture.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(picture, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height);
        };
        const [backgroundImage, blackImage, whiteImage] = await Promise.all([decode(image), decode(black), decode(white)]);
        if (backgroundImage.width !== blackImage.width || backgroundImage.height !== blackImage.height ||
          backgroundImage.width !== whiteImage.width || backgroundImage.height !== whiteImage.height)
          throw new Error('Contrast screenshots changed dimensions; the glyph mask cannot be compared.');
        const pixels = backgroundImage.data, blackPixels = blackImage.data, whitePixels = whiteImage.data;
        const scaleX = backgroundImage.width / bounds.width, scaleY = backgroundImage.height / bounds.height;
        const channels = foreground.match(/[\d.]+/g)!.map(Number);
        const alpha = (channels[3] ?? 1) * opacity;
        const luminance = (values: number[]) => values.map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
        let minimum = Infinity, background = '', samples = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          const x = (index / 4 % backgroundImage.width + .5) / scaleX;
          const y = (Math.floor(index / 4 / backgroundImage.width) + .5) / scaleY;
          // Curved border antialiasing can change between screenshots. Only DOM
          // text line boxes contain glyphs, not the empty corners of wrapped labels.
          if (!textBounds.some(rect => x >= rect.x && x <= rect.x + rect.width &&
            y >= rect.y && y <= rect.y + rect.height)) continue;
          // Black/white text creates a glyph mask independent of the original
          // contrast, excluding the curved bubble borders and surrounding artwork.
          if (Math.max(...[0, 1, 2].map(channel => Math.abs(whitePixels[index + channel] - blackPixels[index + channel]))) < 32) continue;
          samples++;
          const bg = [pixels[index], pixels[index + 1], pixels[index + 2]];
          const fg = bg.map((channel, offset) => channels[offset] * alpha + channel * (1 - alpha));
          const a = luminance(fg), b = luminance(bg);
          const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
          if (ratio < minimum) {
            minimum = ratio;
            background = '#' + bg.map(value => value.toString(16).padStart(2, '0')).join('');
          }
        }
        return { ratio: samples ? minimum : undefined, background, samples };
      }, { image: png.toString('base64'), black: black!.toString('base64'), white: white!.toString('base64'), foreground: details.foreground,
        opacity: details.opacity, bounds: details.bounds, textBounds: details.textBounds });
      const expected = details.fontSize >= 24 || details.fontSize >= 18.667 && details.bold ? 3 : 4.5;
      const finding: Finding = {
        state, selector: await element.evaluate(node => {
          const owner = node.closest('.answer, .spotlight');
          const siblings = owner?.parentElement ? [...owner.parentElement.children] : [];
          return `${owner?.className ?? ''}:nth-child(${owner ? siblings.indexOf(owner) + 1 : 1}) ${node.className ? '.' + node.className.toString().trim().replace(/\s+/g, '.') : node.tagName.toLowerCase()}`;
        }), text: details.text, foreground: details.foreground, ...measured,
        expected: `${expected}:1`, source: 'pixels',
        reason: `Minimum contrast against actual rendered background pixels under a ${measured.samples}-pixel glyph mask; original inline style restored.`,
      };
      this.pixelChecks.push(finding);
      if (measured.ratio === undefined) {
        this.incomplete.push(finding);
        await this.info.attach('contrast-incomplete-screen', { body: await page.screenshot(), contentType: 'image/png' });
        await this.info.attach('contrast-incomplete-bounds', { body: JSON.stringify(details), contentType: 'application/json' });
      }
      else if (measured.ratio < expected) {
        this.failures.push(finding);
        for (const [name, body] of [['background', png], ['black-mask', black!], ['white-mask', white!]] as const)
          await this.info.attach(`contrast-failure-${name}`, { body, contentType: 'image/png' });
        await this.info.attach('contrast-failure-screen', { body: await page.screenshot(), contentType: 'image/png' });
        await this.info.attach('contrast-failure-geometry', {
          body: JSON.stringify(await element.evaluate(node => {
            const owner = node.closest('.answer, .spotlight')!;
            const values = (target: Element) => {
              const css = getComputedStyle(target);
              return { rect: target.getBoundingClientRect().toJSON(), color: css.color, background: css.background,
                padding: css.padding, font: css.font, lineHeight: css.lineHeight, maxInlineSize: css.maxInlineSize,
                minHeight: css.minHeight, scale: css.scale, borderRadius: css.borderRadius };
            };
            return { text: node.textContent, target: values(node), owner: values(owner) };
          }), null, 2), contentType: 'application/json',
        });
      }
    }
    for (const finding of this.failures.filter(item => item.state === state)) {
      const key = `${finding.selector}|${finding.foreground}|${finding.background}`;
      if (!this.reported.has(key)) {
        console.log(`CONTRAST ${state}: ${finding.selector} fg=${finding.foreground} bg=${finding.background} ratio=${finding.ratio}:1 required=${finding.expected} text=${finding.text.slice(0, 140)}`);
        this.reported.add(key);
      }
    }
  }

  async finish() {
    await this.info.attach('text-contrast-results', {
      body: JSON.stringify({
        states: this.states, failures: this.failures, incomplete: this.incomplete, pixelChecks: this.pixelChecks,
        notes: [
          'Only color-contrast is run. No application text or selectors are excluded.',
          'Supplemental solid-color checks cover all rendered text, including disabled answers, aria-hidden text and off-viewport text that axe reports as overlapped.',
          'Gradients/images/shadows are reported as inconclusive; bubble names, selection markers and spotlight captions also receive screenshot-based numerical checks.',
        ],
      }, null, 2), contentType: 'application/json',
    });
    console.log(`CONTRAST COVERAGE: ${this.states.length} states; ${this.failures.length} failing text nodes; ${this.incomplete.length} inconclusive nodes.`);
    expect(this.failures, this.failures.slice(0, 30).map(item =>
      `${item.state}: ${item.selector}; fg=${item.foreground} bg=${item.background} ${item.ratio}:1 < ${item.expected}; ${item.text.slice(0, 100)}`
    ).join('\n')).toEqual([]);
  }
}
