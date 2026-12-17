import { spawnSync } from 'node:child_process';

export function ffmpegArgs(input, output) {
  return ['-y', '-loglevel', 'error', '-i', input,
    '-movflags', '+faststart', '-pix_fmt', 'yuv420p', output];
}

export function transcode(input, output) {
  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    throw new Error('ffmpeg not found on PATH; install ffmpeg to transcode webm -> mp4');
  }
  const r = spawnSync('ffmpeg', ffmpegArgs(input, output), { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg transcode failed: ${r.stderr || r.stdout}`);
  return output;
}
