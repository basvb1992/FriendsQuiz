import { type ReactNode, useEffect, useRef } from 'react';
import { tr } from './language';

// A native modal <dialog> used as a bottom sheet: focus is trapped, Escape closes it and the page behind is inert.
// Children are only mounted while it is open, so hidden controls never confuse screen readers or tests.
export function MenuSheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return <dialog ref={dialog} className="sheet" aria-label={title} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    {open && <div className="sheet-body">
      <div className="sheet-head">
        <h2 className="sheet-title">{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label={tr('Sluiten', 'Close', 'Cerrar')}>✕</button>
      </div>
      {children}
    </div>}
  </dialog>;
}
