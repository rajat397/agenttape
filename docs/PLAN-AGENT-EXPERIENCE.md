# Plan - the agent experience (from first principles)

Status: proposed, 2026-12-19. Evidence: `docs/FEEDBACK-AGENT-USER-2026-12-19.md`
(a real agent user's complaint log), `docs/VOICE.md`, `AGENTS.md`,
`docs/design/DESIGN.md`. Derived with the `first-principles` reasoning agent,
then synthesized here; where this plan disagrees with the feedback's
suggested order, the reason is stated.

## The problem, one level down

An agent user can only perceive: **exit status, byte streams, files,
elapsed time, signals**. Everything else (help prose, colours, docs) is for
humans. Judged against that, agenttape today is a human-oriented pipeline
that an agent happens to call:

- the summary is JSON, but stderr/stdout discipline is accidental, so `2>&1`
  breaks parsing (P0-2);
- there is no invocable entry point and no capability probe (P0-1, P0-3);
- failures are stack traces, so the only reliable signal is "nonzero" (P0-4);
- `check` exits 0 when it verified nothing (P1-6);
- flags can be silently inert (P1-10).

These are not independent bugs. They share one root: **no declared interface
contract**. The interface is whatever `src/record.mjs` happens to print or
throw.

## The interface contract (build this first)

1. **One entrypoint.** `bin/agenttape` (executable) + package `bin`, so
   `agenttape <command>` works wherever the package is installed or linked.
2. **Exactly one JSON envelope on stdout per run.** All logs, warnings and
   stack detail go to stderr. `--human` may pretty-print for people; the
   default is machine-readable.
3. **Exit-code classes** (documented and tested):
   - `0` success (and, for `check`, every mark verified or capture-time)
   - `1` runtime failure (typed error in the envelope)
   - `2` usage error (bad flags, missing file)
   - `3` unverified (marks `unchecked`; opt out with `--allow-unchecked`)
4. **Typed errors**: `{ code, message, detail?, retryable }` with stable codes
   (e.g. `USAGE`, `FFMPEG_MISSING`, `FFMPEG_FILTER_INVALID`, `TTS_UNAVAILABLE`,
   `BROWSER_LAUNCH`, `MANIFEST_INVALID`, `DISK_FULL`), never a stack trace as
   the interface.
5. **Resolved defaults are echoed** in every envelope (`engine`, `voice`,
   `speed`, `pace`, `viewport`, fallback chain), so no default is hidden.
6. **One status vocabulary** shared by `record`, `check` and `doctor`:
   `pass | fail | unchecked | capture-time | degraded`.

## Phases (ranked by what unblocks what)

### Phase 1 - Contract skeleton (foundation) - DONE (0.10.0)

- `bin/agenttape` wrapper + executable bit; README states the supported
  invocation.
- stdout purity audit: envelope written once at the end; everything else
  stderr.
- Exit-code table + typed `AgentTapeError` class with codes and `retryable`.
- Envelope version field (`contract: 1`) and echoed resolved defaults.

Acceptance (TDD), met: `bin/agenttape` is executable and declared; stdout is
one envelope (`contract`, `ok`, `command`) with typed `error {code, message,
retryable}`; exit classes 0/1/2/3 with `checkExitCode`; resolved defaults are
echoed. Tests: `test/errors.test.mjs`, `test/contract.test.mjs`,
`test/cli.test.mjs` (spawned CLI); smoke run verified envelope + defaults +
auto redaction. Every ffmpeg failure site in transcode/narrate now throws a typed,
retryable error (`FFMPEG_MISSING` / `FFMPEG_FAILED`), pinned by tests that
strip PATH. Process lesson: an acceptance item without a test is not done -
it is a footnote, and a footnote is not a pass.
Falsifier: the envelope needs more than one object on stdout, or codes do
not map cleanly to exit classes.

### Phase 2 - Truth surface - DONE (0.11.0)

- `agenttape doctor --json`: node, ffmpeg/ffprobe, cached chromium revision
  vs `playwright-core`, flite voices, kokoro importable, tesseract, disk
  free - plus `degraded[]` reasons.
- `record` surfaces `degraded` (e.g. kokoro requested but unavailable ->
  `engine: flite` with `degraded: ["kokoro"]`), not just a stderr line.
- strict `check`: exit 3 when any mark is `unchecked` (`--allow-unchecked`
  restores 0); legacy artifact with no manifest is an explicit
  `MANIFEST_ABSENT` report, never silence.
- flag applicability: `--speed` on flite warns in `warnings[]` (or applies
  `atempo`; warn first).

Acceptance: every runtime failure observed in the feedback is either
predicted by `doctor` or classifiable by an error code.

Met in 0.11.0: `doctor` (capabilities + `degraded`), flag `warnings`,
`degraded` in the record envelope on a Kokoro fallback, `MANIFEST_ABSENT`
for legacy artifacts (exit 3). Tests: test/doctor.test.mjs and the CLI spawn
tests.
Falsifier: doctor's probes do not correlate with real failures.

### Phase 3 - Plan before act - DONE (0.12.0)

- `record --dry-run`: resolved config, per-line plan (text, atMs,
  durationMs, tempo, skipped), estimated duration, projected coverage, no
  browser launched.

Acceptance: the dry-run plan equals the executed plan field-for-field for
the same actions and engine; the duration estimate is within a stated
tolerance.
Falsifier: the plan diverges from execution (then it is marketing, not a
plan).

### Phase 4 - Durability - DONE (0.12.0)

- Content-addressed TTS cache keyed by (text, engine, voice, speed,
  tool version); preserved work directory path printed in the envelope;
  manifest gains `schemaVersion`.
- A failed rerun reuses every already-spoken clip (falsifier: near-zero
  hit rate -> drop the phase).

### Phase 5 - Environment ownership - DONE (0.12.0)

- `file://` support tested and documented first; add `--serve <dir>` with
  an owned lifecycle only if `file://` does not cover real cases.
- PID-safe server guidance in the README in all cases (no `pkill -f`).

### Phase 6 - Docs - DONE (0.12.0)

- One-page "run this as an agent" path.
- Exit-code and error-code tables generated from the same source as the
  code, not retyped.

## Deliberately not building

Opt-in `--json` (the default must be safe); a separate `capabilities`
command (doctor carries static and dynamic sections); full browser-state
resume; daemon, queue or plugin system; interactive TUI; auto-installing
dependencies; cloud upload; in-tool retry loops.

## Why this order and not the feedback's

The feedback suggests `doctor` first. Doctor's output shape is part of the
contract: built before it, it would be redesigned after Phase 1. The
contract is cheap and everything else reads from it. Environment ownership
(`--serve`) is last because `file://` may make it unnecessary.

## Open questions

- Which consumers parse the output (jq, Python, tool-call wrappers)? Shapes
  the envelope, not the decision.
- Is OCR available in target environments? Decides the strictness default.
- Are multi-minute runs common? Decides cache/resume priority.

## Base-state caution

The working tree currently carries uncommitted work from the feedback
session (`docs/VOICE.md`, `src/pace.mjs`, edits to `record.mjs`,
`narrate.mjs`, `manifest.mjs`, `AGENTS.md`). Reconcile or land that before
Phase 1 so the contract is built on a known base.

## Completion (0.12.0)

All six phases are implemented and tested (125 tests): contract (0.10.x),
truth surface (0.11.0), dry-run, durability (content-addressed TTS cache,
manifest schemaVersion, workdir in the envelope), environment ownership
(file:// documented; --serve with an owned lifecycle, verified end to end),
and docs (agent path, error-code table kept honest by a test that scans the
source). The 10-team trial in PRODUCT.md remains the open business item.
