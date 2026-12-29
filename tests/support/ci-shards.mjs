// Splits the browser regression over parallel CI jobs. Each shard is one --grep over "<file> <title>" and the last shard,
// "rest", runs everything the named shards do not match, so a new spec file or theme still runs somewhere.
//   node tests/support/ci-shards.mjs run <shard> [playwright arguments]   run one shard
//   node tests/support/ci-shards.mjs check                                 every test runs exactly once
//   node tests/support/ci-shards.mjs names                                 the shard names, as a JSON array
// The groups are balanced on the durations of a full run (about 47 minutes in total), so each shard takes 8-9 minutes.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const spec = names => `(^|[ /])(${names.join('|')})\\.spec\\.ts`;
const theme = names => `theme-contrast.*\\b(${names.join('|')}):`;

export const shards = {
  'themes-a': [theme(['party', 'neon', 'classic']), 'theme-contrast.*pixel sampler', spec(['admin-scenarios', 'cast'])],
  'themes-b': [theme(['contrast', 'lounge']), spec(['library', 'brand-art'])],
  appearance: ['theme-contrast.*global house/night appearance', spec(['minigames', 'herd'])],
  devices: [spec(['devices', 'prepared-quiz', 'start-guide'])],
  admin: [spec(['admin-support', 'assistant', 'full-table', 'contacts', 'borrel'])],
};
const named = Object.values(shards).flat().map(part => `(${part})`).join('|');
const rest = ['--grep-invert', named];
const arguments_ = name => name === 'rest' ? rest : ['--grep', shards[name].map(part => `(${part})`).join('|')];
const names = [...Object.keys(shards), 'rest'];

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const playwright = args => spawnSync(process.execPath, [cli, 'test', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });

function list(args) {
  const run = playwright(['--list', '--reporter=json', ...args]);
  if (run.status !== 0) throw new Error(`Listing the tests failed:\n${run.stdout}\n${run.stderr}`);
  const tests = new Map();
  const walk = suite => {
    for (const found of suite.specs ?? []) {
      const id = `${found.file}:${found.line}:${found.column} ${found.title}`;
      tests.set(id, (tests.get(id) ?? 0) + 1);
    }
    suite.suites?.forEach(walk);
  };
  JSON.parse(run.stdout).suites.forEach(walk);
  return tests;
}

const [command, name, ...extra] = process.argv.slice(2);

if (command === 'names') {
  console.log(JSON.stringify(names));
} else if (command === 'run' && names.includes(name)) {
  const run = spawnSync(process.execPath, [cli, 'test', ...arguments_(name), ...extra], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
} else if (command === 'check') {
  const all = list([]);
  const seen = new Map();
  for (const shard of names) {
    const tests = list(arguments_(shard));
    const count = [...tests.values()].reduce((sum, value) => sum + value, 0);
    console.log(`${shard}: ${count} tests`);
    if (count === 0) throw new Error(`Shard ${shard} matches no tests; fix its pattern in tests/support/ci-shards.mjs.`);
    for (const [id, times] of tests) seen.set(id, (seen.get(id) ?? 0) + times);
  }
  const problems = [...all].filter(([id, times]) => seen.get(id) !== times).map(([id, times]) => `${id}: expected ${times}x, found ${seen.get(id) ?? 0}x`);
  if (problems.length > 0) throw new Error(`The shards must run every test exactly once:\n${problems.join('\n')}`);
  console.log(`All ${[...all.values()].reduce((sum, value) => sum + value, 0)} tests run exactly once.`);
} else {
  console.error('Usage: ci-shards.mjs run <shard> | check | names. Shards: ' + names.join(', '));
  process.exit(2);
}
