import { tr } from './language';
import './confirm.css';

let sequence = 0;

// An in-app replacement for window.confirm: Chrome can suppress native dialogs, which would silently cancel every later
// action. A modal <dialog> keeps focus inside, Escape and the backdrop cancel, and focus returns to the opening control.
export function confirmDialog(message: string, confirmLabel: string, danger = true): Promise<boolean> {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = document.createElement('dialog');
  const text = document.createElement('p');
  const actions = document.createElement('div');
  const body = document.createElement('div');
  const cancel = document.createElement('button');
  const confirm = document.createElement('button');
  text.id = `confirm-text-${++sequence}`;
  text.textContent = message;
  dialog.className = 'confirm-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', text.id);
  body.className = 'confirm-body';
  actions.className = 'confirm-actions';
  cancel.type = confirm.type = 'button';
  cancel.className = 'button';
  cancel.textContent = tr('Annuleren', 'Cancel', 'Cancelar');
  confirm.className = danger ? 'button danger' : 'button primary';
  confirm.textContent = confirmLabel;
  cancel.onclick = () => dialog.close();
  confirm.onclick = () => dialog.close('confirm');
  // The second tap of a double tap must not answer the question before anyone has read it.
  confirm.disabled = true;
  window.setTimeout(() => { confirm.disabled = false; }, 350);
  actions.append(cancel, confirm);
  body.append(text, actions);
  dialog.append(body);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  // Inside the themed page, so the dialog gets the same colours as the screen it belongs to.
  (opener?.closest('.shell') ?? document.querySelector('.shell') ?? document.body).append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      // A row menu closes itself on the click that opened this dialog; its summary is then the place to return to.
      (opener?.closest('details:not([open])')?.querySelector('summary') ?? opener)?.focus();
      resolve(dialog.returnValue === 'confirm');
    }, { once: true });
    dialog.showModal();
    cancel.focus();
  });
}
