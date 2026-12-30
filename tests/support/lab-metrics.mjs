// Records lab numbers for the public pages (not a gate): LCP, CLS, FCP, load and transfer size on a throttled Chromium.
//   npm run build && node tests/support/lab-metrics.mjs   (serves client/dist itself; set LAB_URL to measure another origin)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
const paths = ['/', '/borrel/', '/privacy/', '/voorwaarden/', '/contact/'];

let origin = process.env.LAB_URL;
let server;
if (!origin) {
  server = createServer(async (request, response) => {
    let path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(dist, path));
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch { response.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}

const browser = await chromium.launch();
console.log('page            FCP ms   LCP ms    CLS   load ms  transfer KiB');
for (const path of paths) {
  const runs = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 2.625, isMobile: true });
    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript(() => {
      window.__lab = { lcp: 0, cls: 0 };
      new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__lab.lcp = entry.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__lab.cls += entry.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto(origin + path, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    runs.push(await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const transfer = [navigation, ...performance.getEntriesByType('resource')].reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
      return { fcp, lcp: window.__lab.lcp, cls: window.__lab.cls, load: navigation.loadEventEnd, transfer };
    }));
    await context.close();
  }
  const median = key => runs.map(run => run[key]).sort((a, b) => a - b)[1];
  console.log(`${path.padEnd(15)} ${String(Math.round(median('fcp'))).padStart(6)} ${String(Math.round(median('lcp'))).padStart(8)} ${median('cls').toFixed(3).padStart(6)} ${String(Math.round(median('load'))).padStart(8)} ${(median('transfer') / 1024).toFixed(1).padStart(10)}`);
}
await browser.close();
server?.close();
