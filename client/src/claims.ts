import { eveningPackCount, regularTemplatesPerTopic, socialTemplateCount, templatesPerLanguage } from './templateCounts';

// The one place for the numbers Roundmates quotes publicly (promo pages, README, MARKETING-GUIDE). It has no imports from the
// quiz data so the promo bundle can use it. tests/claims-sync.spec.ts compares every value with the real data (server limits,
// mini-game catalog, templates, sample quiz) and with the numbers written in the copy and docs; change a number here and in the
// text together, or the check fails.
export const claims = {
  languages: ['nl', 'en', 'es'],
  minPlayers: 2,
  maxPlayers: 50,
  minTeams: 2,
  maxTeams: 6,
  maxRounds: 12,
  maxQuestions: 60,
  questionTypes: 5,
  miniGames: 12,
  sampleQuizQuestions: 50,
  quickPlayMinQuestions: 9,
  quickPlayMaxQuestions: 12,
  templatesPerLanguage,
  regularTemplatesPerTopic,
  socialTemplateCount,
  eveningPackCount,
} as const;
