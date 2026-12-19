import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/agenttape', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const envelope = (result) => JSON.parse(result.stdout);

test('no arguments is a usage error with a JSON envelope on stdout', () => {
  const result = run();
  assert.equal(result.status, 2);
  const output = envelope(result);
  assert.equal(output.contract, 1);
  assert.equal(output.ok, false);
  assert.equal(output.error.code, 'USAGE');
});

test('an unknown command is a usage error', () => {
  const result = run('wat');
  assert.equal(result.status, 2);
  assert.equal(envelope(result).error.code, 'USAGE');
});

test('record without an existing actions file is a usage error', () => {
  const result = run('record', '/nonexistent/actions.json', '--out', join(tmpdir(), 'x.mp4'));
  assert.equal(result.status, 2);
  assert.equal(envelope(result).error.code, 'USAGE');
});

test('check on a missing manifest is a usage error', () => {
  const result = run('check', '/nonexistent/manifest.json');
  assert.equal(result.status, 2);
  assert.equal(envelope(result).error.code, 'USAGE');
});

test('check on a corrupt manifest is a typed runtime error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agenttape-cli-'));
  const file = join(dir, 'broken.agenttape.json');
  writeFileSync(file, 'not json');
  const result = run('check', file);
  assert.equal(result.status, 1);
  const output = envelope(result);
  assert.equal(output.ok, false);
  assert.equal(output.error.code, 'MANIFEST_INVALID');
});

test('stdout is exactly one JSON object even when stderr has logs', () => {
  const result = run('check', '/nonexistent/manifest.json');
  assert.doesNotThrow(() => JSON.parse(result.stdout));
});
