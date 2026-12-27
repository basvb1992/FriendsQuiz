import { useRef, useState } from 'react';
import { errorMessage, type QuestionMedia } from './api';
import { tr } from './language';

export async function makePhoto(file: File, avatar = false) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error(tr('Kies een JPEG-, PNG- of WebP-foto.', 'Choose a JPEG, PNG or WebP photo.', 'Elige una foto JPEG, PNG o WebP.'));
  if (file.size > 15 * 1024 * 1024)
    throw new Error(tr('Kies een foto van maximaal 15 MB.', 'Choose a photo of up to 15 MB.', 'Elige una foto de 15 MB como máximo.'));
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error(tr('Deze browser kan de foto niet verwerken.', 'This browser cannot process the photo.', 'Este navegador no puede procesar la foto.'));
    for (const size of avatar ? [128, 96, 64, 48] : [720, 540, 400, 300, 225, 160]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      if (avatar) canvas.width = canvas.height = Math.min(size, image.naturalWidth, image.naturalHeight);
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      if (avatar) {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
          side, side, 0, 0, canvas.width, canvas.height);
      } else context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', avatar ? .55 : .72);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= (avatar ? 2071 : 32_791)) return data;
    }
    throw new Error(tr('Deze foto kon niet klein genoeg worden gemaakt.', 'This photo could not be compressed enough.', 'No se pudo reducir la foto lo suficiente.'));
  } finally {
    URL.revokeObjectURL(source);
  }
}

export function MemoryPhoto({ media, update }: { media: QuestionMedia; update: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(update);
  latest.current = update;
  const input = useRef<HTMLInputElement>(null);
  return <div>
    <label>{tr('Herinneringsfoto kiezen', 'Choose memory photo', 'Elegir foto de recuerdo')}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true);
        setError('');
        void makePhoto(file).then(url => { if (input.current) latest.current(url); })
          .catch(reason => setError(errorMessage(reason)))
          .finally(() => setBusy(false));
      }} />
    </label>
    <p className="muted mt-2">{tr('De foto wordt verkleind en met de quiz opgeslagen. Spelers zien hem bij de vraag; deel alleen foto’s waarvoor je toestemming hebt.',
      'The photo is resized and saved with the quiz. Players see it with the question; only share photos you have permission to use.',
      'La foto se reduce y se guarda con el concurso. Los participantes la ven en la pregunta; comparte solo fotos que tengas permiso para usar.')}</p>
    {busy && <p role="status">{tr('Foto verwerken…', 'Processing photo…', 'Procesando foto…')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {media.url && <img className="memory-thumbnail mt-2" src={media.url} alt={media.description || tr('Voorbeeld van de foto', 'Photo preview', 'Vista previa de foto')} />}
  </div>;
}
