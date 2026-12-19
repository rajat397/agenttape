// agenttape doctor: what this machine can actually do, before a long run.
// Pure shaping lives here so it is testable without a browser or ffmpeg.
const REQUIRED = ['ffmpeg', 'ffprobe', 'chromium'];

// probes: { name: version-or-description string | undefined }
export function buildReport(probes) {
  const capabilities = {};
  for (const [name, value] of Object.entries(probes)) {
    capabilities[name] = value === undefined ? { available: false } : { available: true, version: String(value) };
  }
  const degraded = REQUIRED.filter((name) => !capabilities[name]?.available);
  return { capabilities, degraded };
}

// A flag that cannot change anything must say so instead of being silently inert.
export function flagWarnings({ tts, voice, speed }) {
  const warnings = [];
  if (tts === 'flite' && speed !== undefined) warnings.push('--speed is ignored for flite; use --pace or a kokoro voice');
  if (tts === 'flite' && voice !== undefined && /^(af|am|bf|bm)_/.test(voice))
    warnings.push(`--voice ${voice} is a kokoro voice and is ignored for flite`);
  return warnings;
}
