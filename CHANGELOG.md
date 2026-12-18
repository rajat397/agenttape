# Changelog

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
