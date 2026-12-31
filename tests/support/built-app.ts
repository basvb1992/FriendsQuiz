import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, test as base, type BrowserContext } from '@playwright/test';

// The suite runs against Vite, which serves its own HTML and sends none of the security headers. The server that production runs is
// what sets them, so these specs build the client once and serve it through that same server (a second instance next to the one
// Playwright already started, with the built client as its web root). They use it as their baseURL.
const offset = Number(process.env.FRIENDSQUIZ_E2E_PORT_OFFSET ?? 0);
const artifacts = offset ? `.artifacts/test-${offset}` : '.artifacts/test';
const clientOut = `.artifacts/security-client${offset ? `-${offset}` : ''}`;

export type BuiltApp = { url: string; webRoot: string; stop: () => Promise<void> };

let build: string | undefined;

// The prerender plugin joins the output folder to the Vite root, so the folder is passed relative to client/.
function builtClient() {
  if (build) return build;
  const result = spawnSync(process.execPath, [path.resolve('node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', path.posix.join('..', clientOut), '--emptyOutDir'],
    { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (result.status !== 0) throw new Error(`vite build failed:\n${result.stdout}\n${result.stderr}`);
  return build = path.resolve(clientOut);
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

// Starts the API that Playwright built for the suite, with the built client as web root, against the same Azurite and mocks as the main instance.
export async function launchBuiltApp(extraEnvironment: Record<string, string> = {}): Promise<BuiltApp> {
  const webRoot = builtClient();
  const assembly = path.resolve(artifacts, 'bin', 'FriendsQuiz.Api', 'debug', 'FriendsQuiz.Api.dll');
  if (!existsSync(assembly)) throw new Error(`${assembly} is missing; the Quiz API web server of playwright.config.ts builds it.`);
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const storage = `DefaultEndpointsProtocol=http;AccountName=quiztest;AccountKey=${process.env.FRIENDSQUIZ_E2E_STORAGE_KEY};TableEndpoint=http://127.0.0.1:${10102 + offset}/quiztest`;
  let output = '';
  const child: ChildProcess = spawn('dotnet', [assembly, '--urls', url], {
    cwd: path.resolve('server'),
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Development',
      ASPNETCORE_WEBROOT: webRoot,
      FRIENDSQUIZ_HOST_KEY: process.env.FRIENDSQUIZ_E2E_HOST_KEY,
      FRIENDSQUIZ_EMAIL_ENDPOINT: '',
      FRIENDSQUIZ_EMAIL_SENDER: '',
      FRIENDSQUIZ_PUBLIC_ORIGIN: '',
      FRIENDSQUIZ_CSP_REPORT_ONLY: '',
      Cast__ApplicationId: 'ABCD1234',
      FRIENDSQUIZ_ASSISTANT_ENDPOINT: `http://127.0.0.1:${process.env.FRIENDSQUIZ_E2E_ASSISTANT_PORT}`,
      FRIENDSQUIZ_ASSISTANT_DEPLOYMENT: 'mock',
      FRIENDSQUIZ_INSIGHTS_CACHE_SECONDS: '0',
      FRIENDSQUIZ_STORAGE_CONNECTION: storage,
      ...extraEnvironment,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout!.on('data', chunk => { output = (output + chunk).slice(-4000); });
  child.stderr!.on('data', chunk => { output = (output + chunk).slice(-4000); });
  const exited = new Promise<never>((_, reject) => child.once('exit', code => reject(new Error(`The built app exited with ${code}:\n${output}`))));
  const ready = (async () => {
    for (let attempt = 0; attempt < 120; attempt++) {
      try { if ((await fetch(`${url}/health`)).ok) return; } catch { /* not listening yet */ }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error(`The built app did not become ready:\n${output}`);
  })();
  try {
    await Promise.race([ready, exited]);
  } catch (error) {
    child.kill();
    throw error;
  }
  exited.catch(() => undefined);
  return {
    url, webRoot,
    stop: async () => {
      if (child.exitCode !== null) return;
      const closed = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await closed;
    },
  };
}

const violationBinding = '__securityViolation';
// A blocked request is reported three ways, and any of them is a failure: the event, the console message and the failed request.
const consolePattern = /Content Security Policy|Refused to (?:load|frame|connect|apply|execute|create|run|send)|violates the following|Permissions policy violation|Permissions-Policy/i;

export type Guard = { problems: string[]; watch: (context: BrowserContext) => Promise<void> };

// Every page of the context reports its Content-Security-Policy violations. A guard fixture fails the test when there was one.
// The default context is watched at once; a test that opens its own context (a phone, a TV) passes it to watch before its first page.
function guardOf(): Guard {
  const problems: string[] = [];
  const watched = new WeakSet<BrowserContext>();
  const watch = async (context: BrowserContext) => {
    if (watched.has(context)) return;
    watched.add(context);
    await context.exposeBinding(violationBinding, (source, report: string) => { problems.push(`${report} (on ${source.page.url()})`); });
    await context.addInitScript(binding => {
      window.addEventListener('securitypolicyviolation', event => {
        const report = (window as unknown as Record<string, (text: string) => void>)[binding];
        report(`${event.disposition} ${event.effectiveDirective} blocked ${event.blockedURI || 'inline'}${event.sample ? ` "${event.sample}"` : ''}`);
      }, true);
    }, violationBinding);
    context.on('console', message => {
      if (consolePattern.test(message.text())) problems.push(`console ${message.type()}: ${message.text()} (on ${message.page()?.url()})`);
    });
    context.on('requestfailed', request => {
      if (/BLOCKED_BY_CSP/.test(request.failure()?.errorText ?? '')) problems.push(`blocked request ${request.url()}`);
    });
  };
  return { problems, watch };
}

export const test = base.extend<{ guard: Guard }, { built: BuiltApp }>({
  built: [async ({}, use) => {
    const app = await launchBuiltApp();
    try { await use(app); } finally { await app.stop(); }
  }, { scope: 'worker', timeout: 300_000 }],
  baseURL: async ({ built }, use) => { await use(built.url); },
  guard: async ({}, use) => {
    const guard = guardOf();
    await use(guard);
    expect(guard.problems, 'Content-Security-Policy violations').toEqual([]);
  },
  context: async ({ context, guard }, use) => {
    await guard.watch(context);
    await use(context);
  },
});

export { expect };
