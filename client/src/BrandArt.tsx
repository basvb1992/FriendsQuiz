import type { CSSProperties, ReactNode } from 'react';
import { type BrandArtId, brandArt } from './brandArt.generated';
import './brand-art.css';

type ImageProps = {
  id: BrandArtId;
  /** The one image that is above the fold: fetched early and never lazy. At most one per page. */
  priority?: boolean;
  /** Art that only repeats what the text next to it says; the screen reader skips it. */
  decorative?: boolean;
  /** Replaces the registry description when the figure needs a more specific one. */
  alt?: string;
  /** Tells the browser how wide the image is drawn, so phones fetch the 640 px file. */
  sizes?: string;
  className?: string;
  /** The focal point that survives a crop, as a CSS object-position. */
  position?: string;
};

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export function BrandImage({ id, priority = false, decorative = false, alt, sizes = '100vw', className, position }: ImageProps) {
  const art = brandArt[id];
  return <img className={classes('brand-img', className)} src={art.src}
    srcSet={`${art.srcSm} ${art.widthSm}w, ${art.src} ${art.width}w`} sizes={sizes}
    width={art.width} height={art.height} alt={decorative ? '' : alt ?? art.alt}
    loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async"
    style={position ? { objectPosition: position } : undefined} />;
}

/** An illustration in a card: rounded, inked, shadowed, with the aspect ratio reserved. The caption sits below the frame; without one the frame is a plain box, so a screen reader announces no empty figure. */
export function ArtFrame({ caption, className, ...image }: ImageProps & { caption?: ReactNode }) {
  const art = brandArt[image.id];
  const props = { className: classes('art-frame', className), 'data-art': image.id,
    style: { '--art-ratio': `${art.width} / ${art.height}` } as CSSProperties };
  return caption
    ? <figure {...props}><BrandImage {...image} /><figcaption>{caption}</figcaption></figure>
    : <div {...props}><BrandImage {...image} /></div>;
}

/** A transparent cut-out with its paper die-cut border, so the plum outline stays visible on a dark surface. */
export function CutOut({ className, ...image }: ImageProps) {
  return <BrandImage {...image} className={classes('art-cutout', className)} />;
}

/** The picture of an empty state. The title next to it carries the meaning, so the picture is decorative. */
export function EmptyArt({ id }: { id: BrandArtId }) {
  return <CutOut id={id} decorative sizes="(min-width: 40rem) 12rem, 9rem" className="art-empty" />;
}

/** Three concentric arcs between two bands. Purely decorative. */
export function RingDivider() {
  return <svg className="ring-divider" viewBox="0 0 240 40" aria-hidden="true" focusable="false">
    <path d="M20 40a100 100 0 0 1 200 0" /><path d="M50 40a70 70 0 0 1 140 0" /><path d="M80 40a40 40 0 0 1 80 0" />
  </svg>;
}

/** A gold pill with a small tilt for one fact per card: Beta, 18+, New. */
export function Sticker({ children }: { children: ReactNode }) {
  return <span className="sticker">{children}</span>;
}
