// Legibility check for the mark: renders it at 16 px and 32 px (light and dark), simulates protanopia, deuteranopia
// and tritanopia (Machado et al. 2009, severity 1.0, applied in linear RGB) on the rendered pixels and reports how well
// the three regions (circle A, circle B, lens) stay apart from each other and from the background.
//
//   node scripts/brand/check-mark.mjs            prints the table and writes the contact sheet PNG
//   node scripts/brand/check-mark.mjs <out.png>  chooses where the sheet is written (default: OS temp folder)
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { colors, darkMark, lightMark, markShapes } from './brand.mjs';

const out = process.argv[2] ?? path.join(os.tmpdir(), 'roundmates-mark-check.png');
const variants = [
  { name: 'light', background: colors.paper, shapes: markShapes(lightMark) },
  { name: 'dark', background: colors.ink, shapes: markShapes(darkMark) },
];
const widths = [16, 32];

const matrices = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:16px;font:13px system-ui;background:#fff;color:#222}
h2{margin:14px 0 6px;font-size:14px}
.row{display:flex;gap:18px;align-items:flex-start;margin-bottom:6px}
figure{margin:0;text-align:center}figcaption{font-size:11px;color:#555}
canvas{image-rendering:pixelated;display:block;border:1px solid #ccc}
</style><div id="sheet"></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
await page.setContent(html);

const rows = await page.evaluate(async ({ variants, widths, matrices }) => {
  const toLinear = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const toSrgb = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
  const simulate = ([r, g, b], m) => {
    const lin = [toLinear(r), toLinear(g), toLinear(b)];
    return m.map(row => toSrgb(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]));
  };
  const luminance = ([r, g, b]) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrast = (p, q) => { const [a, b] = [luminance(p), luminance(q)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  const lab = rgb => {
    const [r, g, b] = rgb.map(toLinear);
    const xyz = [(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883];
    const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    const [fx, fy, fz] = xyz.map(f);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  const deltaE2000 = (c1, c2) => {
    const [L1, a1, b1] = lab(c1), [L2, a2, b2] = lab(c2);
    const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
    const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
    const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
    const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const h = (b, a) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
    const h1p = h(b1, a1p), h2p = h(b2, a2p);
    const dL = L2 - L1, dC = C2p - C1p;
    let dh = h2p - h1p;
    if (C1p * C2p === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dh / 2));
    const Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
    let hm = h1p + h2p;
    if (C1p * C2p === 0) hm = h1p + h2p; else if (Math.abs(h1p - h2p) <= 180) hm /= 2; else hm = (hm + (hm < 360 ? 360 : -360)) / 2;
    const T = 1 - 0.17 * Math.cos(rad(hm - 30)) + 0.24 * Math.cos(rad(2 * hm)) + 0.32 * Math.cos(rad(3 * hm + 6)) - 0.2 * Math.cos(rad(4 * hm - 63));
    const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
    const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
    const Sl = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2);
    const Sc = 1 + 0.045 * Cmp, Sh = 1 + 0.015 * Cmp * T;
    const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
    return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
  };

  const sheet = document.getElementById('sheet');
  const rowsOut = [];
  for (const variant of variants) {
    const title = document.createElement('h2');
    title.textContent = `${variant.name} mark on ${variant.background}`;
    sheet.append(title);
    for (const width of widths) {
      const height = Math.round(width * 40 / 64) + 6;
      const scale = width / 64;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40" width="${width}" height="${width * 40 / 64}">${variant.shapes}</svg>`;
      const image = new Image();
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await image.decode();
      const base = document.createElement('canvas');
      base.width = width; base.height = height;
      const ctx = base.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = variant.background;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 3, width, width * 40 / 64);
      const data = ctx.getImageData(0, 0, width, height);
      const pick = (ux, uy) => { const x = Math.floor(ux * scale), y = Math.floor(uy * scale) + 3; const i = (y * width + x) * 4; return [data.data[i], data.data[i + 1], data.data[i + 2]]; };
      const samples = { A: pick(14, 20), lens: pick(32, 20), B: pick(50, 20), bg: pick(1, 1) };

      const line = document.createElement('div');
      line.className = 'row';
      for (const mode of ['normal', ...Object.keys(matrices)]) {
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const c2 = canvas.getContext('2d');
        const copy = c2.createImageData(width, height);
        for (let i = 0; i < data.data.length; i += 4) {
          const px = mode === 'normal' ? [data.data[i], data.data[i + 1], data.data[i + 2]] : simulate([data.data[i], data.data[i + 1], data.data[i + 2]], matrices[mode]);
          copy.data.set([...px, 255], i);
        }
        c2.putImageData(copy, 0, 0);
        const zoom = document.createElement('canvas');
        zoom.width = width * 8; zoom.height = height * 8;
        const zctx = zoom.getContext('2d');
        zctx.imageSmoothingEnabled = false;
        zctx.drawImage(canvas, 0, 0, zoom.width, zoom.height);
        const figure = document.createElement('figure');
        const small = document.createElement('canvas');
        small.width = width; small.height = height;
        small.getContext('2d').drawImage(canvas, 0, 0);
        small.style.margin = '0 0 6px';
        figure.append(zoom, small, Object.assign(document.createElement('figcaption'), { textContent: `${mode} ${width}px` }));
        line.append(figure);

        const view = mode === 'normal' ? samples : Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, simulate(v, matrices[mode])]));
        const pair = (p, q) => ({ de: deltaE2000(view[p], view[q]), ratio: contrast(view[p], view[q]) });
        rowsOut.push({ variant: variant.name, width, mode, A_lens: pair('A', 'lens'), B_lens: pair('B', 'lens'), A_B: pair('A', 'B'), A_bg: pair('A', 'bg'), B_bg: pair('B', 'bg'), lens_bg: pair('lens', 'bg') });
      }
      sheet.append(line);
    }
  }
  return rowsOut;
}, { variants, widths, matrices });

await page.screenshot({ path: out, fullPage: true });
await browser.close();

// dE2000 below ~10 means two colours are easy to confuse at this size; luminance ratio is the non-hue cue.
const fmt = pair => `${pair.de.toFixed(1).padStart(5)} /${pair.ratio.toFixed(2).padStart(5)}`;
console.log('pair values are "deltaE2000 / luminance ratio" measured on the rendered pixels');
console.log('variant width mode     A|lens         B|lens         A|B            A|bg           B|bg           lens|bg');
for (const row of rows) {
  console.log([row.variant.padEnd(7), String(row.width).padEnd(5), row.mode.padEnd(8), fmt(row.A_lens), fmt(row.B_lens), fmt(row.A_B), fmt(row.A_bg), fmt(row.B_bg), fmt(row.lens_bg)].join('  '));
}
console.log(`contact sheet: ${out}`);
