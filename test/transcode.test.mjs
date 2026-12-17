import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ffmpegArgs } from '../src/transcode.mjs';

test('ffmpegArgs builds a faststart yuv420p mp4 transcode', () => {
  const args = ffmpegArgs('in.webm', 'out.mp4');
  assert.deepEqual(args, ['-y', '-loglevel', 'error', '-i', 'in.webm',
    '-movflags', '+faststart', '-pix_fmt', 'yuv420p', 'out.mp4']);
});
