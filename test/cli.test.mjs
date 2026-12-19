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

test('doctor reports capabilities as an envelope and exits 0', () => {
  const result = run('doctor');
  assert.equal(result.status, 0);
  const output = envelope(result);
  assert.equal(output.contract, 1);
  assert.equal(output.ok, true);
  assert.equal(output.command, 'doctor');
  assert.equal(typeof output.capabilities.ffmpeg.available, 'boolean');
  assert.ok(Array.isArray(output.degraded));
});

test('doctor degrades honestly when the PATH has no ffmpeg', () => {
  const result = spawnSync(process.execPath, [cli, 'doctor'], { encoding: 'utf8', env: { ...process.env, PATH: '/nonexistent' } });
  assert.equal(result.status, 0);
  const output = envelope(result);
  assert.equal(output.capabilities.ffmpeg.available, false);
  assert.ok(output.degraded.includes('ffmpeg'));
});

test('a valid MP4 with no embedded manifest is reported as a legacy artifact', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenttape-cli-'));
  const file = join(dir, 'legacy.mp4');
  const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=1', '-pix_fmt', 'yuv420p', file]);
  if (made.status !== 0) return t.skip('ffmpeg unavailable');
  const result = run('check', file);
  assert.equal(result.status, 3);
  assert.equal(envelope(result).error.code, 'MANIFEST_ABSENT');
});
