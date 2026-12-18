import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ffmpegArgs, muxArgs } from '../src/transcode.mjs';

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
