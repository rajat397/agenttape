// agenttape narration: synthesize one spoken clip per narrated action and mix
// them onto the recording's timeline at the action marks.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AgentTapeError } from './errors.mjs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

// Content address for one spoken line: the same speech in the same voice is
// reused across runs; any change to any input is a different clip.
export function cacheKey({ text, engine, voice, speed, pace, version }) {
  return createHash('sha256')
    .update(JSON.stringify([text, engine ?? '', voice ?? '', speed ?? '', pace ?? '', version ?? '']))
    .digest('hex');
}
import { getProfile, planPacing } from './pace.mjs';

// Keep a little air between two narrations so they never run together.
export const GAP_MS = 300;
export const RATE = 48000;

// segments: [{ atMs, text }] in recording order; durations: synthesized ms.
// Marks are never moved - moving speech away from its picture is the sync bug.
// A clip longer than the gap before the next mark is sped up (up to maxTempo)
// and whatever still overflows is reported so the loss is visible, not silent.
export function planSegments(segments, durations, gapMs = GAP_MS, maxTempo = 1.35) {
  return segments.map((segment, i) => {
    const atMs = Math.max(0, segment.atMs);
    const next = segments[i + 1]?.atMs;
    const available = next === undefined ? Infinity : Math.max(0, next - atMs - gapMs);
    const tempo = durations[i] > available ? Math.min(maxTempo, durations[i] / Math.max(available, 1)) : 1;
    const durationMs = Math.round(durations[i] / tempo);
    const overflowMs = Math.max(0, durationMs - available);
    // A line that cannot fit even at max speed is dropped, not played over
    // the next one: overlapping speech is worse than a short silence.
    return {
      atMs,
      text: segment.text,
      durationMs,
      tempo,
      overflowMs,
      skipped: overflowMs > 0,
      // Keep the element box so verification can OCR the narrated region.
      ...(segment.box ? { box: segment.box } : {}),
    };
  });
}

// Share of the recording that actually has speech; silence is visible, not implied.
export function coverage(plan, totalMs) {
  if (!totalMs) return 0;
  const spoken = plan.filter((step) => !step.skipped).reduce((sum, step) => sum + step.durationMs, 0);
  return Math.min(1, Math.round((spoken / totalMs) * 1000) / 1000);
}

// ffmpeg args that mix the clips at their marks. Pad only to a known length:
// an unbounded apad writes until the disk is full.
export function mixArgs(clips, plan, output, { totalMs } = {}) {
  const inputs = clips.flatMap((clip) => ['-i', clip]);
  const pad = totalMs === undefined ? '' : `,apad=whole_dur=${totalMs}ms`;
  const kept = plan.map((step, i) => ({ step, i })).filter(({ step }) => !step.skipped);
  const graph = kept
    .map(({ step, i }) => {
      const tempo = step.tempo === undefined || step.tempo === 1 ? '' : `atempo=${step.tempo},`;
      return `[${i}:a]${tempo}adelay=${step.atMs}|${step.atMs}[s${i}]`;
    })
    .concat(
      `${kept.map(({ i }) => `[s${i}]`).join('')}amix=inputs=${kept.length}:normalize=0,` +
        `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=${RATE}${pad}[mix]`,
    )
    .join(';');
  return ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-map', '[mix]', output];
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error)
    throw new AgentTapeError('FFMPEG_MISSING', `${command} not found: install it to use narration`, { retryable: true });
  if (result.status !== 0)
    throw new AgentTapeError('FFMPEG_FAILED', `${command} failed: ${result.stderr || result.stdout}`, { retryable: true });
  return result;
}

function durationMs(file) {
  const probe = run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ]);
  return Math.round(Number(probe.stdout.trim()) * 1000);
}

// Storytellers are slower than newscasters; keep the range intelligible.
export function kokoroOptions({ voice, speed } = {}) {
  return {
    voice: voice ?? 'af_heart',
    speed: Math.min(1.1, Math.max(0.7, speed ?? 0.92)),
  };
}

function sampleRate(file) {
  const probe = run('ffprobe', [
    '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate',
    '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ]);
  return Number(probe.stdout.trim()) || 16000;
}

// Artifact control: fade every edge (no clicks), skip near-unity atempo (it
// smears more than it helps), keep emphasis bounded.
export function segmentFilters(segment) {
  const filters = [
    'afade=t=in:st=0:d=0.008',
    'areverse',
    'afade=t=in:st=0:d=0.008',
    'areverse',
  ];
  if (Math.abs(segment.tempo - 1) >= 0.03) filters.push(`atempo=${segment.tempo}`);
  if (segment.volumeDb) filters.push(`volume=${segment.volumeDb}dB`);
  return filters;
}

function shape(file, segment, work, key) {
  const output = join(work, `${key}-shaped.wav`);
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-af', segmentFilters(segment).join(','), output]);
  return output;
}

// Pure: every input stream gets its own label, so the graph is always valid.
export function concatPlan(items, rate) {
  const inputs = [];
  const filters = [];
  const labels = [];
  let index = 0;
  for (const [i, item] of items.entries()) {
    inputs.push('-i', item.file);
    filters.push(`[${index}:a]aresample=${rate}[a${index}]`);
    labels.push(`[a${index}]`);
    index += 1;
    const next = items[i + 1];
    const gap = next ? Math.max(item.pauseAfterMs, next.pauseBeforeMs) : 0;
    if (gap > 0) {
      inputs.push('-f', 'lavfi', '-i', `anullsrc=r=${rate}:cl=mono:d=${(gap / 1000).toFixed(3)}`);
      filters.push(`[${index}:a]aresample=${rate}[a${index}]`);
      labels.push(`[a${index}]`);
      index += 1;
    }
  }
  filters.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1[out]`);
  return { inputs, graph: filters.join(';') };
}

// Explicit silence between segments: deterministic, unlike tempo-stretched gaps.
function concatWithGaps(items, work, key) {
  const rate = sampleRate(items[0].file);
  const { inputs, graph } = concatPlan(items, rate);
  const output = join(work, `${key}.wav`);
  run('ffmpeg', [
    '-y', '-loglevel', 'error', ...inputs,
    '-filter_complex', graph, '-map', '[out]', output,
  ]);
  return output;
}

// One paced clip per text: profile-driven pauses, bounded tempo/volume emphasis.
async function pacedClip(text, profile, { work, key, speak }) {
  const plan = planPacing(text, profile);
  const items = [];
  for (const [i, segment] of plan.segments.entries()) {
    const raw = await speak(segment.text, join(work, `${key}-${i}.wav`));
    items.push({
      file: shape(raw, segment, work, `${key}-${i}`),
      pauseAfterMs: segment.pauseAfterMs,
      pauseBeforeMs: segment.pauseBeforeMs,
    });
  }
  return { clip: concatWithGaps(items, work, key), plan };
}

// One clip per text, reused across runs through a content-addressed cache.
// engine: "kokoro" (natural voices) or "flite" (always available with ffmpeg).
// pace: optional profile name; when set, pauses and emphasis come from pace.mjs.
export async function synthesize(texts, options = {}) {
  const { dir } = options;
  const work = dir ?? mkdtempSync(join(tmpdir(), 'agenttape-voice-'));
  // Durable by default: a failed rerun reuses every clip already spoken.
  const cacheDir = join(process.env.AGENTTAPE_CACHE_DIR ?? join(homedir(), '.cache', 'agenttape'), 'tts');
  mkdirSync(cacheDir, { recursive: true });
  const cached = texts.map((text) => join(cacheDir, `${cacheKey({ ...options, text, version: VERSION })}.wav`));
  const missing = texts.map((text, index) => ({ text, index })).filter(({ index }) => !existsSync(cached[index]));
  if (missing.length) {
    const fresh = await speakAll(missing.map(({ text }) => text), options);
    missing.forEach(({ index }, i) => copyFileSync(fresh[i], cached[index]));
  }
  return cached;
}

async function speakAll(texts, { engine = 'flite', voice, speed, dir, pace } = {}) {
  const work = dir ?? mkdtempSync(join(tmpdir(), 'agenttape-voice-'));
  const profile = pace ? getProfile(pace) : null;

  if (engine === 'kokoro') {
    const options = kokoroOptions({ voice, speed });
    if (!profile) return synthesizeKokoro(texts, options, work);
    const tts = await loadKokoro();
    const clips = [];
    for (const [i, text] of texts.entries()) {
      const speak = async (line, file) => {
        const audio = await tts.generate(line, options);
        await audio.save(file);
        return file;
      };
      clips.push((await pacedClip(text, profile, { work, key: `k${i}`, speak })).clip);
    }
    return clips;
  }

  const fliteVoice = voice ?? 'rms';
  let counter = 0;
  const speak = (line) => {
    const textFile = join(work, `seg-${counter}.txt`);
    const clip = join(work, `seg-${counter}.wav`);
    counter += 1;
    writeFileSync(textFile, line);
    run('ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'lavfi',
      '-i', `flite=textfile=${textFile}:voice=${fliteVoice}`, clip,
    ]);
    return clip;
  };

  if (!profile) return texts.map((text) => speak(text));
  const clips = [];
  for (const [i, text] of texts.entries()) {
    clips.push((await pacedClip(text, profile, { work, key: `l${i}`, speak })).clip);
  }
  return clips;
}

let kokoroPromise;
// One loaded model per process: loading it per line costs minutes on a busy CPU.
const loadKokoro = async () => {
  const { KokoroTTS } = await import('kokoro-js');
  kokoroPromise ??= KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8',
    device: 'cpu',
  });
  return kokoroPromise;
};

async function synthesizeKokoro(texts, options, dir) {
  const tts = await loadKokoro();
  const clips = [];
  for (const [i, text] of texts.entries()) {
    const audio = await tts.generate(text, options);
    const clip = join(dir, `line-${i}.wav`);
    await audio.save(clip);
    clips.push(clip);
  }
  return clips;
}

// segments: [{ atMs, text, clip? }] -> { path, plan }; totalMs bounds the pad.
// Clips spoken live during the run are reused as-is, never regenerated.
export async function narrate(segments, { voice, engine = 'auto', totalMs, reuseClips = false, dryRun = false } = {}) {
  if (reuseClips && segments.every((segment) => segment.clip)) {
    const clips = segments.map((segment) => segment.clip);
    const durations = segments.map((segment, i) => segment.durationMs ?? (dryRun ? 0 : durationMs(clips[i])));
    const plan = planSegments(segments, durations);
    if (dryRun) return { path: undefined, plan, engine: 'pre-synthesized' };
    const output = join(mkdtempSync(join(tmpdir(), 'agenttape-narration-')), 'narration.wav');
    run('ffmpeg', mixArgs(clips, plan, output, { totalMs }));
    return { path: output, plan, engine: 'pre-synthesized' };
  }
  if (engine === 'auto') engine = 'kokoro'; // falls back to flite below when unavailable
  let usedEngine = engine;
  let clips;
  try {
    clips = await synthesize(segments.map((segment) => segment.text), { engine, voice });
  } catch (error) {
    if (engine !== 'kokoro') throw error;
    // Model download or runtime failure: keep the recording usable with flite.
    console.error(`kokoro unavailable (${error.message}); falling back to flite`);
    usedEngine = 'flite';
    clips = await synthesize(segments.map((segment) => segment.text), { engine: 'flite', voice: undefined });
  }
  const plan = planSegments(segments, clips.map(durationMs));
  const output = join(mkdtempSync(join(tmpdir(), 'agenttape-narration-')), 'narration.wav');
  run('ffmpeg', mixArgs(clips, plan, output, { totalMs }));
  return { path: output, plan, engine: usedEngine };
}
