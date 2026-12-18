import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blurFilter, redactText, scanSecrets } from '../src/redact.mjs';

test('redactText masks common secret shapes and keeps the label', () => {
  assert.equal(
    redactText('token sk-abc123XYZ789 and key AKIA1234567890ABCDEF and gh ghp_abcdefghijklmnopqrstuvwxyz0123456789'),
    'token sk-[REDACTED] and key AKIA[REDACTED] and gh ghp_[REDACTED]',
  );
});

test('redactText masks bearer values and long hex runs', () => {
  assert.equal(redactText('Authorization: Bearer abc.def.ghi'), 'Authorization: Bearer [REDACTED]');
  assert.equal(redactText('digest 9f86d081884c7d659a2feaa0c55ad015'), 'digest [REDACTED]');
});

test('redactText leaves ordinary prose alone', () => {
  const prose = 'The issuer signs a permission slip: who, what, how much, until when.';
  assert.equal(redactText(prose), prose);
});

test('blurFilter blurs each region and overlays it back', () => {
  const filter = blurFilter([{ x: 10, y: 20, width: 100, height: 30 }], { width: 1280, height: 800 });
  assert.match(filter, /crop=100:30:10:20,boxblur=9:2:4:2\[blur0\]/);
  assert.match(filter, /\[0:v\]\[blur0\]overlay=10:20\[v0\]/);
  assert.match(filter, /\[v0\]null\[out\]/);
});

test('blurFilter chains several regions', () => {
  const filter = blurFilter(
    [{ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 20, height: 20 }],
    { width: 1280, height: 800 },
  );
  assert.match(filter, /\[v0\]crop=20:20:5:5/);
  assert.match(filter, /\[v1\]null\[out\]/);
});

test('blurFilter clamps regions to the viewport and drops empty ones', () => {
  const filter = blurFilter([{ x: -5, y: 790, width: 100, height: 100 }, { x: 0, y: 0, width: 0, height: 5 }], {
    width: 1280,
    height: 800,
  });
  assert.match(filter, /crop=95:10:0:790/);
  assert.doesNotMatch(filter, /crop=0:/);
});

test('blurFilter returns undefined when there is nothing to blur', () => {
  assert.equal(blurFilter([], { width: 1280, height: 800 }), undefined);
});

test('scanSecrets finds elements whose text contains a secret and masks the text', () => {
  const found = scanSecrets([
    { text: 'token sk-abc123XYZ789', x: 1, y: 2, width: 30, height: 10 },
    { text: 'ordinary paragraph', x: 5, y: 6, width: 40, height: 10 },
    { text: 'AKIA1234567890ABCDEF', x: 7, y: 8, width: 50, height: 10 },
  ]);
  assert.deepEqual(found, [
    { text: 'token sk-[REDACTED]', x: 1, y: 2, width: 30, height: 10 },
    { text: 'AKIA[REDACTED]', x: 7, y: 8, width: 50, height: 10 },
  ]);
});

test('scanSecrets de-duplicates the same masked region', () => {
  const one = { text: 'key AKIA1234567890ABCDEF', x: 1, y: 1, width: 10, height: 10 };
  assert.equal(scanSecrets([one, { ...one }]).length, 1);
});

test('scanSecrets ignores empty and whitespace text', () => {
  assert.deepEqual(scanSecrets([{ text: '   ', x: 0, y: 0, width: 1, height: 1 }]), []);
});
