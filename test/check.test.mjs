import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkManifest } from '../src/check.mjs';

const manifest = {
  format: 'agenttape/1',
  video: { path: 'demo.mp4', sha256: 'abc', durationMs: 5000 },
  sync: { m1: 0, t1: 0.2, rate: 1, method: 'flash-uavg' },
  marks: [
    { atMs: 100, durationMs: 1000, text: 'The counter moved to 08 / 08.', verifiedBy: 'ocr' },
    { atMs: 2000, durationMs: 1000, text: 'Step 04 / 08', verifiedBy: 'page-dom', box: { x: 0, y: 0, width: 10, height: 10 } },
  ],
};

const deps = (overrides = {}) => ({
  sha256: () => 'abc',
  probe: () => ({ durationMs: 5000 }),
  ocr: async () => 'the counter moved to 08 / 08',
  ...overrides,
});

test('a matching run passes', async () => {
  const report = await checkManifest(manifest, deps());
  assert.equal(report.pass, true);
  assert.deepEqual(report.marks.map((mark) => mark.status), ['pass', 'capture-time']);
});

test('a changed video fails on the hash', async () => {
  const report = await checkManifest(manifest, deps({ sha256: () => 'other' }));
  assert.equal(report.pass, false);
  assert.ok(report.problems.some((problem) => problem.includes('sha256')));
});

test('a duration mismatch beyond tolerance fails, within tolerance passes', async () => {
  assert.equal((await checkManifest(manifest, deps({ probe: () => ({ durationMs: 5000 + 500 }) }))).pass, false);
  assert.equal((await checkManifest(manifest, deps({ probe: () => ({ durationMs: 5000 + 150 }) }))).pass, true);
});

test('an OCR line whose words are not on screen fails, and never becomes a pass when OCR is unavailable', async () => {
  const mismatch = await checkManifest(manifest, deps({ ocr: async () => 'nothing relevant' }));
  assert.equal(mismatch.pass, false);
  assert.equal(mismatch.marks[0].status, 'fail');

  const unavailable = await checkManifest(manifest, deps({ ocr: undefined }));
  assert.equal(unavailable.pass, true);
  assert.equal(unavailable.marks[0].status, 'unchecked');
  assert.equal(unavailable.marks[1].status, 'capture-time');
});

test('a mark verified at capture time is reported as such, not re-passed', async () => {
  const report = await checkManifest(manifest, deps());
  assert.equal(report.marks[1].status, 'capture-time');
});

test('an invalid manifest is rejected before any check runs', async () => {
  const report = await checkManifest({ format: 'nope' }, deps());
  assert.equal(report.pass, false);
  assert.equal(report.marks, undefined);
  assert.ok(report.problems.length > 0);
});

test('a page-dom mark reports its DOM snippet so a human can spot-check it', async () => {
  const withDom = {
    ...manifest,
    marks: [{ atMs: 2000, durationMs: 1000, text: 'Step 04 / 08', verifiedBy: 'page-dom',
      dom: { selector: '#journey-count', text: '04 / 08' } }],
  };
  const report = await checkManifest(withDom, deps());
  assert.deepEqual(report.marks[0], {
    atMs: 2000, status: 'capture-time', dom: { selector: '#journey-count', text: '04 / 08' },
  });
});

test('an embedded manifest has no file hash to check, and says so instead of passing it', async () => {
  const embedded = { ...manifest, video: { path: 'demo.mp4', durationMs: 5000 } };
  const report = await checkManifest(embedded, deps());
  assert.equal(report.pass, true);
  assert.ok(report.hash === 'unchecked');
});
