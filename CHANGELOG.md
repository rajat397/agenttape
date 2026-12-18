# Changelog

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
