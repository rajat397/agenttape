# agenttape

Record what your agent did — browser + terminal workflows as one MP4.

Agents act in browsers and terminals, but the evidence usually ends up as
screenshots in chat or nothing at all. `agenttape` records the workflow an
agent (or a developer driving one) actually executed: a headed browser
window, driven by a JSON action script, captured from the renderer's own
frames — not from OS screen pixels — and transcoded to MP4.

## Secrets

Narration and captions are masked before they are spoken (vendor token
prefixes, bearer values, long hex and JWT runs), visible text is scanned for
the same patterns after every action and matches are blurred, and
`{"op":"redact","selector":"#token-field"}` blurs an explicit region. Every
redaction is recorded in the manifest. Detection is best-effort: treat it as a
warning surface, not a gate. Blurring
is applied during the transcode, so the raw webm in the temp directory is
unredacted - do not share it.

## Responsibility for what you record

You are responsible for the recordings you make and share. A recorded page can
contain personal data or third-party content; masking and blurring are
best-effort, so review the output before publishing it. See `PRIVACY.md` and
`SUPPORT.md`.

## Agent interface

stdout carries exactly one JSON envelope per run (`contract: 1`, `ok`,
`command`, plus the run fields or a typed `error`); all logs go to stderr.

    agenttape doctor      # what this machine can do, before a long run
    agenttape record ...   # [--dry-run] [--serve <dir>] [--speed 0.7-1.1]
    agenttape check ...    # exit 0 verified, 1 failed, 3 unverified
                           # (--allow-unchecked accepts unverified)

Every envelope echoes the resolved defaults (`defaults`), and errors carry a
stable `code` and `retryable`.

| Code | Exit | Meaning |
|---|---|---|
| `USAGE` | 2 | bad flags, missing input file |
| `UNVERIFIED` | 3 | check ran but some marks were unchecked |
| `MANIFEST_ABSENT` | 3 | a valid video with no embedded manifest (legacy) |
| `MANIFEST_INVALID` | 1 | the manifest cannot be read or parsed |
| `FFMPEG_MISSING` | 1 | ffmpeg/ffprobe not on PATH (retryable) |
| `FFMPEG_FAILED` | 1 | an ffmpeg step failed (retryable) |
| `INTERNAL` | 1 | an unexpected error; the stack is on stderr |

`record --dry-run` prints the resolved plan with no browser. `record --serve
<dir>` starts a loopback static server for the run ({{PREVIEW_URL}} in the
actions file resolves to it) and stops it afterwards; `file://` URLs work
without any server.

## Check a run

    agenttape record examples/flow-page.json --out demo.mp4
    agenttape check demo.agenttape.json   # or: agenttape check demo.mp4

The manifest is written beside the video and embedded in the MP4 metadata.
It records what was said, when, and how each line was checked. `check` re-hashes the video, compares its duration, and re-OCRs
the lines that were OCR-verified; lines checked at capture time (page DOM) and
lines it cannot re-derive are reported as `capture-time` / `unchecked`, never
as pass. See `docs/design/FORMAT.md`.

## CI

A composite GitHub Action records a workflow in CI, uploads the video and
captions, and comments the summary on the pull request. See `docs/CI.md`.

## For agents

`AGENTS.md` (and `SKILL.md`) is the operating contract for an agent driving
the recorder. `docs/LEARNINGS.md` records what works, what was rejected and
why, so dead ends are not repeated. The design docs live in `docs/design/`:
`PRFAQ.md` (press release + FAQ), `DESIGN.md` (high-level design with
failure matrix and honesty split), `FORMAT.md` (the run-manifest RFC) and
`adr/` (decision records). `docs/PRODUCT.md` is the market synthesis.

## Status

MVP skeleton. Not yet released. See `docs/RUNBOOK.md` for the capture
method this was generalized from and the verification gates every
recording must pass (unique frames, OCR-readable content, human view).

## Usage (once installed)

    npm install
    npx playwright-core install chromium   # browsers only; no system deps
    agenttape record examples/flow-page.json --out flow-demo.mp4
    # terminal workflows: serve a tmux session, then record it
    #   gotty -a 127.0.0.1 -p 18099 -w tmux attach -t agenttape-demo
    agenttape record examples/terminal-gotty.json --out terminal-demo.mp4

Requires `ffmpeg` on PATH for the webm -> mp4 transcode; the tool fails
loudly if it is absent.

### Narration

Any action may carry a `narration` line. Each line is spoken with the
ffmpeg `flite` voice and mixed onto the timeline at the action's mark, so
the audio explains what is on screen while it happens:

    {"op":"click","selector":"#journey-begin","pauseMs":4000,
     "narration":"Begin opens the finished journey."}

Options: `--voice <name>`, `--tts kokoro|flite|auto` (auto prefers
Kokoro-82M via `kokoro-js`, falling back to ffmpeg `flite`),
`--no-narration`, `--captions` (writes `.srt` and `.vtt` beside the MP4),
and `--verify` (OCRs the frame at each mark with `tesseract.js` when it is
installed, and checks the narration against it). Narration needs an
`.mp4` output.

`narration` may also be `"auto"`: the line is then spoken from the
accessibility-snapshot diff of that action, filtered to what is in the
viewport. Marks are taken after each action and mapped onto the video
through a recorded flash marker (`sync.rate` in the output is the measured
video rate), so audio does not drift from the picture. A clip longer than
the gap before the next mark is sped up (up to 1.35x) and any remaining
overflow is listed under `overflow` instead of silently shifting the cue.

## Honesty bounds

- Records the browser **viewport** (page/terminal as rendered), not the OS
  window frame (tabs/address bar are out of frame).
- Typing is script-driven, character by character — a synthetic typist,
  stated as such, never presented as a human at the keyboard.
- Narration audio is synthesized speech (ffmpeg `flite`), added after
  capture at the recorded action marks; it is not a live microphone or the
  agent's own voice, and no in-capture captions exist.

## License

Apache-2.0.
