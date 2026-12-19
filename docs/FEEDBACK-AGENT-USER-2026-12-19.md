# Feedback from an agent user - 2026-12-19

Written by an AI agent that used agenttape for a real job: recording a narrated
product story video for `agentid` (three cuts), tuning pacing, and running the
test suite. This is the verbose complaint log, not a review of the concept. The
concept is good. The agent experience is where the pain is.

Context of use:
- OS: Linux, bash. Node 22.23.0. ffmpeg 4.4.2 with flite. Playwright Chromium
  revisions already cached.
- Commands actually run: `npm test`, `node src/record.mjs record actions.json
  --out ... --headless --tts flite --voice rms/--pace narration-v1 --captions`,
  `node src/record.mjs check <manifest>`, plus manual `ffprobe`/`ffmpeg`
  verification.
- What I produced: `agentid-story.mp4`, `-v2.mp4`, `-v3.mp4` and the pace
  planner in `src/pace.mjs`.

Severity: P0 = blocks or corrupts an agent run; P1 = costs real time or hides
truth; P2 = polish.

---

## P0

### P0-1. No invocable `agenttape` command
- What happened: `command -v agenttape` -> not found. `package.json` declares
  `bin: { agenttape: "./src/record.mjs" }`, but `src/record.mjs` is mode 664
  (not executable) and nothing on PATH links it.
- Evidence: `ls -la src/record.mjs` -> `-rw-rw-r-- ... record.mjs`;
  `command -v agenttape` -> empty.
- Why it hurts: every invocation had to be `node src/record.mjs ...` from the
  repo root. An agent that only knows the public interface cannot invoke the
  tool, and cwd-relative paths become part of the contract by accident.
- Expected: `agenttape record ...` works after documented setup.
- Fix: make the file executable, document `npm link` (or ship a `bin/agenttape`
  shell wrapper), and state the supported invocation in the README.

### P0-2. stdout is not machine-safe
- What happened: the final summary is JSON on stdout, but warnings/errors go to
  stderr. Piping `2>&1` (the natural way to capture everything) produced
  non-JSON, and my parser failed twice with
  `json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)`.
- Evidence: two record runs piped into `python3 -c "json.load(sys.stdin)"`
  crashed exactly this way; the raw run then showed the ffmpeg stack trace.
- Why it hurts: an agent's primary interface is the summary object. Mixing log
  text into it breaks automation and forces fragile re-parsing.
- Expected: stdout carries exactly one JSON object; all human logs on stderr;
  optional `--json` to force it.
- Fix: audit `console.log`/`console.error`, keep stdout pure, add `--json`.

### P0-3. No capability probe (`doctor`)
- What happened: nothing reports, in one call, whether ffmpeg/ffprobe exist,
  whether the cached Chromium revision matches `playwright-core`, which flite
  voices exist, whether kokoro is importable, or whether tesseract is present.
  I checked each by hand.
- Evidence: the `--tts auto` path sets `engine = 'kokoro'`, then fails to import
  `kokoro-js` and falls back to flite with only a stderr line. I learned the
  voice was flite only from the summary, after recording.
- Why it hurts: agents plan before acting; missing capabilities should be known
  before a 70-second browser run, not discovered from a fallback message.
- Expected: `agenttape doctor --json` -> `{ffmpeg, ffprobe, chromium, voices,
  kokoro, tesseract, node}` with versions and booleans; and `degraded` surfaced
  in the record summary.
- Fix: add a doctor command and put degraded mode in the JSON summary.

### P0-4. Errors are stack traces, not typed failures
- What happened: a malformed concat filter produced a Node stack ending in
  `Error: ffmpeg failed: [AVFilterGraph ...] Unable to parse graph description`.
- Evidence: `src/narrate.mjs` `run()` throws `new Error(command + ' failed: ...')`.
- Why it hurts: an agent must parse prose to know what failed and whether to
  retry. A stack trace also leaks internals instead of an interface.
- Expected: `{code: "FFMPEG_FILTER_INVALID", message, detail, retryable}` and
  distinct exit codes (usage, render, verify).
- Fix: typed error class, stable codes, clean message on stderr, JSON form with
  `--json`.

---

## P1

### P1-5. No `--dry-run` / plan output
- `narrate()` supports a `dryRun` internally, but the CLI never exposes it.
- I could not inspect the segment plan, estimated durations, pause table output
  or projected wpm before committing to a full recording.
- Expected: `agenttape record actions.json --dry-run --json` -> the plan,
  expected duration, narration marks, without launching the browser.

### P1-6. `check` exits 0 when marks are unchecked
- Evidence: `node src/record.mjs check agentid-story-v3.agenttape.json; echo $?`
  -> `0`, while the output ends with `check: some lines are unchecked (install
  tesseract.js to re-check OCR lines)`.
- Why it hurts: exit 0 means "verified" to an agent. Unchecked is not verified.
- Expected: non-zero (or `--strict`) when marks are unchecked; and a documented
  exit-code table.

### P1-7. Local-page orchestration is on the caller
- No `--serve <dir>` option, and `file://` support is undocumented/untested.
- I had to start `python3 -m http.server`, then kill it. My `pkill -f
  "http.server 8123"` matched its own shell and hung the tool call for 120 s.
- Expected: the recorder owns the lifecycle (`--serve <dir>` starts/stops), or
  it accepts `file://` and documents it. At minimum, the README shows a
  PID-safe pattern.

### P1-8. Legacy artifacts are uncheckable and it is silent
- The agentid flow video has audio but no embedded manifest, so `check` cannot
  say anything about it and its voice is now unknowable.
- Expected: `check` says "legacy artifact: no manifest" explicitly.
- Related: new runs now record engine/voice/pace (good), but there is no schema
  version on that metadata to evolve it.

### P1-9. No machine-readable capability/contract surface
- `AGENTS.md` is good prose, but an agent branches on facts. There is no
  `agenttape capabilities --json` listing ops, engines, voices, verification
  availability and the action-script schema version.

### P1-10. Flags can be silently inert
- Evidence: `--speed` is accepted on the CLI and passed to `synthesize`, but the
  flite branch never uses it (`kokoroOptions({ voice, speed })` is kokoro-only
  in `src/narrate.mjs`). On flite, `--speed 0.8` does nothing and says nothing.
- Why it hurts: a silently ignored flag is worse than a missing one; the agent
  believes it changed behavior.
- Expected: warn `"--speed ignored for flite; use --pace"` or implement it with
  a global `atempo`.

---

## P2

### P2-11. Docs are human-first
- README leads with `npm install` and `npx playwright-core install chromium`,
  with no guidance for "kokoro absent", "browsers already cached at several
  revisions", or "no tesseract".
- `AGENTS.md` is strong, but there is no one-page "run this in an agent" path.

### P2-12. No cross-run cache/resume
- Each rerun re-synthesizes every line and re-records the browser. A failed long
  run starts over. A content-addressed cache of synthesized clips keyed by
  (text, voice, engine, profile) would make iterations cheap.

### P2-13. Defaults are opinions hidden from `--help`
- `--tts auto` actually means "kokoro, then flite on failure".
- Pacing is now on by default; the voice default changed.
- `--help` should print the resolved default and the fallback chain.

### P2-14. Verification is optional and mostly unavailable
- `--verify` needs `tesseract.js`, which is not installed; most marks end
  `unchecked`. There is no summary line like `verified 0/6, unchecked 6`.
- Expected: an explicit count and a non-zero exit under `--strict`.

### P2-15. No audio-quality report
- The manifest reports durations, but not rate (wpm), silence share, loudness
  target vs measured, or clipping. I added a `voiceQuality` gate in this
  session, but it should be a first-class documented field, not a local patch.

### P2-16. Browser/viewport assumptions
- Default viewport 1920x1080; the page is designed responsively, but there is no
  documented guidance for mobile aspect or for capturing a window region.

---

## Process hazards (not strictly the tool, but the agent workflow around it)

- Background server management: see P1-7. A recorder that agents drive should
  not require the agent to manage a web server and a pid.
- Shell self-matching: `pkill -f "<pattern>"` kills the shell running it when
  the pattern appears in its own command line. Documented safe alternatives:
  `fuser -k 8123/tcp`, or capture the pid at start.

## What genuinely worked

- `npm test` is fast (~1 s) and is an executable spec (91 tests by the end).
- The manifest is embedded in the MP4 and checkable offline - excellent for
  trust and reproducibility.
- The final JSON summary is rich when nothing pollutes it.
- Deterministic action scripts + a real `AGENTS.md` contract are the right
  foundation.

## Suggested fix order

1. P0-3 doctor (cheap, removes the biggest unknown)
2. P0-2 stdout discipline + `--json`
3. P0-4 typed errors + exit codes
4. P1-5 dry-run
5. P0-1 executable entry point / wrapper
6. P1-7 serve/file://
7. P1-6 strict check, P1-10 inert-flag warning
8. P2s
