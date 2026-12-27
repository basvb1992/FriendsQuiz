import { expect, test } from '@playwright/test';

test('Spanish server errors are available without changing existing language defaults', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const modulePath = '/src/language.ts';
    const { localizeError } = await import(/* @vite-ignore */ modulePath);
    const message = 'Kamer niet gevonden.';
    return {
      dutch: localizeError(message, 'nl'),
      english: localizeError(message, 'en'),
      spanish: localizeError(message, 'es'),
      unknown: localizeError('Unknown error', 'es'),
      defaultLanguage: localizeError(message),
    };
  });
  expect(result).toEqual({
    dutch: 'Kamer niet gevonden.',
    english: 'Room not found.',
    spanish: 'No se encontró la sala.',
    unknown: 'Unknown error',
    defaultLanguage: 'Kamer niet gevonden.',
  });
});
