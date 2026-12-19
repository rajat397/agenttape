import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, flagWarnings } from '../src/doctor.mjs';

test('buildReport marks present probes available and missing ones degraded', () => {
  const report = buildReport({ ffmpeg: 'ffmpeg 4.4.2', ffprobe: undefined, chromium: 'chromium-1243' });
  assert.deepEqual(report.capabilities.ffmpeg, { available: true, version: 'ffmpeg 4.4.2' });
  assert.deepEqual(report.capabilities.ffprobe, { available: false });
  assert.deepEqual(report.degraded, ['ffprobe']);
});

test('only required capabilities degrade the report', () => {
  const report = buildReport({ ffmpeg: 'x', ffprobe: 'x', chromium: 'x', kokoro: undefined, tesseract: undefined });
  assert.deepEqual(report.degraded, []);
});

test('a speed on flite is reported as ignored, not silently accepted', () => {
  assert.deepEqual(flagWarnings({ tts: 'flite', speed: 0.8 }), [
    '--speed is ignored for flite; use --pace or a kokoro voice',
  ]);
});

test('a kokoro voice on flite is reported as ignored', () => {
  assert.equal(flagWarnings({ tts: 'flite', voice: 'af_heart' }).length, 1);
});

test('valid combinations produce no warnings', () => {
  assert.deepEqual(flagWarnings({ tts: 'kokoro', voice: 'af_heart', speed: 0.85 }), []);
  assert.deepEqual(flagWarnings({ tts: 'flite', voice: 'rms' }), []);
});
