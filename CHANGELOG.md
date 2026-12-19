# Changelog

## 0.12.0
- `record --dry-run`: resolved defaults and the planned lines with measured
  speech durations, no browser.
- Durability: content-addressed TTS cache (text, engine, voice, speed, pace,
  tool version); the work directory is reported; the manifest carries
  `schemaVersion`.
- `record --serve <dir>`: a loopback static server owned by the recorder
  (`{{PREVIEW_URL}}` resolves to it); `file://` works without a server.
- Docs: one-page agent path, error-code table (kept honest by a test that
  scans the source), and the plan marked complete.

## 0.11.0
- `agenttape doctor`: reports node, ffmpeg, ffprobe, cached Chromium revisions,
  kokoro/tesseract importability and free disk, with a `degraded` list for
  required capabilities that are missing.
- Flag warnings instead of silently inert flags (`--speed` or a Kokoro voice
  with flite), and a `degraded` entry when Kokoro was requested but fell back.
- A valid MP4 without an embedded manifest is reported as `MANIFEST_ABSENT`
  (exit 3, unverified) instead of a generic invalid-manifest error.

## 0.10.1
- ffmpeg failures are typed everywhere (`FFMPEG_MISSING` / `FFMPEG_FAILED`,
  retryable), completing the Phase 1 acceptance item that 0.10.0 left as a
  footnote.

## 0.10.0
- The CLI contract: `bin/agenttape` entrypoint; exactly one JSON envelope on
  stdout (`contract: 1`, `ok`, `command`), logs on stderr; typed errors
  (`code`, `retryable`); exit classes 0/1/2/3 with `check --allow-unchecked`;
  resolved defaults echoed in every record envelope.

## 0.9.0
- Marketplace readiness: PRIVACY.md (local runs, no service, artifacts in the
  customer's GitHub), SUPPORT.md (issues, private vulnerability reporting,
  no SLA), and a README responsibility note for recorded content.
- Terminal capture example (gotty-served tmux recorded by the same tool).

## 0.8.0
- The CI action takes `preview-url`: it is substituted for `{{PREVIEW_URL}}` in
  the actions file, so a workflow can point the recording at a deployed preview
  or a local server without editing the script.

## 0.7.0
- Automatic secret detection on screen: after each action, visible leaf text is
  scanned with the same patterns as narration masking; every hit's region is
  blurred and recorded in the manifest (`redactions: [{source, text}]`).
  Best-effort by design - a miss cannot be ruled out, so it is a warning
  surface, not a gate.

## 0.6.0
- The manifest is embedded in the MP4 metadata as well as written beside it
  (`agenttape` tag), so it survives sharing; `agenttape check <video.mp4>`
  reads it back. The embedded copy omits the file hash (a file cannot hash
  itself) and `check` reports the hash as `unchecked` instead of passing it.
- `page-dom` marks carry the DOM snippet (`{selector, text}`) that produced
  them, so a third party can spot-check the line against the frame.

## 0.5.0
- Secrets stay out of the output: narration and captions are masked
  (vendor-prefixed tokens, bearer values, long hex/JWT runs) before synthesis,
  and a `redact{selector}` action blurs the element's region for the whole
  video during the transcode.

## 0.4.0
- Each recorded run writes `<name>.agenttape.json`: format version, tool,
  video sha256/duration/dimensions, sync calibration with its method, marks
  with their verification provenance, captions, dropped lines, coverage.
- `agenttape check <manifest>`: re-hashes the video, compares its duration,
  and re-OCRs every line that was OCR-verified. Lines verified at capture time
  report `capture-time`; anything it cannot re-derive reports `unchecked` -
  never upgraded to pass. Exits non-zero on a failed check.

## 0.3.1
- The composite action is verified in GitHub Actions (run 50283545767):
  summary comment on the PR and a video artifact uploaded.
- Action fixes found by that run: scratch-prefix install from a packed
  tarball (dependency bins are linked locally, not globally), headless by
  default (runners have no display), explicit bin paths (GITHUB_PATH does
  not reach the remaining steps of the same composite action).

## 0.3.0
- Composite GitHub Action: record in CI, upload the MP4 and captions as an
  artifact, comment the run summary on the pull request (docs/CI.md).
- `eval{js}` action; default viewport 1920x1080 with a maximized window.
- `--speed` for speech pace; Kokoro is pre-synthesized before recording and
  loaded once per process.

## 0.2.0
- Design document set (PRFAQ, high-level design, run-manifest RFC, ADRs) and
  the agent skill (`SKILL.md`).
- Distributable package metadata; GitHub release.

## 0.1.0
- Initial recorder: Playwright renderer capture, ffmpeg transcode, JSON action
  scripts, unit tests.
