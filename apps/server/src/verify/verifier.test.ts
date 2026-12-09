import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canShip } from '@vendi/shared';
import { verify, globToRegExp, type Exec, type VerifyInput } from './verifier.ts';

const exec: Exec = async (cmd, cwd) => {
  try { return { stdout: execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), exitCode: 0 }; }
  catch (e: any) { return { stdout: e.stdout ?? '', exitCode: e.status ?? 1 }; }
};
const okCritic = async () => ({ matchesRequest: true, summary: 'Matches.', risks: [] as string[] });

function freshRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vendi-'));
  const sh = (c: string) => execSync(c, { cwd: dir, stdio: 'ignore' });
  sh('git init -q && git config user.email a@b && git config user.name t');
  fs.writeFileSync(`${dir}/index.html`, '<h1>Hi</h1>');
  fs.mkdirSync(`${dir}/src`); fs.writeFileSync(`${dir}/src/App.tsx`, 'x');
  sh('git add -A && git commit -qm init');
  const baseSha = execSync('git rev-parse HEAD', { cwd: dir, encoding: 'utf8' }).trim();
  return { dir, baseSha };
}
const run = (over: Partial<VerifyInput> & { dir: string; baseSha: string }) =>
  verify({ exec, cwd: over.dir, request: 'make heading bigger', critic: okCritic, ...over });

test('no edits -> nothing_changed', async () => {
  const r = freshRepo(); assert.equal((await run(r)).verdict, 'nothing_changed');
});
test('brand-new untracked file is detected (not just edits)', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/src/New.tsx`, 'y');
  const v = await run({ ...r, allowedFilePatterns: ['src/**'] });
  assert.deepEqual(v.filesChanged, ['src/New.tsx']); assert.equal(v.verdict, 'ready');
});
test('clean in-scope change with passing critic -> ready', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/index.html`, '<h1 style="font-size:3rem">Hi</h1>');
  assert.equal((await run({ ...r, allowedFilePatterns: ['*.html'] })).verdict, 'ready');
});
test('sensitive path -> needs_dev_review', async () => {
  const r = freshRepo(); fs.mkdirSync(`${r.dir}/auth`); fs.writeFileSync(`${r.dir}/auth/login.ts`, 'z');
  assert.equal((await run(r)).verdict, 'needs_dev_review');
});
test('file outside allowedFilePatterns -> blocked', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/index.html`, 'changed');
  const v = await run({ ...r, allowedFilePatterns: ['src/**'] });
  assert.equal(v.verdict, 'blocked'); assert.deepEqual(v.outOfScope, ['index.html']);
});
test('failing tests -> needs_dev_review', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/index.html`, 'c');
  const v = await run({ ...r, testCmd: 'exit 1' }); assert.equal(v.verdict, 'needs_dev_review'); assert.equal(v.tests, 'failed');
});
test('critic can only downgrade: mismatch -> needs_dev_review', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/index.html`, 'c');
  const v = await run({ ...r, critic: async () => ({ matchesRequest: false, summary: 'Different.', risks: [] }) });
  assert.equal(v.verdict, 'needs_dev_review');
});
test('fails closed: missing or crashing critic can never be ready', async () => {
  const r = freshRepo(); fs.writeFileSync(`${r.dir}/index.html`, 'c');
  assert.equal((await run({ ...r, critic: undefined })).verdict, 'needs_dev_review');
  assert.equal((await run({ ...r, critic: async () => { throw new Error('down'); } })).verdict, 'needs_dev_review');
});
test('glob matching', () => {
  assert.ok(globToRegExp('src/**/*.tsx').test('src/a/b/C.tsx'));
  assert.ok(globToRegExp('**/*.html').test('index.html'));
  assert.ok(!globToRegExp('src/**').test('index.html'));
});
test('canShip policy matrix', () => {
  assert.equal(canShip('ready', 'main', 'ADMIN').ok, false);
  assert.equal(canShip('ready', 'main', 'MEMBER').ok, false);
  assert.equal(canShip('needs_dev_review', 'main', 'ADMIN').ok, false);
  assert.equal(canShip('needs_dev_review', 'pr', 'MEMBER').ok, true);
  assert.equal(canShip('blocked', 'pr', 'ADMIN').ok, false);
  assert.equal(canShip('nothing_changed', 'pr', 'ADMIN').ok, false);
});
