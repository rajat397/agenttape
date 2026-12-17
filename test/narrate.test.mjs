import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSegments, mixArgs, GAP_MS } from '../src/narrate.mjs';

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
