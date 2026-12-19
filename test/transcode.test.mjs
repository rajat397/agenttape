import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedArgs, ffmpegArgs, muxArgs } from '../src/transcode.mjs';

test('ffmpegArgs builds a faststart yuv420p mp4 transcode', () => {
  const args = ffmpegArgs('in.webm', 'out.mp4');
  assert.deepEqual(args, ['-y', '-loglevel', 'error', '-i', 'in.webm',
    '-movflags', '+faststart', '-pix_fmt', 'yuv420p', 'out.mp4']);
});

test('muxArgs copies the video and encodes the narration as AAC', () => {
  const args = muxArgs('in.mp4', 'voice.wav', 'out.mp4');
  assert.deepEqual(args, ['-y', '-loglevel', 'error', '-i', 'in.mp4', '-i', 'voice.wav',
    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-movflags', '+faststart', 'out.mp4']);
});

test('ffmpegArgs applies a filter when one is given', () => {
  const args = ffmpegArgs('in.webm', 'out.mp4', 'crop=1:1:0:0[out]');
  assert.deepEqual(args, ['-y', '-loglevel', 'error', '-i', 'in.webm',
    '-filter_complex', 'crop=1:1:0:0[out]', '-map', '[out]',
    '-movflags', '+faststart', '-pix_fmt', 'yuv420p', 'out.mp4']);
});

test('embedArgs remuxes a copy with the manifest as an MP4 metadata tag', () => {
  const args = embedArgs('in.mp4', 'out.mp4', '{"format":"agenttape/1"}');
  assert.deepEqual(args, ['-y', '-loglevel', 'error', '-i', 'in.mp4',
    '-map', '0', '-c', 'copy', '-movflags', 'use_metadata_tags',
    '-metadata', 'agenttape={"format":"agenttape/1"}', 'out.mp4']);
});

test('a missing ffmpeg is a typed, retryable error', async () => {
  const { transcode } = await import('../src/transcode.mjs');
  const path = process.env.PATH;
  process.env.PATH = '/nonexistent';
  try {
    assert.throws(() => transcode('x.webm', 'y.mp4'), (error) => error.code === 'FFMPEG_MISSING' && error.retryable === true);
  } finally {
    process.env.PATH = path;
  }
});
