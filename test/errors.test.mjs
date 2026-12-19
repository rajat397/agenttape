import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AgentTapeError, errorEnvelope, exitCode, successEnvelope } from '../src/errors.mjs';

test('a success envelope carries the contract version, command and flat data', () => {
  assert.deepEqual(successEnvelope('record', { video: 'demo.mp4' }), {
    contract: 1, ok: true, command: 'record', video: 'demo.mp4',
  });
});

test('an error envelope carries a stable code, message and retryability', () => {
  const envelope = errorEnvelope('check', new AgentTapeError('MANIFEST_INVALID', 'bad manifest', { retryable: false }));
  assert.deepEqual(envelope, {
    contract: 1, ok: false, command: 'check',
    error: { code: 'MANIFEST_INVALID', message: 'bad manifest', retryable: false },
  });
});

test('an unexpected error becomes a typed envelope, never a stack trace', () => {
  const envelope = errorEnvelope('record', new Error('boom'));
  assert.equal(envelope.error.code, 'INTERNAL');
  assert.equal(envelope.error.message, 'boom');
});

test('exit codes separate success, failure, usage and unverified', () => {
  assert.equal(exitCode(undefined), 0);
  assert.equal(exitCode(new AgentTapeError('USAGE', 'nope')), 2);
  assert.equal(exitCode(new AgentTapeError('FFMPEG_FAILED', 'nope')), 1);
  assert.equal(exitCode(new AgentTapeError('UNVERIFIED', 'nope')), 3);
});

test('every error code thrown in src is declared, so the table cannot drift', async () => {
  const { CODES } = await import('../src/errors.mjs');
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../src/', import.meta.url);
  const used = new Set();
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.mjs'))) {
    for (const match of readFileSync(new URL(file, dir), 'utf8').matchAll(/new AgentTapeError\('([A-Z_]+)'/g)) used.add(match[1]);
  }
  assert.ok(used.size > 0);
  for (const code of used) assert.ok(CODES.includes(code), `${code} is thrown but not declared in CODES`);
});
