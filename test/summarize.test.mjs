import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, flatten, diff, freshText, headline, sentence, visibleText } from '../src/summarize.mjs';

const snap = (children) => ({ root: { role: 'WebArea', name: 'Page', children } });

test('flatten keeps role, name, text and state for every node', () => {
  const flat = flatten(snap([
    { role: 'heading', name: 'Journey', children: [] },
    { role: 'checkbox', name: 'Pause', checked: true },
  ]));
  assert.deepEqual(flat, [
    { role: 'WebArea', name: 'Page', text: '', state: '' },
    { role: 'heading', name: 'Journey', text: '', state: '' },
    { role: 'checkbox', name: 'Pause', text: '', state: 'checked=true' },
  ]);
});

test('diff names what appeared, disappeared and which counter moved', () => {
  const before = snap([{ role: 'status', name: '07 / 08' }, { role: 'button', name: 'Next' }]);
  const after = snap([{ role: 'status', name: '08 / 08' }, { role: 'button', name: 'Next' }, { role: 'dialog', name: 'Branch' }]);
  const result = diff(before, after);
  assert.deepEqual(result.appeared.map((n) => n.name), ['08 / 08', 'Branch']);
  assert.deepEqual(result.removed.map((n) => n.name), ['07 / 08']);
  assert.deepEqual(result.counters, [{ from: '07 / 08', to: '08 / 08' }]);
});

test('sentence prefers the counter change over generic appeared text', () => {
  const before = snap([{ role: 'status', name: '07 / 08' }]);
  const after = snap([{ role: 'status', name: '08 / 08' }]);
  assert.equal(sentence(diff(before, after)), 'The counter moved to 08 / 08.');
});

test('sentence describes a newly appeared region by role and name', () => {
  const before = snap([]);
  const after = snap([{ role: 'dialog', name: 'Branch' }]);
  assert.equal(sentence(diff(before, after)), 'A dialog "Branch" appeared.');
});

test('sentence describes a disabled control instead of noise', () => {
  const before = snap([{ role: 'button', name: 'Next' }]);
  const after = snap([{ role: 'button', name: 'Next', disabled: true }]);
  assert.equal(sentence(diff(before, after)), 'Next is now disabled.');
});

test('sentence stays honest when nothing visible changed', () => {
  const before = snap([{ role: 'button', name: 'Next' }]);
  assert.equal(sentence(diff(before, before)), 'The page stayed the same.');
});

test('flatten drops nodes outside the viewport when boxes are known', () => {
  const snapshot = snap([
    { role: 'button', name: 'Visible', box: { x: 10, y: 10, width: 80, height: 20 } },
    { role: 'button', name: 'Below', box: { x: 10, y: 900, width: 80, height: 20 } },
    { role: 'button', name: 'NoBox' },
  ]);
  const flat = flatten(snapshot, { viewport: { width: 1280, height: 800 } });
  assert.deepEqual(flat.map((n) => n.name), ['Page', 'Visible', 'NoBox']);
});

test('explain prefers the newly shown heading over widget state', () => {
  const before = snap([{ role: 'button', name: 'Next', disabled: false }]);
  const after = snap([{ role: 'heading', name: 'Delegation certificate' }, { role: 'button', name: 'Next', disabled: true }]);
  assert.equal(explain(before, after), 'Now showing "Delegation certificate".');
});

test('explain falls back to the current headline when only state changed', () => {
  const before = snap([{ role: 'heading', name: 'Evidence bundle' }, { role: 'button', name: 'Next' }]);
  const after = snap([{ role: 'heading', name: 'Evidence bundle' }, { role: 'button', name: 'Next', disabled: true }]);
  assert.equal(explain(before, after), 'On screen: "Evidence bundle".');
});

test('visibleText lists what is readable, in document order', () => {
  const snapshot = snap([
    { role: 'heading', name: 'Journey' },
    { role: 'paragraph', text: 'A principal signs a mandate.' },
    { role: 'button', name: 'Next' },
    { role: 'button', name: 'Below', box: { x: 0, y: 900, width: 10, height: 10 } },
  ]);
  assert.deepEqual(visibleText(snapshot, { viewport: { width: 1280, height: 800 } }), [
    'Page', 'Journey', 'A principal signs a mandate.', 'Next',
  ]);
});

test('freshText lists only text that was not on screen before', () => {
  const before = snap([{ role: 'heading', name: 'Journey' }]);
  const after = snap([{ role: 'heading', name: 'Journey' }, { role: 'paragraph', text: 'A delegation certificate is issued.' }]);
  assert.deepEqual(freshText(before, after), ['A delegation certificate is issued.']);
});
