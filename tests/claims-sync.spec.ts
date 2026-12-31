import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Language } from '../client/src/language';
import { claims } from '../client/src/claims';
import { miniGameCatalog } from '../client/src/miniGameCatalog';
import { questionTypes, games } from '../client/src/promoContent';
import { quizTemplatesFor, quizTemplateTopics } from '../client/src/quizTemplates';
import { eveningPackIds, eveningPacksFor, packPaces, packSensitivities, packTags } from '../client/src/eveningPacks';
import { sampleQuiz } from '../client/src/sample';

// No browser needed: this compares the public claims with the real data and with the numbers written in the copy and docs,
// and lints the built-in packs (templates and the sample quiz) for NL/EN/ES consistency.
const root = process.cwd();
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const copy = ['README.md', 'docs/brand/MARKETING-GUIDE.md', 'client/src/promotion.tsx', 'client/src/promoContent.ts', 'client/src/borrel.tsx']
  .map(read).join('\n');

const words: Record<string, number> = {
  twee: 2, two: 2, drie: 3, three: 3, vier: 4, four: 4, vijf: 5, five: 5, cinco: 5, zes: 6, six: 6, twaalf: 12, twelve: 12, doce: 12,
};
const number = (value: string) => words[value.toLowerCase()] ?? Number(value);
const all = (pattern: RegExp) => [...copy.matchAll(pattern)];
const word = Object.keys(words).join('|');

test.describe('claims', () => {
  test('claims match the real data', () => {
    expect([...claims.languages]).toEqual(['nl', 'en', 'es']);
    expect(miniGameCatalog).toHaveLength(claims.miniGames);
    expect(games).toHaveLength(claims.miniGames);
    expect(questionTypes).toHaveLength(claims.questionTypes);
    expect(quizTemplatesFor('nl')).toHaveLength(claims.templatesPerLanguage);
    expect(quizTemplateTopics).toHaveLength(5);
    expect(claims.templatesPerLanguage).toBe(claims.regularTemplatesPerTopic * (quizTemplateTopics.length - 1) + claims.socialTemplateCount);
    for (const language of claims.languages) expect(sampleQuiz(language).rounds.flatMap(round => round.questions)).toHaveLength(claims.sampleQuizQuestions);

    // The limits are site settings whose defaults are the public claims; the game and the quiz validation read them from there.
    const settings = read('server/SiteSettings.cs');
    expect(settings).toContain(`Number("maxPlayers", Game, ${claims.maxPlayers},`);
    expect(settings).toContain(`Number("quizMaxRounds", Game, ${claims.maxRounds}, 1, ${claims.maxRounds})`);
    expect(settings).toContain(`Number("quizMaxQuestions", Game, ${claims.maxQuestions}, 1, ${claims.maxQuestions})`);
    expect(settings).toContain(`Number("quizMaxTeams", Game, ${claims.maxTeams}, ${claims.minTeams}, ${claims.maxTeams})`);
    expect(read('server/Game.cs')).toContain('Players.Count >= Site.Current.MaxPlayers)');
    const quiz = read('server/Quiz.cs');
    expect(quiz).toContain('site.QuizMaxRounds');
    expect(quiz).toContain('site.QuizMaxQuestions');
    expect(quiz).toContain('teams.Length > maxTeams');
  });

  test('numbers quoted in copy and docs equal the claims', () => {
    const quoted: Array<[string, RegExp, (match: RegExpMatchArray) => number[], number[]]> = [
      ['players', /\b(\d+)\s*(?:–|to|tot|a)\s*(\d+) (?:spelers|players|participantes)/gi, m => [Number(m[1]), Number(m[2])], [claims.minPlayers, claims.maxPlayers]],
      ['teams', /(?:\(|\b)(\d+) (?:tot|to|a) (\d+) (?:teams|equipos)|Teams \((\d+) tot (\d+)\)/gi,
        m => m[1] ? [Number(m[1]), Number(m[2])] : [Number(m[3]), Number(m[4])], [claims.minTeams, claims.maxTeams]],
      ['limits', /(\d+) (?:rounds|rondes|rondas) (?:and|en|y) (\d+) (?:questions|vragen|preguntas)/gi, m => [Number(m[1]), Number(m[2])], [claims.maxRounds, claims.maxQuestions]],
      ['mini-games', new RegExp('\\b(twaalf|twelve|doce|\\d+) (?:mini-?games?|minijuegos)', 'gi'), m => [number(m[1])], [claims.miniGames]],
      ['question types', new RegExp(`\\b(${word}) (?:soorten vragen|kinds of questions|tipos de preguntas)`, 'gi'), m => [number(m[1])], [claims.questionTypes]],
      ['sample', /(\d+)-question (?:example|sample)/gi, m => [Number(m[1])], [claims.sampleQuizQuestions]],
      ['templates', /(?:all|the) (\d+) (?:templates|examples)/gi, m => [Number(m[1])], [claims.templatesPerLanguage]],
    ];
    for (const [name, pattern, extract, expected] of quoted) {
      const matches = all(pattern);
      expect(matches.length, `${name} is no longer quoted anywhere; update this check`).toBeGreaterThan(0);
      for (const match of matches) expect(extract(match), `${name}: "${match[0]}"`).toEqual(expected);
    }
  });

  test('marketing copy makes no unverifiable claims', () => {
    for (const file of ['client/src/promotion.tsx', 'client/src/promoContent.ts', 'client/src/borrel.tsx', 'client/src/borrelContent.ts']) {
      expect(read(file), file).not.toMatch(/\b(gratis|free of charge|number one|nummer 1|(?:de|the) (?:beste|best) (?:quiz|app|game|spel))\b/i);
    }
  });
});

test.describe('pack content lint', () => {
  const languages = claims.languages as readonly Language[];
  const packs = (language: Language) => quizTemplatesFor(language).map(template => ({ ...template, quiz: template.create() }));
  const flat = (quiz: ReturnType<ReturnType<typeof packs>[number]['create']>) => quiz.rounds.flatMap(round => round.questions);

  for (const language of languages) {
    test(`every ${language} pack is complete and free of duplicates`, () => {
      const list = packs(language);
      expect(new Set(list.map(pack => pack.quiz.title)).size).toBe(list.length);
      for (const { quiz, description, topic } of list) {
        const label = `${language}/${quiz.title}`;
        expect(quizTemplateTopics.map(item => item.id), label).toContain(topic);
        expect(quiz.title.trim(), label).not.toBe('');
        expect(description.trim(), `${label} description`).not.toBe('');
        expect(quiz.rounds.length, label).toBeGreaterThanOrEqual(1);
        const texts = flat(quiz).map(question => question.text.trim().toLowerCase());
        expect(new Set(texts).size, `${label} has duplicate questions`).toBe(texts.length);
        for (const round of quiz.rounds) expect(round.name.trim(), `${label} round name`).not.toBe('');
        for (const question of flat(quiz)) {
          expect(question.text.trim(), `${label} empty question`).not.toBe('');
          const answers = question.answers.map(answer => answer.trim().toLowerCase());
          expect(answers.every(answer => answer !== ''), `${label}: ${question.text}`).toBe(true);
          expect(new Set(answers).size, `${label} duplicate answers: ${question.text}`).toBe(answers.length);
          if (question.mode === 'trivia') expect(question.answers, `${label}: ${question.text}`).toContain(question.correctAnswer);
        }
        expect(`${description} ${flat(quiz).map(question => question.text).join(' ')}`, label).not.toMatch(/\b(gratis|free of charge)\b/i);
      }
    });

    test(`the ${language} sample quiz has no empty or duplicate questions`, () => {
      const questions = flat(sampleQuiz(language)).map(question => question.text.trim().toLowerCase());
      expect(questions.every(Boolean)).toBe(true);
      expect(new Set(questions).size).toBe(questions.length);
    });
  }

  test('NL, EN and ES packs have the same structure and are really translated', () => {
    const nl = packs('nl');
    for (const language of languages.filter(item => item !== 'nl')) {
      const translated = packs(language);
      expect(translated, language).toHaveLength(nl.length);
      nl.forEach((source, index) => {
        const target = translated[index];
        const label = `${language}: ${source.quiz.title}`;
        expect(target.topic, label).toBe(source.topic);
        expect(target.quiz.language, label).toBe(language);
        expect(target.quiz.title, label).not.toBe(source.quiz.title);
        expect(target.quiz.rounds.map(round => round.questions.length), label).toEqual(source.quiz.rounds.map(round => round.questions.length));
        const sourceQuestions = flat(source.quiz);
        flat(target.quiz).forEach((question, position) => {
          const origin = sourceQuestions[position];
          expect(question.mode, `${label} #${position + 1}`).toBe(origin.mode);
          expect(question.answers.length, `${label} #${position + 1}`).toBe(origin.answers.length);
          expect(question.text, `${label} #${position + 1} is not translated`).not.toBe(origin.text);
        });
      });
    }
    const sample = (language: Language) => sampleQuiz(language).rounds.map(round => round.questions.length);
    expect(sample('en')).toEqual(sample('nl'));
    expect(sample('es')).toEqual(sample('nl'));
  });
});

test.describe('evening packs', () => {
  const languages = claims.languages as readonly Language[];
  const sets = Object.fromEntries(languages.map(language => [language, eveningPacksFor(language)])) as Record<Language, ReturnType<typeof eveningPacksFor>>;

  test('the pack count is claimed once and written in the README', () => {
    expect(eveningPackIds).toHaveLength(claims.eveningPackCount);
    expect(new Set(eveningPackIds).size).toBe(eveningPackIds.length);
    expect(read('README.md')).toMatch(/adds five evening-ready packs/);
  });

  for (const language of languages) {
    test(`every ${language} pack has valid metadata, sane size and no price talk`, () => {
      for (const pack of sets[language]) {
        const quiz = pack.create();
        const label = `${language}/${pack.id}`;
        expect(packSensitivities, label).toContain(pack.sensitivity);
        expect(packPaces, label).toContain(pack.pace);
        expect(pack.tags.length, label).toBeGreaterThanOrEqual(2);
        for (const tag of pack.tags) expect(packTags, label).toContain(tag);
        expect(quiz.language, label).toBe(language);
        expect(quiz.title, label).toBe(pack.title);
        expect(pack.description.trim(), label).not.toBe('');
        const questions = quiz.rounds.flatMap(round => round.questions);
        expect(questions.length, label).toBe(pack.questionCount);
        expect(pack.questionCount, label).toBeGreaterThanOrEqual(10);
        expect(pack.questionCount, label).toBeLessThanOrEqual(20);
        expect(pack.minutes, label).toBeGreaterThanOrEqual(5);
        expect(pack.minutes, label).toBeLessThanOrEqual(30);
        expect(quiz.rounds.length, label).toBeGreaterThanOrEqual(3);
        expect(new Set(questions.map(question => question.text.toLowerCase())).size, label).toBe(questions.length);
        expect(new Set(questions.map(question => question.mode)).size, `${label} needs varied question types`).toBeGreaterThanOrEqual(4);
        for (const question of questions) {
          if (question.mode === 'trivia') expect(question.answers, `${label}: ${question.text}`).toContain(question.correctAnswer);
          if (question.mode === 'ranking') expect(question.answers.length, label).toBeGreaterThanOrEqual(3);
          if (question.mode === 'poll') expect(question.answers.length, label).toBeGreaterThanOrEqual(2);
          expect(new Set(question.answers.map(answer => answer.toLowerCase())).size, `${label}: ${question.text}`).toBe(question.answers.length);
        }
        const text = [pack.title, pack.description, ...quiz.rounds.flatMap(round => [round.name, round.description]), ...questions.flatMap(question => [question.text, ...question.answers])].join(' ');
        expect(text, label).not.toMatch(/\b(gratis|free|gratuito|€|\$|euro|prijs|price|precio)\b|€|\$/i);
      }
    });
  }

  test('NL, EN and ES packs share their structure but not their words', () => {
    sets.nl.forEach((source, index) => {
      const sourceQuestions = source.create().rounds.flatMap(round => round.questions);
      for (const language of languages.filter(item => item !== 'nl')) {
        const target = sets[language][index];
        const label = `${language}/${source.id}`;
        expect(target.id, label).toBe(source.id);
        expect([target.tags, target.sensitivity, target.pace], label).toEqual([source.tags, source.sensitivity, source.pace]);
        expect(target.title, label).not.toBe(source.title);
        expect(target.create().rounds.map(round => round.questions.length), label).toEqual(source.create().rounds.map(round => round.questions.length));
        target.create().rounds.flatMap(round => round.questions).forEach((question, position) => {
          expect([question.mode, question.answers.length], `${label} #${position + 1}`).toEqual([sourceQuestions[position].mode, sourceQuestions[position].answers.length]);
          expect(question.text, `${label} #${position + 1}`).not.toBe(sourceQuestions[position].text);
        });
      }
    });
  });
});
