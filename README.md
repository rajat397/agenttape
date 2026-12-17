# agenttape

Record what your agent did — browser + terminal workflows as one MP4.

Agents act in browsers and terminals, but the evidence usually ends up as
screenshots in chat or nothing at all. `agenttape` records the workflow an
agent (or a developer driving one) actually executed: a headed browser
window, driven by a JSON action script, captured from the renderer's own
frames — not from OS screen pixels — and transcoded to MP4.

## Status

MVP skeleton. Not yet released. See `docs/RUNBOOK.md` for the capture
method this was generalized from and the verification gates every
recording must pass (unique frames, OCR-readable content, human view).

## Usage (once installed)

    npm install
    npx playwright-core install chromium   # browsers only; no system deps
    agenttape record examples/flow-page.json --out flow-demo.mp4

Requires `ffmpeg` on PATH for the webm -> mp4 transcode; the tool fails
loudly if it is absent.

## Honesty bounds

- Records the browser **viewport** (page/terminal as rendered), not the OS
  window frame (tabs/address bar are out of frame).
- Typing is script-driven, character by character — a synthetic typist,
  stated as such, never presented as a human at the keyboard.
- No audio and no in-capture captions; overlays are post-production.

## License

Apache-2.0.
