// Brand constants and SVG builders for the generated icons. The mark geometry mirrors client/src/Mark.tsx
// (viewBox 0 0 64 40); standalone files cannot use the app's CSS variables, so colours are written out here.

export const colors = {
  paper: '#FBF3E4',
  ink: '#2A1230',
  panel: '#3A1D44',
  muted: '#5B5168',
  crimson: '#B11F4B',
  gold: '#FFC94D',
  indigo: '#3036B5',
  coral: '#FF7A98',
  periwinkle: '#9AA5FF',
};

export const lightMark = { a: colors.crimson, b: colors.indigo, lens: colors.gold, key: 'none' };
export const darkMark = { a: colors.coral, b: colors.periwinkle, lens: colors.gold, key: colors.ink };

// The circles span x 6..58 and y 4..36 of the 64x40 mark box; sizes below refer to that visible extent.
const visible = { width: 52, centerX: 32, centerY: 20 };

export function markShapes({ a, b, lens, key }) {
  return [
    `<circle cx="22" cy="20" r="16" fill="${a}"/>`,
    `<circle cx="42" cy="20" r="16" fill="${b}"/>`,
    `<path d="M32 7.51A16 16 0 0 1 32 32.49A16 16 0 0 1 32 7.51Z" fill="${lens}" stroke="${key}" stroke-width="2"/>`,
  ].join('');
}

/** The mark scaled so its visible width is `width` px and centred on (cx, cy). */
export function placedMark(palette, { cx, cy, width }) {
  const scale = width / visible.width;
  const x = (cx - visible.centerX * scale).toFixed(3);
  const y = (cy - visible.centerY * scale).toFixed(3);
  return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(5)})">${markShapes(palette)}</g>`;
}

/** Ink tile with the dark mark. `radius` 0 gives a full-bleed square (maskable and Apple icons). */
export function tileSvg({ size, radius, markWidth, palette = darkMark }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
    + `<rect width="${size}" height="${size}" rx="${radius}" fill="${colors.ink}"/>`
    + placedMark(palette, { cx: size / 2, cy: size / 2, width: markWidth })
    + '</svg>\n';
}

/** Minimal ICO container that embeds PNG images (supported since Windows Vista and by all browsers). */
export function encodeIco(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(image => image.png)]);
}
