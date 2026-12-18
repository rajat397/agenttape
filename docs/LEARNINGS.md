# Learnings - agenttape

What works, what was tried and rejected, and why. Read this before changing the
recording pipeline so dead ends are not paid for twice. Every entry is grounded
in a run, a test, or a measured number - add the evidence when you add an entry.

## The reproducible recipe

From a clean checkout to a narrated demo:

    npm install
    npx playwright-core install chromium
    node src/record.mjs record examples/flow-page.json --out demo.mp4 \
      --captions --speed 0.85

What the run does, in order:

1. **Pre-synthesize the script** (Kokoro, one loaded model per process) before
   the camera rolls. Synthesis is slow on CPU and must not be recorded.
2. Launch Chromium **maximized at the display's native size** (default
   1920x1080), record the renderer's frames.
3. Flash magenta at a known wall-clock instant (start), run the actions, flash
   again (end).
4. After each action, speak its line and **hold the frame until it is heard**;
   then move on.
5. Detect both flashes in the webm, map the marks onto the video timeline.
6. Transcode to MP4, mix the kept clips at their marks, pad to the known
   length, mux AAC.
7. Write captions from the same plan; optionally OCR-verify each line.

Acceptance gates for every run: `ffprobe` shows video + audio with aligned
durations, sampled frames are nearly all unique, audio RMS is not silence, and
a human watches the result.

## What works (the current architecture)

- **Capture renderer frames, not OS pixels.** `playwright-core` `recordVideo`
  records what the browser painted. OS screen capture is blind to Wayland
  compositor windows (x11grab reads the X root pixmap and gets blank or frozen
  frames).
- **Anchor the clocks with a visible flash.** Playwright exposes no video start
  timestamp. A magenta full-screen flash at a known wall-clock instant is
  detected in the webm with `signalstats` (`UAVG` > ~150, clustered by gaps).
  Two flashes (start and end) give both the offset and the measured rate
  (`sync.rate`, observed 0.996-1.002 across runs). A lone flash is ambiguous
  and must not be paired.
- **Script from the source of truth.** The journey script comes from the page's
  own data (the journey JSON embedded in agentid-core's `playground/index.html`)
  and the repo's own docs - not from guessing at the screen at runtime.
- **Teach, don't label.** Each line follows Feynman: an everyday intuition, the
  mechanism, then why it matters. Name the flow, not the widgets.
- **Pace to the narration.** After each action the line is spoken live and the
  frame held until it is heard (`pauseMs` is a floor). Recorded clips are reused
  in the final mix - speech is synthesized exactly once.
- **Deterministic stepping.** Stop autoplay, then `clickRepeat` a fixed number
  of times, one line per click. Counter-driven loops race anything that changes
  the counter.
- **Verify, and say how.** OCR of the frame at each mark scores the line.
  Counter lines read from the page's own element are marked
  `verifiedBy: page-dom` (DOM read at capture time), because OCR cannot read
  small counter fonts reliably. Hard numbers OCR cannot confirm fail the run;
  soft-word mismatches are warnings.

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
| `--tts auto` left as the literal string | the live hold path compared it to `"kokoro"`, fell through to flite: the "accent was better before" regression | identical clip durations across two runs |
| Loading Kokoro per line | minutes per line on a busy CPU | marks 20-50 s apart, coverage 0.195 |
| Synthesizing during the recording | the wait is recorded as dead air | same run |
| Mouse-clicking Pause to stop autoplay | hovering the page pauses autoplay first, so the click *resumed* it; the long hold then ran to the end and Next disabled | timeout on `#journey-next` |
| 1280x800 default capture | small text, wasted screen | user asked for full screen |
| `boxblur=10` (luma) | ffmpeg 4.4 caps luma radius at 9 | transcode error |
| `boxblur=9:2` | chroma radius defaults to luma; 4.4 caps chroma at 4 | "Invalid chroma_param radius value 9" |
| Manifest builder assuming a plan | `--no-narration` runs have none | TypeError on a real run |
| Manifest built inline instead of bound | the embed step referenced an undefined name | ReferenceError after a full run |
| Validity requiring the file hash | an embedded manifest cannot hash its own container | check rejected a legitimate manifest |

## Measurement lessons

- `start_time` in ffprobe does not reveal a content offset; only a marker does.
- A frame at a mark can predate paint: wait ~300 ms after an action before
  reading text or taking the mark.
- Identical durations across runs mean something did not change - suspect a
  silently ignored option (this is how the flite fallback was found).
- A summary label can hide the truth: `engine: pre-synthesized` said nothing
  about which voice spoke the clips.
- Duplicate sampled frames during a still screen are expected; uniqueness is a
  frozen-capture detector, not a content proof.
- `coverage` (spoken ms / duration) measures how much speech exists, **not**
  how much is explained. Do not chase it with filler.
- OCR is noisy on UI text: treat soft matches as hints and hard tokens
  (numbers) as the only automatic failures.
- Regenerate and check generated artifacts (`openapi.json`, clients) after
  protocol changes; a byte-identical client can still hide a stale OpenAPI file.
- Long ffmpeg runs must be bounded (`-t`, `apad=whole_dur=<n>ms`) or they can
  fill the disk.

## Method that transfers to other tasks

1. **Find the limiting factor first.** For the demo it was never the capture;
   it was that the script had no source of truth and the clocks were unanchored.
2. **Measure before and after every change.** Marker calibration, clip
   durations, plan timings, coverage - each fixed a guess.
3. **Write the falsifier.** "If the engine were Kokoro, durations would differ" -
   they did not, so it was flite.
4. **Prefer source-of-truth extraction over inference from artefacts.**
   Journey data from the HTML, not OCR of frames.
5. **Do the slow work before the timed window.** Pre-synthesize speech; never
   record a wait you did not intend.
6. **Pace content to comprehension, not to a fixed timer.** Hold until the
   explanation is done.
7. **Verify with provenance.** Say how each claim was checked (`page-dom`, OCR,
   human) and never report `unchecked` as `pass`.
8. **Keep a rejected-approaches ledger.** This file.


## Tools, and how each was used effectively

| Tool | Role here | Effective usage | Where it fell short |
|---|---|---|---|
| playwright-core 1.66 + Chromium | the only honest capture source | headed, maximized context with `recordVideo`; locators to drive and poll the page; `ariaSnapshotJSON({boxes:true})` for semantics plus viewport filtering; `page.evaluate` for DOM truth, the flash overlay and the `eval` op; `page.video().path()` then `context.close()` to flush the webm; `boundingBox()` to crop verification frames | no video start timestamp; a11y tree can stay static while a region updates; `innerText` misses shadow content |
| ffmpeg 4.4 | detection, speech fallback, mixing, gates | `signalstats,metadata=print` to find the flash by `UAVG`; `flite=textfile=` as the zero-install TTS fallback; `atempo` (fit), `adelay` (place), `amix normalize=0` (no pumping), `loudnorm I=-16` (level), `aresample=48000` (one rate), `apad=whole_dur=<n>ms` (bounded pad); `fps=2` frame extraction; `astats` for RMS; transcode + `-map 0:v -map 1:a -c:v copy -c:a aac -shortest` mux | bare duration numbers are seconds; unbounded `apad` fills the disk; refuses to mux a file onto itself |
| ffprobe | proof of what a file is | stream/duration checks on every output (video 161.92 s vs audio 161.83 s), packet times for offset checks, clip durations that feed the plan | `start_time` says nothing about content offset |
| kokoro-js 1.2.1 (Kokoro-82M q8) | the voice | loaded once per process (`from_pretrained` in a cached promise); `generate(text, {voice, speed})`; `audio.save(wav)`; voices listed and sampled for the user to choose | slow on CPU: must run before recording; q8 quality is the practical ceiling here |
| tesseract.js | independent check of narration against the frame | optional dynamic import so the gate says `unchecked` instead of failing when absent; recognition of cropped, upscaled frames | cannot read the 18 px counter font reliably at any setting tried |
| node --test + assert/strict | the executable spec | one test file per module; pure functions first (`planSegments`, `mixArgs`, `calibrate`, `mapMark`, `toSrt`, `scoreNarration`, `freshText`, `kokoroOptions`); 45 tests total | cannot test the browser or audio I/O - those stay runbook gates |
| npm / bun | package management per repo | npm for agenttape, bun for opencode; never mix lockfiles | - |
| python3 | structured editing and data extraction | extracting the journey JSON from `playground/index.html` (`re` + `html.unescape` + `json`), rewriting action scripts and applying focused edits | - |
| git, gh, gh-axi | publishing | `git init -b main`, commit, `gh-axi repo create --public`, push; `gh issue create`, `gh pr create --base dev --body-file` | gh on this host lacks `search`; several `gh repo view --json` fields are unsupported |
| md5sum, awk, sort | frame-uniqueness gate | `md5sum frames/*.png | awk '{print $1}' | sort -u | wc -l` compared with the frame count | duplicates during stills are expected |
| nohup + polling | long runs that survive interruption | detached recording, then `ps` + output-file polling; the JSON diary is only read when complete | no live progress until the run ends |
| xrandr | sizing the capture | read the display's native 1920x1080 before choosing the viewport | XWayland only reports what it sees |

## Procedures that worked

1. **Source-first script authoring.** Read the product's own data and types
   (`playground/index.html`, `journey-model.ts`), then write one teaching line
   per step. Never infer content from screenshots.
2. **RED before GREEN.** For every new module: write the failing test, run it,
   watch it fail, implement, rerun. The tests doubled as the design review and
   as the regression net when the architecture changed (e.g. shifting ->
   tempo -> drop).
3. **Marker calibration.** Flash at two known wall-clock instants, detect both
   in the recording, derive offset and rate, map every mark through that
   calibration. Verify the rate is near 1 (0.996-1.002 observed) - a wild rate
   means the flashes were mispaired.
4. **The JSON diary as evidence.** Each run prints `sync`, `plan`,
   `coverage`, `dropped`, `verify`. Read it before claiming anything; a
   surprising number (identical durations, marks 50 s apart, coverage 0.195)
   is a bug report.
5. **One change per iteration.** Name the limiting factor (disk, sync, voice,
   pacing, content), fix it, re-measure. This record is the list of iterations.
6. **Pre-synthesis before the timed window.** Load the model and speak every
   line first; the recording then contains only intended content.
7. **Deterministic interaction.** Stop autoplay with a DOM-level click, step
   with `clickRepeat`, and only narrate an action that actually happened.
8. **Verification with provenance.** OCR for free text, page DOM for counters,
   `unchecked` never reported as `pass`, human view as the final gate.
9. **Failure triage.** Get the exact error, then classify: pre-existing or
   mine? (A `git stash` comparison proved a session-log failure was triggered
   by my change acquiring a Location, not by the test itself.)
10. **Resource care.** Bound every ffmpeg run, delete temp artifacts, check
    `df -h` before and after, and never start a heavy batch you cannot stop.

## Open problems

- TTS voice and speed preference is subjective: voices are selectable
  (`--voice`), speed is clamped 0.7-1.1 (`--speed`). Pin a choice per demo after
  listening.
- Verify cannot judge whether a *conceptual* line is apt, only whether words
  appear. Human view remains the final gate.
- Motion during holds is whatever the page animates on its own (autoplay is
  stopped for the walk).
- Disk on the dev machine runs near full; see the bounded-ffmpeg note.
- Automatic secret detection is best-effort (regex over visible text). A miss
  cannot be ruled out, so it is a warning surface, never a gate.
