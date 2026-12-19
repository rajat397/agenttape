import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, assessPacing, estimateDurationMs, getProfile, planPacing, segmentText } from '../src/pace.mjs';

test('segments on sentences and records the boundary class', () => {
  const segments = segmentText('One idea. A second idea! And a third?\n\nNew paragraph.');
  assert.equal(segments.length, 4);
  assert.equal(segments[0].text, 'One idea.');
  assert.equal(segments[0].boundary, 'sentence');
  assert.equal(segments[1].boundary, 'exclamation');
  assert.equal(segments[2].boundary, 'paragraph');
  assert.equal(segments.at(-1).boundary, 'end');
});

test('plan is deterministic', () => {
  assert.deepEqual(planPacing('Ship it. It is fast.'), planPacing('Ship it. It is fast.'));
});

test('the pause table is data, not code', () => {
  const profile = {
    ...PROFILES['narration-v1'],
    pausesMs: { ...PROFILES['narration-v1'].pausesMs, sentence: 1234 },
  };
  const plan = planPacing('One. Two.', profile);
  assert.equal(plan.segments[0].pauseAfterMs, 1234);
});

test('the payoff segment slows down and gets a pause before it', () => {
  const plan = planPacing('Context here. The number is 42.');
  const last = plan.segments.at(-1);
  assert.ok(last.tempo < 1);
  assert.ok(last.pauseBeforeMs >= plan.profile.pausesMs.reveal);
});

test('a segment carrying a number is emphasized', () => {
  const plan = planPacing('It took 3 seconds. No more.');
  assert.equal(plan.segments[0].emphasis, 'moderate');
  assert.ok(plan.segments[0].volumeDb > 0);
});

test('tempo is clamped to the profile range', () => {
  const profile = {
    ...PROFILES['narration-v1'],
    emphasis: { strong: { tempo: 0.1, volumeDb: 4 }, moderate: { tempo: 0.95, volumeDb: 1 } },
  };
  const plan = planPacing('Wow! It took 3.', profile);
  for (const segment of plan.segments) {
    assert.ok(segment.tempo >= 0.85 && segment.tempo <= 1.15, `tempo ${segment.tempo}`);
  }
});

test('wpm is a planning input, not a measured duration', () => {
  const plan = planPacing('A short line.');
  assert.equal(plan.targetWpm, 155);
  assert.ok(estimateDurationMs(plan) > 0);
});

test('profile lookup is explicit and fails loudly on an unknown name', () => {
  assert.equal(getProfile('narration-v1').name, 'narration-v1');
  assert.throws(() => getProfile('nope'), /unknown pace profile/);
});

test('assessPacing passes an in-band narration', () => {
  const marks = [{ text: Array(10).fill('word').join(' '), durationMs: 4000 }];
  const report = assessPacing(marks, 4600); // 150 wpm, 13% silence
  assert.equal(report.wpm, 150);
  assert.deepEqual(report.warnings, []);
});

test('assessPacing flags a rate outside the band', () => {
  const marks = [{ text: 'one two three four', durationMs: 4000 }]; // 60 wpm
  const report = assessPacing(marks, 4000);
  assert.equal(report.wpm, 60);
  assert.ok(report.warnings.some((w) => w.startsWith('rate')));
});

test('assessPacing flags too little silence', () => {
  const marks = [{ text: Array(10).fill('word').join(' '), durationMs: 4000 }];
  const report = assessPacing(marks, 4000); // 0 silence
  assert.ok(report.warnings.some((w) => w.startsWith('silence')));
});
