// agenttape check: re-check a recorded run from its manifest. Anything that
// cannot be re-derived offline stays 'unchecked' or 'capture-time', never pass.
import { validateManifest } from './manifest.mjs';
import { scoreNarration } from './verify.mjs';

// Allowed difference between the manifest duration and the probed one.
const TOLERANCE_MS = 250;

// deps: { sha256(videoPath), probe(videoPath) -> { durationMs }, ocr(atMs) -> text }
export async function checkManifest(manifest, deps) {
  const problems = validateManifest(manifest);
  if (problems.length) return { pass: false, problems };

  // An embedded manifest cannot carry the hash of the file that contains it.
  let hash = 'unchecked';
  if (typeof manifest.video.sha256 === 'string') {
    const actual = deps.sha256(manifest.video.path);
    hash = actual === manifest.video.sha256 ? 'pass' : 'fail';
    if (hash === 'fail') problems.push(`video sha256 ${actual} does not match the manifest`);
  }
  const { durationMs } = deps.probe(manifest.video.path);
  if (Math.abs(durationMs - manifest.video.durationMs) > TOLERANCE_MS)
    problems.push(`video duration ${durationMs}ms differs from ${manifest.video.durationMs}ms`);

  const marks = [];
  for (const mark of manifest.marks) {
    if (mark.verifiedBy === 'page-dom') {
      // Verified by the page's own DOM at capture time; not re-derivable offline.
      marks.push({ atMs: mark.atMs, status: 'capture-time', ...(mark.dom ? { dom: mark.dom } : {}) });
      continue;
    }
    if (mark.verifiedBy !== 'ocr' || !deps.ocr) {
      marks.push({ atMs: mark.atMs, status: 'unchecked' });
      continue;
    }
    const score = scoreNarration(mark.text, await deps.ocr(mark.atMs));
    marks.push({ atMs: mark.atMs, status: score.pass ? 'pass' : 'fail', ...(score.pass ? {} : { missing: score.missing }) });
  }
  return { pass: problems.length === 0 && marks.every((mark) => mark.status !== 'fail'), hash, problems, marks };
}

// Exit-code classes for a completed check: 0 verified, 1 failed,
// 3 unverified (some marks could not be checked).
export function checkExitCode(report, { allowUnchecked = false } = {}) {
  if (!report.pass) return 1;
  if (!allowUnchecked && report.marks?.some((mark) => mark.status === 'unchecked')) return 3;
  return 0;
}
