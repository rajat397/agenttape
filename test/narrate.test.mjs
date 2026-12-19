import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { cacheKey, concatPlan, coverage, kokoroOptions, narrate, planSegments, mixArgs, segmentFilters, synthesize, GAP_MS } from '../src/narrate.mjs';

test('keeps every segment at its mark when narrations do not overlap', () => {
  const plan = planSegments([{ atMs: 0, text: 'a' }, { atMs: 5000, text: 'b' }], [1000, 1000]);
  assert.deepEqual(plan.map((p) => p.atMs), [0, 5000]);
});

test('never shifts a mark: speeds a long clip up to fit instead', () => {
  const plan = planSegments([{ atMs: 0, text: 'a' }, { atMs: 1000, text: 'b' }], [1500, 800]);
  assert.deepEqual(plan.map((p) => p.atMs), [0, 1000]);
  assert.equal(plan[0].tempo, 1.35);
  assert.equal(plan[0].durationMs, Math.round(1500 / 1.35));
});

test('reports what still overflows after the tempo cap', () => {
  const plan = planSegments([{ atMs: 0, text: 'a' }, { atMs: 1000, text: 'b' }], [1500, 800]);
  assert.equal(plan[0].overflowMs, Math.round(1500 / 1.35) - 700);
});

test('a clip that fits keeps its natural tempo', () => {
  const plan = planSegments([{ atMs: 0, text: 'a' }, { atMs: 5000, text: 'b' }], [1000, 1000]);
  assert.equal(plan[0].tempo, 1);
  assert.equal(plan[0].overflowMs, 0);
});

test('mixArgs delays each narration by its mark and mixes without normalization', () => {
  const args = mixArgs(['/tmp/a.wav', '/tmp/b.wav'], [{ atMs: 0 }, { atMs: 2000 }], '/tmp/out.wav');
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /\[0:a\]adelay=0\|0\[s0\]/);
  assert.match(graph, /\[1:a\]adelay=2000\|2000\[s1\]/);
  assert.match(graph, /amix=inputs=2:normalize=0/);
  assert.equal(args.at(-1), '/tmp/out.wav');
});

test('mixArgs pads the mix to the video length when the length is known', () => {
  const args = mixArgs(['/tmp/a.wav'], [{ atMs: 100 }], '/tmp/out.wav', { totalMs: 51000 });
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /apad=whole_dur=51000ms/);
});

test('concatPlan labels every resampled stream', () => {
  const { graph } = concatPlan(
    [{ file: 'a', pauseAfterMs: 0, pauseBeforeMs: 0 }, { file: 'b', pauseAfterMs: 0, pauseBeforeMs: 0 }],
    16000,
  );
  assert.match(graph, /\[0:a\]aresample=16000\[a0\]/);
  assert.match(graph, /\[1:a\]aresample=16000\[a1\]/);
  assert.match(graph, /\[a0\]\[a1\]concat=n=2:v=0:a=1\[out\]/);
});

test('concatPlan inserts explicit silence between items', () => {
  const { inputs, graph } = concatPlan(
    [{ file: 'a', pauseAfterMs: 300, pauseBeforeMs: 0 }, { file: 'b', pauseAfterMs: 0, pauseBeforeMs: 0 }],
    16000,
  );
  assert.ok(inputs.some((arg) => String(arg).includes('anullsrc=r=16000:cl=mono:d=0.300')));
  assert.match(graph, /concat=n=3:v=0:a=1\[out\]/);
});

test('tiny tempo changes are skipped and segment edges are faded', () => {
  assert.ok(!segmentFilters({ tempo: 0.99, volumeDb: 0 }).some((f) => f.startsWith('atempo')));
  assert.ok(segmentFilters({ tempo: 0.9, volumeDb: 0 }).some((f) => f.startsWith('atempo')));
  assert.ok(segmentFilters({ tempo: 1, volumeDb: 1 }).some((f) => f.startsWith('afade')));
});

test('mixArgs never pads unbounded: without a length the mix ends with the last clip', () => {
  const args = mixArgs(['/tmp/a.wav'], [{ atMs: 100 }], '/tmp/out.wav');
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.doesNotMatch(graph, /apad/);
});

test('a mark before the recording start is clamped, never negative', () => {
  const plan = planSegments([{ atMs: -400, text: 'a' }], [1000]);
  assert.equal(plan[0].atMs, 0);
});

test('mixArgs speeds a clip with atempo when the plan asks for it', () => {
  const args = mixArgs(['/tmp/a.wav'], [{ atMs: 0, tempo: 1.2 }], '/tmp/out.wav');
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /\[0:a\]atempo=1\.2,adelay=0\|0\[s0\]/);
});

test('mixArgs normalizes loudness and resamples to 48 kHz', () => {
  const args = mixArgs(['/tmp/a.wav'], [{ atMs: 0 }], '/tmp/out.wav');
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /loudnorm=I=-16/);
  assert.match(graph, /aresample=48000/);
});

test('coverage is spoken time over the whole recording', () => {
  assert.equal(coverage([{ durationMs: 1000 }, { durationMs: 500 }], 3000), 0.5);
  assert.equal(coverage([], 3000), 0);
});

test('a line that cannot fit even at max tempo is skipped, not overlapped', () => {
  const plan = planSegments([{ atMs: 0, text: 'long' }, { atMs: 1000, text: 'b' }], [5000, 800]);
  assert.equal(plan[0].skipped, true);
  assert.equal(plan[1].skipped, false);
});

test('mixArgs leaves skipped clips out of the mix', () => {
  const plan = planSegments([{ atMs: 0, text: 'long' }, { atMs: 1000, text: 'b' }], [5000, 800]);
  const args = mixArgs(['/tmp/a.wav', '/tmp/b.wav'], plan, '/tmp/out.wav');
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.doesNotMatch(graph, /\[0:a\]/);
  assert.match(graph, /amix=inputs=1/);
});

test('narrate reuses pre-synthesized clips instead of speaking again', async () => {
  // Clips recorded live during the run must be mixed as-is, not regenerated.
  const result = await narrate(
    [{ atMs: 0, text: 'a', clip: '/tmp/missing-a.wav' }, { atMs: 2000, text: 'b', clip: '/tmp/missing-b.wav' }],
    { engine: 'flite', reuseClips: true, dryRun: true },
  );
  assert.equal(result.engine, 'pre-synthesized');
  assert.deepEqual(result.plan.map((p) => p.text), ['a', 'b']);
});

test('kokoroOptions defaults to a measured storyteller pace', () => {
  assert.deepEqual(kokoroOptions({}), { voice: 'af_heart', speed: 0.92 });
});

test('kokoroOptions clamps speed to what stays intelligible', () => {
  assert.equal(kokoroOptions({ speed: 0.1 }).speed, 0.7);
  assert.equal(kokoroOptions({ speed: 3 }).speed, 1.1);
  assert.equal(kokoroOptions({ voice: 'bf_emma', speed: 0.9 }).voice, 'bf_emma');
});

test('a missing ffmpeg during speech synthesis is a typed, retryable error', async () => {
  process.env.AGENTTAPE_CACHE_DIR = mkdtempSync(join(tmpdir(), 'agenttape-cache-'));
  const path = process.env.PATH;
  process.env.PATH = '/nonexistent';
  try {
    await assert.rejects(
      synthesize(['one line'], { engine: 'flite' }),
      (error) => error.code === 'FFMPEG_MISSING' && error.retryable === true,
    );
  } finally {
    process.env.PATH = path;
  }
});

test('cacheKey is stable for the same speech and different for any changed input', () => {
  const base = { text: 'hello', engine: 'kokoro', voice: 'af_heart', speed: 0.92, version: '0.11.0' };
  assert.equal(cacheKey(base), cacheKey({ ...base }));
  assert.match(cacheKey(base), /^[a-f0-9]{64}$/);
  for (const change of [{ voice: 'bf_emma' }, { speed: 0.85 }, { engine: 'flite' }, { pace: 'narration-v1' }, { text: 'other' }, { version: '0.12.0' }]) {
    assert.notEqual(cacheKey({ ...base, ...change }), cacheKey(base), JSON.stringify(change));
  }
});

test('a cached clip is reused without ffmpeg', async (t) => {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('ffmpeg unavailable');
  const cache = mkdtempSync(join(tmpdir(), 'agenttape-cache-'));
  process.env.AGENTTAPE_CACHE_DIR = cache;
  try {
    const first = await synthesize(['cache me once'], { engine: 'flite' });
    const path = process.env.PATH;
    process.env.PATH = '/nonexistent';
    try {
      assert.deepEqual(await synthesize(['cache me once'], { engine: 'flite' }), first);
    } finally {
      process.env.PATH = path;
    }
  } finally {
    delete process.env.AGENTTAPE_CACHE_DIR;
  }
});
