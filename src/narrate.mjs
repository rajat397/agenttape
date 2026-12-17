// agenttape narration: synthesize one spoken clip per narrated action and mix
// them onto the recording's timeline at the action marks.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Keep a little air between two narrations so they never run together.
export const GAP_MS = 300;

// segments: [{ atMs, text }] in recording order; durations: synthesized ms.
// A narration that would overlap the previous one starts after it instead.
export function planSegments(segments, durations, gapMs = GAP_MS) {
  const plan = [];
  let end = 0;
  for (const [i, segment] of segments.entries()) {
    const atMs = Math.max(segment.atMs, i === 0 ? 0 : end + gapMs);
    plan.push({ atMs, text: segment.text, durationMs: durations[i] });
    end = atMs + durations[i];
  }
  return plan;
}

// ffmpeg args that mix the clips at their marks. Pad only to a known length:
// an unbounded apad writes until the disk is full.
export function mixArgs(clips, plan, output, { totalMs } = {}) {
  const inputs = clips.flatMap((clip) => ['-i', clip]);
  const pad = totalMs === undefined ? '' : `,apad=whole_dur=${totalMs}ms`;
  const graph = plan
    .map((step, i) => `[${i}:a]adelay=${step.atMs}|${step.atMs}[s${i}]`)
    .concat(
      `${plan.map((_, i) => `[s${i}]`).join('')}amix=inputs=${plan.length}:normalize=0${pad}[mix]`,
    )
    .join(';');
  return ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-map', '[mix]', output];
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error) throw new Error(`${command} not found: install it to use narration`);
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  return result;
}

function durationMs(file) {
  const probe = run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ]);
  return Math.round(Number(probe.stdout.trim()) * 1000);
}

// One flite clip per text; the text goes through a file so no filter escaping is needed.
export function synthesize(texts, voice = 'slt', dir = mkdtempSync(join(tmpdir(), 'agenttape-voice-'))) {
  return texts.map((text, i) => {
    const textFile = join(dir, `line-${i}.txt`);
    const clip = join(dir, `line-${i}.wav`);
    writeFileSync(textFile, text);
    run('ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `flite=textfile=${textFile}:voice=${voice}`, clip,
    ]);
    return clip;
  });
}

// segments: [{ atMs, text }] -> mixed narration wav path; totalMs bounds the pad.
export function narrate(segments, voice = 'slt', { totalMs } = {}) {
  const clips = synthesize(segments.map((segment) => segment.text), voice);
  const plan = planSegments(segments, clips.map(durationMs));
  const output = join(mkdtempSync(join(tmpdir(), 'agenttape-narration-')), 'narration.wav');
  run('ffmpeg', mixArgs(clips, plan, output, { totalMs }));
  return { path: output, plan };
}
