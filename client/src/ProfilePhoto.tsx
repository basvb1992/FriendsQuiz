import { useRef, useState } from 'react';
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
  return <div>
    <label>{tr('Profielfoto kiezen (optioneel)', 'Choose profile photo (optional)')}
      <input ref={mounted} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
    </label>
    <label>{tr('Selfie maken (optioneel)', 'Take a selfie (optional)')}
      <input type="file" accept="image/jpeg,image/png,image/webp" capture="user" disabled={busy}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
    </label>
    <p className="muted mt-2">{tr('Gebruik alleen je eigen foto of een foto waarvoor je toestemming hebt. De foto wordt klein en vierkant gemaakt, zonder originele fotometadata. Iedereen in de kamer kan hem zien. Hij wordt met de sessie verwijderd.',
      'Use your own photo or one you have permission to use. It is made small and square, without original photo metadata. Everyone in the room can see it. It is deleted with the session.')}</p>
    {busy && <p role="status">{tr('Foto verwerken…', 'Processing photo…')}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {photo && <div className="mt-2">
      <img src={photo} alt={tr('Voorbeeld profielfoto', 'Profile photo preview')} width={64} height={64} />
      <button type="button" className="button" disabled={busy} onClick={() => update('')}>
        {tr('Profielfoto verwijderen', 'Remove profile photo')}
      </button>
    </div>}
  </div>;
}
