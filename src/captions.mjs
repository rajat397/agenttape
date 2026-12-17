// agenttape captions: SRT/VTT from the same narration plan as the audio, so
// what is read and what is heard cannot drift apart.
const MIN_CUE_MS = 2000;

const pad = (value, width = 2) => String(value).padStart(width, '0');

export function timestamp(ms, { dot = false } = {}) {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}${dot ? '.' : ','}${pad(clamped % 1000, 3)}`;
}

const end = (step) => step.atMs + (step.durationMs ?? MIN_CUE_MS);
const cue = (start, stop, text, options) =>
  `${timestamp(start, options)} --> ${timestamp(stop, options)}\n${text}\n`;

export function toSrt(plan) {
  return plan
    .map((step, index) => `${index + 1}\n${cue(step.atMs, end(step), step.text).trimEnd()}\n`)
    .join('\n');
}

export function toVtt(plan) {
  return 'WEBVTT\n\n' + plan.map((step) => cue(step.atMs, end(step), step.text, { dot: true })).join('\n');
}
