// agenttape redaction: keep secrets out of the narration and off the picture.
// Text is masked before it can reach the voice or the captions; on screen, the
// regions an operator marks are blurred during the transcode.

const SECRETS = [
  // Vendor-prefixed tokens keep their prefix as a label: sk-..., AKIA..., ghp_...
  [/(?<=\b(?:sk|pk|rk)-)[A-Za-z0-9_-]{8,}/g, '[REDACTED]'],
  [/(?<=\bAKIA)[A-Z0-9]{12,}/g, '[REDACTED]'],
  [/(?<=\b(?:ghp|gho|ghs|ghu|github_pat)_)[A-Za-z0-9_]{8,}/g, '[REDACTED]'],
  [/(?<=\bBearer\s)[^\s,;]+/gi, '[REDACTED]'],
  // Long hex or base64-ish runs (digests, keys, JWT segments).
  [/\b[A-Fa-f0-9]{32,}\b/g, '[REDACTED]'],
  [/\beyJ[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+){0,2}\b/g, '[REDACTED]'],
];

export function redactText(text) {
  return SECRETS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);
}

// Elements whose text carries a secret, with the text masked and the region to
// blur. Takes [{ text, x, y, width, height }] from the page walker.
export function scanSecrets(elements) {
  const seen = new Set();
  const found = [];
  for (const element of elements) {
    if (!element.text?.trim()) continue;
    const text = redactText(element.text);
    if (text === element.text) continue;
    const key = `${text}|${element.x}|${element.y}|${element.width}|${element.height}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ text, x: element.x, y: element.y, width: element.width, height: element.height });
  }
  return found;
}

// Builds an ffmpeg filter that blurs each region and overlays it back over the
// frame. Regions are CSS pixels of the recorded viewport, so they map 1:1.
// shortcut: a region is blurred for the whole video, not only while the
// element is visible; upgrade when per-region timing matters.
export function blurFilter(regions, viewport) {
  const kept = regions
    .map((region) => {
      const x = Math.max(0, Math.round(region.x));
      const y = Math.max(0, Math.round(region.y));
      return {
        x,
        y,
        width: Math.min(Math.round(region.x + region.width), viewport.width) - x,
        height: Math.min(Math.round(region.y + region.height), viewport.height) - y,
      };
    })
    .filter((region) => region.width > 0 && region.height > 0);
  if (!kept.length) return undefined;
  const chains = kept.map(
    (region, i) =>
      `[${i === 0 ? '0:v' : `v${i - 1}`}]crop=${region.width}:${region.height}:${region.x}:${region.y},` +
      `boxblur=9:2:4:2[blur${i}]`,
  );
  const overlays = kept.map((region, i) => `[${i === 0 ? '0:v' : `v${i - 1}`}][blur${i}]overlay=${region.x}:${region.y}[v${i}]`);
  return [...chains, ...overlays, `[v${kept.length - 1}]null[out]`].join(';');
}
