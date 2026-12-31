import { expect, test } from '@playwright/test';

// RFC 9116: researchers look for /.well-known/security.txt. The file ships from client/public; the production server serves it as plain
// text (tests/engine/StaticEntriesChecks.cs), the browser tests see it through the Vite dev server.
test('security.txt is served as plain text with the private reporting link', async ({ request }) => {
  const response = await request.get('/.well-known/security.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/plain');
  const lines = (await response.text()).split(/\r?\n/);
  expect(lines).toContain('Contact: https://github.com/basvb1992/FriendsQuiz/security/advisories/new');
  expect(lines).toContain('Canonical: https://roundmates.net/.well-known/security.txt');
  expect(lines.find(line => line.startsWith('Expires: ')), 'an ISO 8601 expiry date, to be renewed before it passes').toMatch(/^Expires: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
});
