import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/agenttape', import.meta.url));
const ffmpegAvailable = spawnSync('ffmpeg', ['-version']).status === 0;

test('--dry-run prints the resolved plan and never launches the browser', (t) => {
  if (!ffmpegAvailable) return t.skip('ffmpeg unavailable for speech synthesis');
  const dir = mkdtempSync(join(tmpdir(), 'agenttape-dry-'));
  const actions = join(dir, 'actions.json');
  writeFileSync(actions, JSON.stringify([{ op: 'goto', url: 'file:///x', narration: 'Hello there, this is a plan.' }]));
  const out = join(dir, 'never.mp4');
  const result = spawnSync(process.execPath, [cli, 'record', actions, '--out', out, '--dry-run', '--tts', 'flite'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.dryRun, true);
  assert.equal(envelope.plan[0].text, 'Hello there, this is a plan.');
  assert.ok(envelope.plan[0].durationMs > 0);
  assert.ok(envelope.estimatedMs > 0);
  assert.equal(existsSync(out), false);
  assert.ok(envelope.defaults.viewport);
});

test('--dry-run reports auto lines as resolved at run time', (t) => {
  if (!ffmpegAvailable) return t.skip('ffmpeg unavailable');
  const dir = mkdtempSync(join(tmpdir(), 'agenttape-dry-'));
  const actions = join(dir, 'actions.json');
  writeFileSync(actions, JSON.stringify([{ op: 'goto', url: 'file:///x', narration: 'auto' }]));
  const result = spawnSync(process.execPath, [cli, 'record', actions, '--out', join(dir, 'n.mp4'), '--dry-run', '--tts', 'flite'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(JSON.parse(result.stdout).plan[0].text, /resolved at run time/);
});
