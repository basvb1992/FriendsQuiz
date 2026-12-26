const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function Crown() {
  return <svg className="crown" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M3 7.5 7.6 11 12 4l4.4 7L21 7.5 19.2 19H4.8L3 7.5Z" />
  </svg>;
}

export function Check() {
  return <svg className="icon" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
    <path d="m4.5 12.5 5 5 10-11" {...stroke} />
  </svg>;
}

export function Chevron({ direction }: { direction: 'up' | 'down' }) {
  return <svg className="icon" viewBox="0 0 24 24" width="1.5em" height="1.5em" aria-hidden="true" focusable="false">
    <path d={direction === 'up' ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} {...stroke} />
  </svg>;
}
