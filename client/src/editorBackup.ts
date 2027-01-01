import type { Quiz, QuizQuestion } from './api';

// A local copy of unsaved editor work, so a crash, a reload or an expired session does not lose it. It stays on this device,
// belongs to one quizmaster and is removed after a save, a deliberate discard and on sign-out (computers can be shared).
const prefix = 'roundmates:backup:';

export type BackupContent = { owner: string; quizId?: string; version?: string; updatedUtc?: string; quiz: Quiz };
export type EditorBackup = BackupContent & { key: string; savedAt: string; photosDropped?: boolean };
export type BackupStatus = 'saved' | 'without-photos' | 'failed';

export const newBackupKey = (quizId?: string) => `${prefix}${quizId ?? 'new'}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const mapQuestions = (quiz: Quiz, change: (question: QuizQuestion) => QuizQuestion): Quiz =>
  ({ ...quiz, rounds: quiz.rounds.map(round => ({ ...round, questions: round.questions.map(change) })) });

export function writeBackup(key: string, content: BackupContent): BackupStatus {
  const store = (extra: Partial<EditorBackup>) => localStorage.setItem(key, JSON.stringify({ ...content, ...extra, savedAt: new Date().toISOString() }));
  try { store({}); return 'saved'; } catch { /* usually the storage quota: memory photos are large */ }
  try {
    store({ photosDropped: true, quiz: mapQuestions(content.quiz, question => question.media?.kind === 'memory'
      ? { ...question, media: { ...question.media, url: '' } } : question) });
    return 'without-photos';
  } catch { return 'failed'; }
}

export function removeBackup(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage may be unavailable */ }
}

const backupKeys = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? '')
  .filter(key => key.startsWith(prefix));

export function clearBackups() {
  try { backupKeys().forEach(key => localStorage.removeItem(key)); } catch { /* storage may be unavailable */ }
}

// Newest first. Entries of another quizmaster (or unreadable ones) are removed: this device may be shared.
export function listBackups(owner: string): EditorBackup[] {
  try {
    return backupKeys().flatMap(key => {
      let value: Partial<EditorBackup> | null = null;
      try { value = JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { /* removed below */ }
      if (value?.owner === owner && value.savedAt && Array.isArray(value.quiz?.rounds)) return [{ ...value, key } as EditorBackup];
      localStorage.removeItem(key);
      return [];
    }).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch { return []; }
}

// Photos left out of a backup come back from the saved quiz, matched on the question and its photo description.
export function refillPhotos(quiz: Quiz, saved: Quiz): Quiz {
  const photos = saved.rounds.flatMap(round => round.questions).filter(question => question.media?.kind === 'memory');
  return mapQuestions(quiz, question => {
    if (question.media?.kind !== 'memory' || question.media.url) return question;
    const match = photos.find(other => other.text === question.text && other.media?.description === question.media?.description);
    return match?.media ? { ...question, media: { ...question.media, url: match.media.url } } : question;
  });
}
