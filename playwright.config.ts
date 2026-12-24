import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY ??= randomBytes(24).toString('hex');
const storageKey = randomBytes(32).toString('base64');
const storagePort = 10102;
const backend = 'http://127.0.0.1:15075';
const frontend = 'http://127.0.0.1:15173';

export default defineConfig({
  testDir: 'tests',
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
      name: 'Quiz API',
      command: `dotnet run --project server --artifacts-path .artifacts/test --no-launch-profile -- --urls ${backend}`,
      url: `${backend}/health`,
      reuseExistingServer: false,
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        FRIENDSQUIZ_HOST_KEY: hostKey,
        FRIENDSQUIZ_STORAGE_CONNECTION: `DefaultEndpointsProtocol=http;AccountName=quiztest;AccountKey=${storageKey};TableEndpoint=http://127.0.0.1:${storagePort}/quiztest`,
      },
    },
    {
      name: 'Quiz frontend',
      command: 'npm exec -- vite --host 127.0.0.1 --port 15173 --strictPort',
      url: frontend,
      reuseExistingServer: false,
      env: { FRIENDSQUIZ_BACKEND: backend },
    },
  ],
});
