// Counts quoted in the template chooser and on the promo pages. The promo bundle must not import the
// templates themselves, so tests/library.spec.ts and tests/borrel-page.spec.ts compare these numbers with the real template list.
export const templatesPerLanguage = 29;
export const regularTemplatesPerTopic = 5;
export const socialTemplateCount = 9;
// Evening-ready packs (client/src/eveningPacks.ts), listed next to the templates but not counted in templatesPerLanguage.
export const eveningPackCount = 5;
// Social example quizzes per mood (Gezellig, Speels, Gewaagd).
export const socialTemplatesPerMood = { 1: 5, 2: 2, 3: 2 } as const;
