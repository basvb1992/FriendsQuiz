import { tr } from './language';

export type PhotoProfile = {
  /** Longest allowed run of base64 characters after the data URL prefix; the server enforces the same number. */
  payload: number;
  /** Crop to the centre square, as a profile picture is shown. */
  square: boolean;
  /** The server accepts a plain WebP for this photo besides a JPEG. */
  webp: boolean;
  /** Longest side of the picture the steps are scaled from. */
  work: number;
  /** Sizes (longest side in pixels) and qualities to try, most detailed first. */
  steps: { size: number; quality: number }[];
};

const ladder = (sizes: number[], qualities: number[]) =>
  sizes.flatMap(size => qualities.map(quality => ({ size, quality })));

// An 8-pixel JPEG without its profile is about 700 bytes, so the last steps fit whatever the picture holds.
export const avatarProfile: PhotoProfile = {
  payload: 3072, square: true, webp: true, work: 256,
  steps: [...ladder([128, 112, 96, 80, 64, 48], [.85, .7, .58, .48]), ...ladder([40, 32, 24, 16, 8], [.7, .5, .3])],
};
export const memoryProfile: PhotoProfile = {
  payload: 32_768, square: false, webp: false, work: 1440,
  steps: [...ladder([720, 540, 400, 300, 225, 160], [.72, .6, .5]), ...ladder([120, 90, 64, 48, 32], [.6, .4, .25])],
};

type Format = 'jpeg' | 'webp';
const prefix: Record<Format, string> = { jpeg: 'data:image/jpeg;base64,', webp: 'data:image/webp;base64,' };

function join(parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

// Keeps the picture and drops the camera-style segments (EXIF, color profile, comments) that the server refuses and that
// cost hundreds of bytes. The canvas has already converted the colors to sRGB, which is what a bare JPEG means.
function plainJpeg(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const parts = [bytes.subarray(0, 2)];
  for (let position = 2; position + 4 <= bytes.length;) {
    if (bytes[position] !== 0xff) return null;
    const marker = bytes[position + 1];
    if (marker === 0xda) return join([...parts, bytes.subarray(position)]);
    const end = position + 2 + bytes[position + 2] * 256 + bytes[position + 3];
    if (end > bytes.length) return null;
    if (!(marker >= 0xe1 && marker <= 0xef || marker === 0xfe)) parts.push(bytes.subarray(position, end));
    position = end;
  }
  return null;
}

// Rebuilds the simple WebP layout (RIFF header plus one lossy picture chunk) without the color profile or other metadata
// chunks. A picture with alpha or an animation is not plain, so such an encoder falls back to JPEG.
function plainWebp(bytes: Uint8Array) {
  const text = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  if (bytes.length < 20 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WEBP') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let picture: Uint8Array | null = null;
  for (let position = 12; position + 8 <= bytes.length;) {
    const id = text(position, 4);
    const end = position + 8 + view.getUint32(position + 4, true);
    if (end > bytes.length) return null;
    if (id === 'VP8 ') picture = bytes.subarray(position + 8, end);
    else if (id !== 'VP8X' && id !== 'ICCP' && id !== 'EXIF' && id !== 'XMP ') return null;
    position = end + (end - position & 1);
  }
  if (!picture || picture.length < 10) return null;
  const padded = picture.length + (picture.length & 1);
  const plain = new Uint8Array(20 + padded);
  const out = new DataView(plain.buffer);
  plain.set([0x52, 0x49, 0x46, 0x46], 0);
  out.setUint32(4, 12 + padded, true);
  plain.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20], 8);
  out.setUint32(16, picture.length, true);
  plain.set(picture, 20);
  return plain;
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/** The data URL of the canvas as a plain image of the format, or null when the browser cannot encode it or it is too big. */
function encode(canvas: HTMLCanvasElement, format: Format, quality: number, payload: number) {
  const url = canvas.toDataURL(`image/${format}`, quality);
  if (!url.startsWith(prefix[format])) return null;
  const bytes = Uint8Array.from(atob(url.slice(prefix[format].length)), character => character.charCodeAt(0));
  const plain = format === 'jpeg' ? plainJpeg(bytes) ?? bytes : plainWebp(bytes);
  const data = plain && toBase64(plain);
  return data && data.length <= payload ? prefix[format] + data : null;
}

let webpEncoding: boolean | undefined;
function canEncodeWebp() {
  if (webpEncoding === undefined) {
    webpEncoding = encode(canvasOf(8, 8).canvas, 'webp', .5, 3072) !== null;
  }
  return webpEncoding;
}

const unreadable = () => new Error(tr('Deze foto kon niet worden gelezen. Kies een andere foto.',
  'This photo could not be read. Choose another photo.', 'No se pudo leer esta foto. Elige otra.'));

// Both decoders apply the EXIF rotation, so a portrait taken on a phone is upright here.
async function decode(file: File) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bitmap as CanvasImageSource, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch { /* an older browser: use an image element instead */ }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { URL.revokeObjectURL(url); throw unreadable(); }
  return { source: image as CanvasImageSource, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(tr('Deze browser kan de foto niet verwerken.', 'This browser cannot process the photo.', 'Este navegador no puede procesar la foto.'));
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

/**
 * Shrinks a photo until it fits the profile: the largest size and quality that fit win, down to a few pixels,
 * as a WebP where the browser can encode one and the profile allows it, otherwise as a JPEG.
 */
export async function compressPhoto(file: File, profile: PhotoProfile): Promise<string> {
  const { source, width, height, release } = await decode(file);
  try {
    if (!width || !height) throw unreadable();
    const side = Math.min(width, height);
    const crop = profile.square ? { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side } : { x: 0, y: 0, width, height };
    const scale = Math.min(1, profile.work / Math.max(crop.width, crop.height));
    const { canvas: work, context } = canvasOf(Math.max(1, Math.round(crop.width * scale)), Math.max(1, Math.round(crop.height * scale)));
    context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, work.width, work.height);
    for (const format of profile.webp && canEncodeWebp() ? ['webp', 'jpeg'] as const : ['jpeg'] as const) {
      const tried = new Set<string>();
      let canvas = work;
      for (const { size, quality } of profile.steps) {
        const shrink = Math.min(1, size / Math.max(work.width, work.height));
        const target = [Math.max(1, Math.round(work.width * shrink)), Math.max(1, Math.round(work.height * shrink))];
        const key = `${target}@${quality}`;
        if (tried.has(key)) continue;
        tried.add(key);
        if (canvas.width !== target[0] || canvas.height !== target[1]) {
          const next = canvasOf(target[0], target[1]);
          next.context.drawImage(canvas, 0, 0, target[0], target[1]);
          canvas = next.canvas;
        }
        const data = encode(canvas, format, quality, profile.payload);
        if (data) return data;
      }
    }
    throw new Error(tr('Deze foto kon niet klein genoeg worden gemaakt.', 'This photo could not be compressed enough.', 'No se pudo reducir la foto lo suficiente.'));
  } finally {
    release();
  }
}
