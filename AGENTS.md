# AGENTS.md - using agenttape as an agent

agenttape records a browser workflow as one MP4 with a spoken explanation, and
checks its own claims. This file is the operating contract for an agent driving
it. Read `docs/LEARNINGS.md` before changing the pipeline.

## Run

    npm install
    npx playwright-core install chromium
    node src/record.mjs record <actions.json> --out demo.mp4 [options]

Options: `--headless`, `--viewport WxH` (default 1920x1080), `--no-narration`,
`--tts kokoro|flite|auto`, `--voice NAME`, `--speed 0.7-1.1`,
`--captions`, `--verify`, `--dry-run`, `--serve <dir>`.

Exit codes: 0 success (check: verified), 1 failure (check: failed), 2 usage,
3 unverified (check found `unchecked` marks; `--allow-unchecked` accepts them).

`node src/record.mjs` prints one JSON summary: `sync`, `narration`, `engine`,
`coverage`, `dropped`, `plan`, `captions`, `verify`, `manifest`. Treat that
output as the run's diary and quote it - never claim a video exists before
reading it. `node src/record.mjs check <manifest>` re-checks a finished run.

## Actions (JSON array, one object per step)

    goto{url,waitMs}        scrollTo{selector,pauseMs}
    click{selector,pauseMs} clickRepeat{selector,times,narration[]}
    clickUntilText{selector,target,targetSelector,everyMs,max}
    clickIfVisible{selector,pauseMs}  type{selector,text}  wait{ms}
    tmux{session,text,enter,pauseMs}   assertText{selector,includes}
    eval{js}  redact{selector}

Any action may carry `narration`: one line, an array (one line per repeated
click), or `"auto"` (a11y-diff sentence - weakest; prefer authored lines).

## Narration quality

Before changing voice, pacing, or narration text, read `docs/VOICE.md`. Pacing
(`--pace narration-v1`) is on by default, the manifest records engine/voice/pace,
and the run reports a measured `voiceQuality` verdict (wpm, silence share).

## Rules

1. **Script first, from the source of truth.** Read the product's own content
   (repo data, page source) and write one plain-language line per step, in
   Feynman style: what it is, why it exists, an analogy if it helps. Never
   derive the script from screenshots or OCR at runtime.
2. **Name the flow, not the widgets.** "The agent gets the slip but never the
   master key", not "a button is now disabled".
3. **Let the recorder pace.** Holds are sized to the spoken line automatically;
   do not hand-tune pauses to fit speech. Speech is pre-synthesized before
   recording starts, so a slow voice never becomes dead air in the video.
4. **Control animations before stepping.** If the page auto-advances, stop it
   first (DOM-level `eval` click; a real mouse click can *resume* autoplay
   because hovering pauses it), then use `clickRepeat` so line i and click i
   match.
5. **Verify before reporting.** Run the gates: ffprobe (both streams, aligned
   durations), sampled-frame uniqueness, audio RMS (not silent), OCR spot
   check, and the human view. `--verify` marks counter lines `page-dom`;
   anything `unchecked` is not a pass.
6. **Report honestly.** Dropped lines, soft-word mismatches, overflow, and
   coarse OCR are stated, not hidden. Silence is better than overlapping
   speech.

## Layout

    src/record.mjs      drive the browser, speak, calibrate, mux, report
    src/sync.mjs        flash detection and wall-clock -> video mapping
    src/narrate.mjs     TTS, overlap-free planning, mixing
    src/summarize.mjs   a11y-diff explanations ("auto" narration)
    src/verify.mjs      narration-vs-OCR scoring
    src/captions.mjs    SRT/VTT from the same plan as the audio
    src/transcode.mjs   webm -> mp4, audio mux
    test/               the executable spec: run `npm test` from the repo root only
