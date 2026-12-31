import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY ??= randomBytes(24).toString('hex');
const storageKey = process.env.FRIENDSQUIZ_E2E_STORAGE_KEY ??= randomBytes(32).toString('base64');
// A second checkout or agent can run the suite in parallel with FRIENDSQUIZ_E2E_PORT_OFFSET=1000.
const offset = Number(process.env.FRIENDSQUIZ_E2E_PORT_OFFSET ?? 0);
const storagePort = 10102 + offset;
const backendPort = 15075 + offset;
const frontendPort = 15173 + offset;
const assistantPort = (process.env.FRIENDSQUIZ_E2E_ASSISTANT_PORT ??= String(17080 + offset));
const backend = `http://127.0.0.1:${backendPort}`;
const frontend = `http://127.0.0.1:${frontendPort}`;
const artifacts = offset ? `.artifacts/test-${offset}` : '.artifacts/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  workers: 1,
  timeout: 60_000,
  use: { ...devices['Desktop Chrome'], baseURL: frontend, trace: 'retain-on-failure' },
  webServer: [
    {
      name: 'Azurite',
      command: `npm exec -- azurite-table --silent --inMemoryPersistence --tablePort ${storagePort}`,
      port: storagePort,
      reuseExistingServer: false,
      env: { AZURITE_ACCOUNTS: `quiztest:${storageKey}` },
    },
    {
      name: 'Assistant model mock',
      command: `node tests/support/mock-assistant-model.mjs ${assistantPort}`,
      url: `http://127.0.0.1:${assistantPort}/__requests`,
      reuseExistingServer: false,
    },
    {
      name: 'Quiz API',
      command: `dotnet run --project server --artifacts-path ${artifacts} --no-launch-profile -- --urls ${backend}`,
      url: `${backend}/health`,
      reuseExistingServer: false,
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        FRIENDSQUIZ_HOST_KEY: hostKey,
        // A developer shell may have real email settings; the suite must never send mail.
        FRIENDSQUIZ_EMAIL_ENDPOINT: '',
        FRIENDSQUIZ_EMAIL_SENDER: '',
        FRIENDSQUIZ_PUBLIC_ORIGIN: '',
        Cast__ApplicationId: 'ABCD1234',
        FRIENDSQUIZ_ASSISTANT_ENDPOINT: `http://127.0.0.1:${assistantPort}`,
        FRIENDSQUIZ_ASSISTANT_DEPLOYMENT: 'mock',
        FRIENDSQUIZ_ASSISTANT_DAILY_LIMIT: '30',
        FRIENDSQUIZ_ASSISTANT_DAILY_TOKENS: '20000',
        FRIENDSQUIZ_INSIGHTS_CACHE_SECONDS: '0',
        FRIENDSQUIZ_STORAGE_CONNECTION: `DefaultEndpointsProtocol=http;AccountName=quiztest;AccountKey=${storageKey};TableEndpoint=http://127.0.0.1:${storagePort}/quiztest`,
      },
    },
    {
      name: 'Quiz frontend',
      command: `npm exec -- vite --host 127.0.0.1 --port ${frontendPort} --strictPort`,
      url: frontend,
      reuseExistingServer: false,
      env: { FRIENDSQUIZ_BACKEND: backend },
    },
  ],
});
