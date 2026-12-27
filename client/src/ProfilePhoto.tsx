import { type ChangeEvent, useRef, useState } from 'react';
import { errorMessage } from './api';
import { makePhoto } from './MemoryPhoto';
import { tr } from './language';

export function ProfilePhoto({ photo, update, processing }: {
  photo: string; update: (photo: string) => void; processing: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef<HTMLInputElement>(null);
  const choose = (file?: File) => {
    if (!file) return;
    setBusy(true);
    processing(true);
    setError('');
    void makePhoto(file, true).then(value => { if (mounted.current) update(value); })
      .catch(reason => { if (mounted.current) setError(errorMessage(reason)); })
      .finally(() => { if (mounted.current) { setBusy(false); processing(false); } });
  };
  const pick = (event: ChangeEvent<HTMLInputElement>) => { choose(event.target.files?.[0]); event.target.value = ''; };
  return <div className="photo-picker">
    <div className="photo-actions">
      <label className="button button-quiet" aria-disabled={busy}>
        <span>{tr('Foto toevoegen (optioneel)', 'Add a photo (optional)', 'Añadir foto (opcional)')}</span>
        <input ref={mounted} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pick} />
      </label>
      <label className="button button-quiet" aria-disabled={busy}>
        <span>{tr('Selfie maken (optioneel)', 'Take a selfie (optional)', 'Hacer un selfi (opcional)')}</span>
        <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="user" disabled={busy} onChange={pick} />
      </label>
    </div>
    {busy && <p role="status">{tr('Foto verwerken…', 'Processing photo…', 'Procesando foto…')}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {photo && <div className="photo-preview">
      <img src={photo} alt={tr('Voorbeeld profielfoto', 'Profile photo preview', 'Vista previa de foto de perfil')} width={64} height={64} />
      <button type="button" className="button button-quiet" disabled={busy} onClick={() => update('')}>
        {tr('Profielfoto verwijderen', 'Remove profile photo', 'Eliminar foto de perfil')}
      </button>
    </div>}
  </div>;
}
