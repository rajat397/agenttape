import { test } from 'node:test';
import assert from 'node:assert/strict';
import { substitutePreview } from '../src/preview.mjs';

test('replaces every {{PREVIEW_URL}} placeholder in the actions JSON', () => {
  const input = JSON.stringify([
    { op: 'goto', url: '{{PREVIEW_URL}}' },
    { op: 'click', selector: '#next', narration: 'Going to {{PREVIEW_URL}} now.' },
  ]);
  const output = JSON.parse(substitutePreview(input, 'http://127.0.0.1:4173/'));
  assert.equal(output[0].url, 'http://127.0.0.1:4173/');
  assert.equal(output[1].narration, 'Going to http://127.0.0.1:4173/ now.');
});

test('leaves the file alone when there is no placeholder', () => {
  const input = '[{"op":"goto","url":"https://example.com"}]';
  assert.equal(substitutePreview(input, 'http://127.0.0.1:4173/'), input);
});

test('without a preview URL the placeholder is an error, not a literal URL', () => {
  assert.throws(() => substitutePreview('[{"op":"goto","url":"{{PREVIEW_URL}}"}]', ''), /\{\{PREVIEW_URL\}\}/);
});
