import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT, buildManifest, embeddedManifest, validateManifest } from '../src/manifest.mjs';

const summary = {
  video: 'demo.mp4',
  sync: { m1: 1000, t1: 0.2, rate: 1.0002 },
  narration: 2,
  engine: 'kokoro',
  coverage: 0.9,
  dropped: ['a line that did not fit'],
  plan: [
    { atMs: 100, durationMs: 2000, text: 'Hello there.', tempo: 1, overflowMs: 0, skipped: false },
    { atMs: 3000, durationMs: 1500, text: 'Step 03 / 08', tempo: 1, overflowMs: 0, skipped: false, box: { x: 1, y: 2, width: 3, height: 4 } },
  ],
  captions: ['demo.srt', 'demo.vtt'],
  verify: [
    { atMs: 100, text: 'Hello there.', pass: true, missing: [], soft: { matched: 1, total: 1 } },
    { atMs: 3000, text: 'Step 03 / 08', pass: true, verifiedBy: 'page-dom' },
  ],
};

const video = { sha256: 'abc123', durationMs: 5000, width: 1920, height: 1080, audio: 'aac' };

test('buildManifest records the format, tool, video identity, sync and marks', () => {
  const manifest = buildManifest({ summary, video, tool: { name: 'agenttape', version: '0.4.0' } });
  assert.equal(manifest.format, FORMAT);
  assert.deepEqual(manifest.tool, { name: 'agenttape', version: '0.4.0' });
  assert.deepEqual(manifest.video, { path: 'demo.mp4', ...video });
  assert.deepEqual(manifest.sync, { ...summary.sync, method: 'flash-uavg' });
  assert.equal(manifest.marks.length, 2);
  assert.deepEqual(manifest.marks[0], {
    atMs: 100, durationMs: 2000, text: 'Hello there.', verifiedBy: 'ocr',
    verify: { pass: true, missing: [], soft: { matched: 1, total: 1 } },
  });
  assert.deepEqual(manifest.marks[1].box, { x: 1, y: 2, width: 3, height: 4 });
  assert.equal(manifest.marks[1].verifiedBy, 'page-dom');
  assert.deepEqual(manifest.captions, { srt: 'demo.srt', vtt: 'demo.vtt' });
  assert.deepEqual(manifest.dropped, summary.dropped);
  assert.equal(manifest.coverage, 0.9);
});

test('a mark with no verification is not given one', () => {
  const manifest = buildManifest({ summary: { ...summary, verify: undefined }, video, tool: { name: 'agenttape', version: '0.4.0' } });
  assert.equal(manifest.marks[0].verifiedBy, undefined);
  assert.equal(manifest.marks[0].verify, undefined);
});

test('validateManifest accepts a built manifest', () => {
  const manifest = buildManifest({ summary, video, tool: { name: 'agenttape', version: '0.4.0' } });
  assert.deepEqual(validateManifest(manifest), []);
});

test('validateManifest names every problem it can see', () => {
  const problems = validateManifest({ format: 'agenttape/9', marks: 'nope' });
  assert.ok(problems.some((problem) => problem.includes('format')));
  assert.ok(problems.some((problem) => problem.includes('marks')));
  assert.ok(problems.some((problem) => problem.includes('video')));
});

test('validateManifest rejects values that are not an object', () => {
  assert.deepEqual(validateManifest(null), ['manifest is not an object']);
});

test('a run without narration still gets a manifest with no marks', () => {
  const manifest = buildManifest({
    summary: { video: 'demo.mp4', actions: 2 },
    video,
    tool: { name: 'agenttape', version: '0.4.0' },
  });
  assert.deepEqual(manifest.marks, []);
  assert.deepEqual(manifest.dropped, []);
});

test('a page-dom mark carries the DOM snippet that produced it', () => {
  const manifest = buildManifest({
    summary: {
      ...summary,
      verify: [
        { atMs: 100, text: 'Hello there.', pass: true, missing: [], soft: { matched: 1, total: 1 } },
        { atMs: 3000, text: 'Step 03 / 08', pass: true, verifiedBy: 'page-dom',
          dom: { selector: '#journey-count', text: '03 / 08' } },
      ],
    },
    video, tool: { name: 'agenttape', version: '0.4.0' },
  });
  assert.deepEqual(manifest.marks[1].dom, { selector: '#journey-count', text: '03 / 08' });
});

test('the embedded copy omits the file hash, which embedding itself changes', () => {
  const manifest = buildManifest({ summary, video, tool: { name: 'agenttape', version: '0.4.0' } });
  const embedded = embeddedManifest(manifest);
  assert.equal(embedded.video.sha256, undefined);
  assert.equal(embedded.video.durationMs, manifest.video.durationMs);
  assert.equal(embedded.marks.length, manifest.marks.length);
});

test('the manifest records which regions were redacted and why', () => {
  const manifest = buildManifest({
    summary: { ...summary, redactions: [{ source: 'auto', text: 'sk-[REDACTED]' }, { source: 'manual' }] },
    video, tool: { name: 'agenttape', version: '0.4.0' },
  });
  assert.deepEqual(manifest.redactions, [{ source: 'auto', text: 'sk-[REDACTED]' }, { source: 'manual' }]);
});

test('the manifest carries a schema version for future formats', () => {
  const manifest = buildManifest({ summary, video, tool: { name: 'agenttape', version: '0.4.0' } });
  assert.equal(manifest.schemaVersion, 1);
});
