// agenttape manifest: the checkable record that travels with a video, so a
// third party can re-check a run without trusting whoever recorded it.
export const FORMAT = 'agenttape/1';

export function buildManifest({ summary, video, tool }) {
  const checks = new Map((summary.verify ?? []).map((entry) => [entry.atMs, entry]));
  return {
    format: FORMAT,
    schemaVersion: 1,
    tool,
    video: { path: summary.video, ...video },
    ...(summary.source ? { source: { webm: summary.source } } : {}),
    ...(summary.sync ? { sync: { ...summary.sync, method: 'flash-uavg' } } : {}),
    marks: (summary.plan ?? []).map((step) => {
      const check = checks.get(step.atMs);
      return {
        atMs: step.atMs,
        durationMs: step.durationMs,
        text: step.text,
        ...(step.box ? { box: step.box } : {}),
        ...(check?.verifiedBy ? { verifiedBy: check.verifiedBy } : {}),
        ...(check?.dom ? { dom: check.dom } : {}),
        ...(check && !check.verifiedBy && !check.unchecked
          ? { verifiedBy: 'ocr', verify: { pass: check.pass, missing: check.missing, soft: check.soft } }
          : {}),
      };
    }),
    ...(summary.captions ? { captions: { srt: summary.captions[0], vtt: summary.captions[1] } } : {}),
    ...(summary.engine ? { engine: summary.engine } : {}),
    ...(summary.voice ? { voice: summary.voice } : {}),
    ...(summary.pace ? { pace: summary.pace } : {}),
    ...(summary.voiceQuality ? { voiceQuality: summary.voiceQuality } : {}),
    dropped: summary.dropped ?? [],
    redactions: summary.redactions ?? [],
    coverage: summary.coverage,
  };
}

// The copy embedded in the MP4: the file hash cannot describe the file that
// contains it, so it is omitted and `check` reports the hash as unchecked.
export function embeddedManifest(manifest) {
  const { sha256, ...video } = manifest.video;
  return { ...manifest, video };
}

export function validateManifest(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ['manifest is not an object'];
  const problems = [];
  if (value.format !== FORMAT) problems.push(`format is ${JSON.stringify(value.format)}, expected ${FORMAT}`);
  if (!value.video || typeof value.video !== 'object') problems.push('video is missing');
  else {
    if (typeof value.video.path !== 'string') problems.push('video.path is missing');
    if (typeof value.video.durationMs !== 'number') problems.push('video.durationMs is missing');
  }
  if (!Array.isArray(value.marks)) problems.push('marks is not an array');
  else
    for (const [i, mark] of value.marks.entries()) {
      if (typeof mark?.atMs !== 'number') problems.push(`marks[${i}].atMs is missing`);
      if (typeof mark?.text !== 'string') problems.push(`marks[${i}].text is missing`);
    }
  if (!value.sync || typeof value.sync !== 'object') problems.push('sync is missing');
  return problems;
}
