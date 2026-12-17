import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSrt, toVtt } from '../src/captions.mjs';

const plan = [
  { atMs: 0, durationMs: 2500, text: 'Begin opens the journey.' },
  { atMs: 6865, durationMs: 1200, text: 'Scroll to the start.' },
];

test('toSrt numbers cues with comma-millisecond timestamps', () => {
  assert.equal(toSrt(plan), [
    '1', '00:00:00,000 --> 00:00:02,500', 'Begin opens the journey.', '',
    '2', '00:00:06,865 --> 00:00:08,065', 'Scroll to the start.', '',
  ].join('\n'));
});

test('toVtt writes a WEBVTT header and dot-millisecond timestamps', () => {
  assert.equal(toVtt(plan), [
    'WEBVTT', '',
    '00:00:00.000 --> 00:00:02.500', 'Begin opens the journey.', '',
    '00:00:06.865 --> 00:00:08.065', 'Scroll to the start.', '',
  ].join('\n'));
});

test('a cue without a measured duration gets a minimum readable length', () => {
  const srt = toSrt([{ atMs: 1000, text: 'Short.' }]);
  assert.match(srt, /00:00:01,000 --> 00:00:03,000/);
});
