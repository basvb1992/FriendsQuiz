import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
// "data:image/jpeg;base64," and "data:image/webp;base64," are both 23 characters; the server accepts 3072 more.
const avatarLimit = 23 + 3072;
const memoryLimit = 23 + 32_768;

async function createRoom(request: APIRequestContext): Promise<string> {
  const response = await request.post('/api/rooms', {
    headers: { Authorization: `Bearer ${key}` }, data: { question: 'Wie heeft de mooiste foto?', seconds: 60 },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).code;
}

// Safari encodes canvas JPEGs with a large embedded color profile and cannot encode WebP; that alone made every profile photo too big.
async function phone(browser: Browser, language?: string, profile = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  if (language) await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
  if (profile) await context.addInitScript(() => {
    const encode = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (type?: string, quality?: number) {
      if (type === 'image/webp') return encode.call(this);
      const url = encode.call(this, type, quality);
      if (!url.startsWith('data:image/jpeg;base64,')) return url;
      const jpeg = Uint8Array.from(atob(url.slice(23)), character => character.charCodeAt(0));
      const segment = new Uint8Array(4 + 12 + 2 + 3000);
      segment.set([0xff, 0xe2, (segment.length - 2) >> 8, (segment.length - 2) & 255, ...new TextEncoder().encode('ICC_PROFILE\0'), 1, 1]);
      const bytes = [...jpeg.subarray(0, 2), ...segment, ...jpeg.subarray(2)];
      return 'data:image/jpeg;base64,' + btoa(bytes.map(byte => String.fromCharCode(byte)).join(''));
    };
  });
  return { context, page: await context.newPage() };
}

// A noise cell is the size in pixels of one random colour; one cell per pixel of the finished picture is the worst case to compress.
// A scene is a busy picture of coloured shapes from tiny to huge with fine grain on top, so detail survives at every size.
type Picture = { width: number; height: number; quality: number; draw: 'noise' | 'scene' | 'halves'; cell?: number };

// Browsers have no JPEG encoder for scripts apart from the canvas, so the test photos are drawn and encoded in the page.
async function picture(page: Page, options: Picture): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ width, height, quality, draw, cell = 1 }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    let seed = 123456789;
    const next = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
    const grainOver = (amount: number) => {
      const grain = context.getImageData(0, 0, width, height);
      for (let index = 0; index < grain.data.length; index += 4) {
        const value = next();
        for (let channel = 0; channel < 3; channel++) grain.data[index + channel] += ((value >>> (channel * 8)) & 255) % (amount * 2 + 1) - amount;
      }
      context.putImageData(grain, 0, 0);
    };
    if (draw === 'noise') {
      const columns = Math.ceil(width / cell), rows = Math.ceil(height / cell);
      const small = document.createElement('canvas');
      small.width = columns;
      small.height = rows;
      const smallContext = small.getContext('2d')!;
      const image = smallContext.createImageData(columns, rows);
      for (let index = 0; index < image.data.length; index += 4) {
        const value = next();
        image.data[index] = value & 255; image.data[index + 1] = (value >>> 8) & 255; image.data[index + 2] = (value >>> 16) & 255; image.data[index + 3] = 255;
      }
      smallContext.putImageData(image, 0, 0);
      context.imageSmoothingEnabled = false;
      context.drawImage(small, 0, 0, columns * cell, rows * cell);
      grainOver(64);
    } else if (draw === 'scene') {
      const longest = Math.max(width, height);
      for (let shape = 0; shape < 1500; shape++) {
        const size = 4 * Math.pow(longest / 8, (next() % 1000) / 1000);
        context.fillStyle = `rgb(${next() % 256},${next() % 256},${next() % 256})`;
        const x = next() % width, y = next() % height;
        if (shape % 2) context.fillRect(x, y, size, size * (0.3 + (next() % 100) / 60));
        else { context.beginPath(); context.arc(x, y, size / 2, 0, Math.PI * 2); context.fill(); }
      }
      grainOver(24);
    } else {
      context.fillStyle = '#d02020';
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = '#2020d0';
      context.fillRect(width / 2, 0, width / 2, height);
    }
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/jpeg', quality));
    return await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(blob);
    });
  }, options);
  return Buffer.from(base64, 'base64');
}

// Inserts an EXIF block that only holds the orientation tag, like a phone camera does for a photo taken in portrait.
function withOrientation(jpeg: Buffer, orientation: number) {
  const exif = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

const upload = (label: string, page: Page, buffer: Buffer, type = 'image/jpeg') =>
  page.getByLabel(label, { exact: true }).setInputFiles({ name: type === 'image/jpeg' ? 'foto.jpg' : 'foto.bin', mimeType: type, buffer });

const worstCases: [string, Picture, boolean][] = [
  ['a 4000x3000 noise photo', { width: 4000, height: 3000, quality: 0.6, draw: 'noise', cell: 80 }, false],
  ['a 4000x3000 busy photo', { width: 4000, height: 3000, quality: 0.9, draw: 'scene' }, false],
  ['a small 48x48 photo that is all detail', { width: 48, height: 48, quality: 0.95, draw: 'noise' }, false],
  ['a photo in a browser that adds a 3 KB color profile and cannot encode WebP', { width: 4000, height: 3000, quality: 0.9, draw: 'scene' }, true],
];

for (const [name, spec, profile] of worstCases) {
  test(`${name} becomes a profile picture that fits and joins the room on a phone`, async ({ browser, request }) => {
    test.setTimeout(120_000);
    const code = await createRoom(request);
    const { context, page } = await phone(browser, undefined, profile);
    try {
      await page.goto(`/?room=${code}`);
      const file = await picture(page, spec);
      await upload('Foto toevoegen (optioneel)', page, file);
      const preview = page.getByAltText('Voorbeeld profielfoto');
      await expect(preview).toBeVisible({ timeout: 45_000 });
      await expect(page.getByRole('alert')).toHaveCount(0);
      const photo = (await preview.getAttribute('src'))!;
      expect(photo).toMatch(profile ? /^data:image\/jpeg;base64,/ : /^data:image\/(jpeg|webp);base64,/);
      expect(photo.length).toBeLessThanOrEqual(avatarLimit);
      expect(Buffer.from(photo.split(',')[1], 'base64').includes('ICC_PROFILE')).toBe(false);
      const size = await preview.evaluate((image: HTMLImageElement) => ({ width: image.naturalWidth, height: image.naturalHeight }));
      expect(size.width).toBe(size.height);
      expect(size.width).toBeGreaterThanOrEqual(8);

      await page.getByLabel('Je naam').fill('Ruis');
      await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Je zit aan tafel', exact: false })).toBeVisible();
      const seat = page.locator('.seats img');
      await expect(seat).toHaveCount(1);
      await expect(seat).toHaveAttribute('src', new RegExp(`^/api/rooms/${code}/avatars/[0-9a-f]{32}/[0-9a-f]{32}$`));
      const served = await request.get((await seat.getAttribute('src'))!);
      expect((await served.body()).equals(Buffer.from(photo.split(',')[1], 'base64'))).toBe(true);
      await expect.poll(() => seat.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    } finally { await context.close(); }
  });
}

test('a selfie taken in portrait on a camera that stores it rotated comes out upright and square', async ({ browser }) => {
  const { context, page } = await phone(browser);
  try {
    await page.goto('/?join=1');
    // Stored landscape with the red half on the left; orientation 6 means "turn 90 degrees clockwise", so red must end up on top.
    const file = withOrientation(await picture(page, { width: 1200, height: 800, quality: 0.9, draw: 'halves' }), 6);
    await upload('Selfie maken (optioneel)', page, file);
    const preview = page.getByAltText('Voorbeeld profielfoto');
    await expect(preview).toBeVisible({ timeout: 30_000 });
    const result = await preview.evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const at = (x: number, y: number) => [...context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data];
      return { width: canvas.width, height: canvas.height, top: at(canvas.width / 2, canvas.height * 0.2), bottom: at(canvas.width / 2, canvas.height * 0.8) };
    });
    expect(result.width).toBe(result.height);
    expect(result.top[0]).toBeGreaterThan(result.top[2]);
    expect(result.bottom[2]).toBeGreaterThan(result.bottom[0]);
  } finally { await context.close(); }
});

test('a memory photo stays within the quiz limit, keeps its shape and follows the camera rotation', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const [noise, rotated] = [
    await picture(page, { width: 4000, height: 3000, quality: 0.6, draw: 'noise', cell: 25 }),
    withOrientation(await picture(page, { width: 1200, height: 800, quality: 0.9, draw: 'halves' }), 6),
  ];
  const results = await page.evaluate(async ({ noise, rotated }) => {
    // The Vite dev server serves the source module itself; the indirection keeps TypeScript from resolving the URL.
    const { makePhoto } = await (new Function('url', 'return import(url)') as (url: string) => Promise<typeof import('../client/src/MemoryPhoto')>)('/src/MemoryPhoto.tsx');
    const read = async (base64: string) => {
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      const url = await makePhoto(new File([bytes], 'foto.jpg', { type: 'image/jpeg' }));
      const image = new Image();
      image.src = url;
      await image.decode();
      return { length: url.length, prefix: url.slice(0, 23), width: image.naturalWidth, height: image.naturalHeight };
    };
    return { noise: await read(noise), rotated: await read(rotated) };
  }, { noise: noise.toString('base64'), rotated: rotated.toString('base64') });
  for (const result of [results.noise, results.rotated]) {
    expect(result.prefix).toBe('data:image/jpeg;base64,');
    expect(result.length).toBeLessThanOrEqual(memoryLimit);
  }
  expect(results.noise.width / results.noise.height).toBeCloseTo(4 / 3, 1);
  expect(results.rotated.height).toBeGreaterThan(results.rotated.width);
});

for (const [language, label, message] of [
  ['nl', 'Foto toevoegen (optioneel)', 'Deze foto kon niet worden gelezen. Kies een andere foto.'],
  ['en', 'Add a photo (optional)', 'This photo could not be read. Choose another photo.'],
  ['es', 'Añadir foto (opcional)', 'No se pudo leer esta foto. Elige otra.'],
] as const) {
  test(`a file that cannot be decoded shows a friendly ${language} message and the player can still try again`, async ({ browser }) => {
    const { context, page } = await phone(browser, language);
    try {
      await page.goto('/?join=1');
      await page.getByLabel(label, { exact: true }).setInputFiles({ name: 'kapot.png', mimeType: 'image/png', buffer: Buffer.from('this is not an image') });
      await expect(page.getByRole('alert')).toHaveText(message);
      await expect(page.getByRole('status')).toHaveCount(0);
      await page.getByLabel(label, { exact: true })
        .setInputFiles({ name: 'goed.jpg', mimeType: 'image/jpeg', buffer: await picture(page, { width: 300, height: 200, quality: 0.8, draw: 'halves' }) });
      await expect(page.locator('.photo-preview img')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally { await context.close(); }
  });
}

test('the server still refuses oversized avatars, metadata and other formats but accepts a strict small WebP', async ({ page, request }) => {
  const code = await createRoom(request);
  const join = (name: string, avatar: string) => request.post(`/api/rooms/${code}/join`, { data: { name, avatar } });
  expect((await join('Te groot', 'data:image/jpeg;base64,' + 'A'.repeat(3073))).status()).toBe(400);
  expect((await join('Te groot', 'data:image/webp;base64,' + 'A'.repeat(3073))).status()).toBe(400);
  expect((await join('Vector', 'data:image/svg+xml;base64,PHN2Zz4=')).status()).toBe(400);
  expect((await join('Png', 'data:image/png;base64,iVBORw0KGgo=')).status()).toBe(400);

  await page.goto('/');
  const webp = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#c02060';
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/webp', 0.6);
  });
  test.skip(!webp.startsWith('data:image/webp;base64,'), 'This browser cannot encode WebP.');
  // The canvas encoder adds an extended header and a color profile; the client rebuilds the file with only the picture chunk.
  const encoded = Buffer.from(webp.split(',')[1], 'base64');
  let frame: Buffer | undefined;
  for (let position = 12; position + 8 <= encoded.length;) {
    const size = encoded.readUInt32LE(position + 4);
    if (encoded.toString('latin1', position, position + 4) === 'VP8 ') frame = encoded.subarray(position + 8, position + 8 + size);
    position += 8 + size + (size & 1);
  }
  expect(frame).toBeDefined();
  const chunk = (id: string, data: Buffer) => Buffer.concat([Buffer.from(id, 'latin1'), Buffer.alloc(4), data, Buffer.alloc(data.length & 1)]);
  const riff = (...chunks: Buffer[]) => {
    const body = Buffer.concat([Buffer.from('WEBP', 'latin1'), ...chunks]);
    return Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), body]);
  };
  const sized = (buffer: Buffer, ...offsets: [number, number][]) => {
    buffer.writeUInt32LE(buffer.length - 8, 4);
    for (const [at, value] of offsets) buffer.writeUInt32LE(value, at);
    return buffer;
  };
  const plain = sized(riff(chunk('VP8 ', frame!)), [16, frame!.length]);
  const polluted = sized(riff(chunk('VP8 ', frame!), chunk('EXIF', Buffer.from('abcd'))), [16, frame!.length], [20 + frame!.length + (frame!.length & 1) + 4, 4]);
  expect((await join('Metadata', 'data:image/webp;base64,' + polluted.toString('base64'))).status()).toBe(400);
  expect((await join('Afgekapt', 'data:image/webp;base64,' + plain.subarray(0, plain.length - 3).toString('base64'))).status()).toBe(400);
  expect((await join('Webp', 'data:image/webp;base64,' + plain.toString('base64'))).status()).toBe(200);
});
