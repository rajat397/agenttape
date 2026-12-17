# Learnings - agenttape

What works, what was tried and rejected, and why. Read this before changing the
recording pipeline so dead ends are not paid for twice. Every entry is grounded
in a run, a test, or a measured number - add the evidence when you add an entry.

## What works (the current architecture)

- **Capture renderer frames, not OS pixels.** `playwright-core` `recordVideo`
  records what the browser painted. OS screen capture is blind to Wayland
  compositor windows (x11grab reads the X root pixmap and gets blank or frozen
  frames).
- **Anchor the clocks with a visible flash.** Playwright exposes no video start
  timestamp. A magenta full-screen flash at a known wall-clock instant is
  detected in the webm with `signalstats` (`UAVG` > ~150, clustered by gaps).
  Two flashes (start and end) give both the offset and the measured rate
  (`sync.rate`, observed 0.996-1.002 across runs).
- **One authored line per step, from the source of truth.** The journey script
  comes from the page's own data (`playground/index.html` journey JSON in
  agentid-core), not from guessing at the screen at runtime.
- **Pace to the narration.** After each action the line is spoken live and the
  frame held until it is heard (`pauseMs` is a floor). Recorded clips are
  reused in the final mix - speech is synthesized exactly once.
- **Deterministic stepping.** `clickRepeat` clicks a fixed number of times,
  one line per click. Counter-driven loops race anything that changes the
  counter (autoplay, animation).
- **Verify, and say how.** OCR of the frame at each mark scores the line.
  Counter lines read from the page's own element are marked
  `verifiedBy: page-dom` (DOM read at capture time), because OCR cannot read
  small counter fonts reliably. Hard numbers that OCR cannot confirm fail the
  run; soft-word mismatches are warnings.

## Rejected approaches (do not repeat without new evidence)

| Tried | Why it failed | Evidence |
|---|---|---|
| OS pixel capture on Wayland | composited window invisible to X11 tools | docs/RUNBOOK dead ends |
| ffmpeg `flite` voice as default | robotic, hard to listen to | user feedback on first demos |
| Narration from live a11y-snapshot diffs | described widget state ("Next is now disabled"), not the flow; tree stayed static through the whole journey | recorded plans, repeated "On screen: ..." lines |
| `body.innerText` fresh-line detection during the journey | reported 0 fresh lines while the visible page changed | debug run: `fresh 0` each chunk |
| Shadow-root text walker instead | no better than innerText; the a11y tree also missed the updates | probe: counter changed via locator, body text grew, walker unchanged |
| Shifting an overlapping cue later | desyncs speech from its picture | 8 s cumulative shift in one run |
| Overlapping speech (mix without dropping) | two voices at once is unintelligible | coverage 1.0 with 12 overlaps |
| Unbounded `apad` in the narration mix | wrote until the disk filled | 6.7 GB in /tmp, ENOSPC |
| `apad=whole_dur=51000` | the bare number is **seconds**: 14 h of audio | three 1.5 GB wavs |
| Muxing a file onto itself | ffmpeg refuses ("same as Input") | mux error |
| OCR of the 18 px counter (4x/8x upscale, threshold, digit whitelist) | misreads 0 as 6/8/copyright, confidence 6-75 | "63 / ©8", "2 0" |
| Counter-driven `clickUntilText` for the scripted walk | autoplay advanced during narration holds, so Next was disabled mid-walk and lines desynced | timeout on `#journey-next` |
| Narrating `clickIfVisible` whether or not it clicked | speaks about a click that never happened | fixed: narrate only on click |
| Pairing a lone flash with the start wall time | the lone flash was the end flash; every cue shifted +58 s | sync `t1: 58` |

## Measurement lessons

- `start_time` in ffprobe does not reveal a content offset; only a marker does.
- A frame at a mark can predate paint: wait ~300 ms after an action before
  reading text or taking the mark.
- Duplicate sampled frames during a still screen are expected; uniqueness is a
  frozen-capture detector, not a content proof.
- `coverage` (spoken ms / duration) measures how much speech exists, **not**
  how much is explained. Do not chase it with filler.
- OCR is noisy on UI text: treat soft matches as hints and hard tokens
  (numbers) as the only automatic failures.
- Regenerate and check generated artifacts (`openapi.json`, clients) after
  protocol changes; a byte-identical client can still hide a stale OpenAPI file.

## Open problems

- TTS voice preference is subjective: voices are selectable (`--voice`);
  af_heart is the default and was judged "better before" at least once - pin a
  choice per demo after listening.
- Verify cannot judge whether a *conceptual* line is apt, only whether words
  appear. Human view remains the final gate.
- The video is a still-frame hold while narration plays; motion during holds is
  whatever the page animates on its own (autoplay is paused for the walk).
- Disk on the dev machine runs near full; long ffmpeg runs must always be
  bounded (`-t`/`whole_dur` with units) or they can fill it.
