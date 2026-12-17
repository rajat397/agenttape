import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreNarration } from '../src/verify.mjs';

const ocr = 'The counter moved to 08 / 08. A dialog Branch appeared.';

test('passes when every number in the narration is on screen', () => {
  const score = scoreNarration('The counter moved to 08 / 08.', ocr);
  assert.equal(score.pass, true);
  assert.deepEqual(score.hard, ['08 / 08']);
});

test('fails when a narrated number is not on screen', () => {
  const score = scoreNarration('The counter moved to 09 / 08.', ocr);
  assert.equal(score.pass, false);
  assert.deepEqual(score.missing, ['09 / 08']);
});

test('scores soft words by overlap with the screen text', () => {
  const score = scoreNarration('A dialog Branch appeared.', ocr);
  assert.equal(score.pass, true);
  assert.deepEqual(score.soft, { matched: 3, total: 3 });
});

test('a narration about nothing on screen fails the soft threshold', () => {
  const score = scoreNarration('The payment receipt downloaded.', ocr);
  assert.equal(score.pass, false);
});

test('normalizes OCR confusions and case before matching', () => {
  const score = scoreNarration('The counter moved to O8.', 'the counter moved to 08');
  assert.equal(score.pass, true);
});

test('an empty OCR read is reported unchecked, never passed', () => {
  const score = scoreNarration('The counter moved to 08 / 08.', '');
  assert.equal(score.pass, false);
  assert.equal(score.unchecked, true);
});
