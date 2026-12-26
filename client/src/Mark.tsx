import type { CSSProperties } from 'react';

type MarkProps = {
  /** Accessible name. Pass an empty string when the mark sits next to the live text "roundmates". */
  title?: string;
  className?: string;
  style?: CSSProperties;
};

/**
 * Two overlapping circles and the lens where they overlap. Colours come from
 * --mark-a / --mark-b / --mark-lens / --mark-key so a parent can switch to the dark set
 * (#FF7A98 / #9AA5FF / lens #FFC94D / key #2A1230).
 */
export function Mark({ title = 'Roundmates', className, style }: MarkProps) {
  const labelled = title !== '';
  return (
    <svg
      viewBox="0 0 64 40"
      className={className}
      style={{ height: 'var(--mark-height, 1em)', width: 'auto', flex: 'none', ...style }}
      focusable="false"
      {...(labelled ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
    >
      <circle cx="22" cy="20" r="16" style={{ fill: 'var(--mark-a, #B11F4B)' }} />
      <circle cx="42" cy="20" r="16" style={{ fill: 'var(--mark-b, #3036B5)' }} />
      <path
        d="M32 7.51A16 16 0 0 1 32 32.49A16 16 0 0 1 32 7.51Z"
        style={{ fill: 'var(--mark-lens, #FFC94D)', stroke: 'var(--mark-key, none)', strokeWidth: 2 }}
      />
    </svg>
  );
}

/**
 * The mark plus the live lowercase text. Size and spacing are inline defaults that can be
 * changed through --wordmark-size / --wordmark-gap / --wordmark-mark without fighting specificity.
 */
export function Wordmark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      className={className ? `wordmark ${className}` : 'wordmark'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--wordmark-gap, 0.3em)',
        fontFamily: 'var(--font-display, "Bricolage Grotesque Variable", system-ui, sans-serif)',
        fontSize: 'var(--wordmark-size, 1.5rem)',
        fontWeight: 800,
        letterSpacing: '-0.01em',
        lineHeight: 1,
        ...style,
      }}
    >
      <Mark title="" className="wordmark-mark" style={{ height: 'var(--wordmark-mark, 1.1em)' }} />
      <span className="wordmark-text">roundmates</span>
    </span>
  );
}
