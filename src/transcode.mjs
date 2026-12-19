import { spawnSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { AgentTapeError } from './errors.mjs';

export function ffmpegArgs(input, output, filter) {
  return ['-y', '-loglevel', 'error', '-i', input,
    ...(filter ? ['-filter_complex', filter, '-map', '[out]'] : []),
    '-movflags', '+faststart', '-pix_fmt', 'yuv420p', output];
}

export function transcode(input, output, filter) {
  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    throw new AgentTapeError('FFMPEG_MISSING', 'ffmpeg not found on PATH; install ffmpeg to transcode webm -> mp4', {
      retryable: true,
    });
  }
  const r = spawnSync('ffmpeg', ffmpegArgs(input, output, filter), { encoding: 'utf8' });
  if (r.status !== 0)
    throw new AgentTapeError('FFMPEG_FAILED', `ffmpeg transcode failed: ${r.stderr || r.stdout}`, { retryable: true });
  return output;
}

// Remux a narration track onto an already-transcoded mp4, copying the video.
export function muxArgs(video, audio, output) {
  return ['-y', '-loglevel', 'error', '-i', video, '-i', audio,
    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-movflags', '+faststart', output];
}

export function mux(video, audio, output) {
  // ffmpeg refuses to write over its own input, so mux beside it and swap.
  const target = video === output ? `${output}.mix.mp4` : output;
  const r = spawnSync('ffmpeg', muxArgs(video, audio, target), { encoding: 'utf8' });
  if (r.status !== 0) {
    if (existsSync(target) && target !== output) rmSync(target);
    throw new AgentTapeError('FFMPEG_FAILED', `ffmpeg mux failed: ${r.stderr || r.stdout}`, { retryable: true });
  }
  if (target !== output) renameSync(target, output);
  return output;
}

// Copy the streams and write the manifest as a custom MP4 metadata tag.
// `use_metadata_tags` keeps unknown keys instead of dropping them.
export function embedArgs(input, output, manifestJson) {
  return ['-y', '-loglevel', 'error', '-i', input,
    '-map', '0', '-c', 'copy', '-movflags', 'use_metadata_tags',
    '-metadata', `agenttape=${manifestJson}`, output];
}

export function embed(video, manifestJson) {
  const target = `${video}.embed.mp4`;
  const r = spawnSync('ffmpeg', embedArgs(video, target, manifestJson), { encoding: 'utf8' });
  if (r.status !== 0) {
    if (existsSync(target)) rmSync(target);
    throw new AgentTapeError('FFMPEG_FAILED', `ffmpeg embed failed: ${r.stderr || r.stdout}`, { retryable: true });
  }
  renameSync(target, video);
  return video;
}
