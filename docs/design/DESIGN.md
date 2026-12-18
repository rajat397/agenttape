# agenttape - high-level design

Status: 0.2 design, 2026-12-18. Authors: maintainer.
Sources: docs/PRODUCT.md (market synthesis), docs/LEARNINGS.md (measured
history), docs/design/PRFAQ.md, ADR-0001..0006, the run summaries of
flow-demo.mp4 (0.2.0: 162 s, 1920x1080, sync rate 1.0002, 13 lines, 0 dropped,
coverage 0.89).

Where this document says **shipped**, the code in `src/` does it today and a
test or a recorded run shows it. **Target** means designed, not built.

## 1. Context and constraint

An agent acts in a browser and a terminal. The humans who must trust the run
get a diff, a trace or logs. Video is the format people actually watch, but
today it is either a human recording themselves or raw capture with no
explanation.

Constraint: the recorder must be honest - it may only claim what it checked.
Everything runs locally (no upload, no cloud dependency). Node >= 18, system
ffmpeg, Playwright Chromium.

## 2. Customer experience

An agent has finished a task. It writes an actions file (or generates one),
runs `agenttape record`, and gets a two-minute MP4 where each step is shown and
explained, plus captions and a JSON summary. A reviewer watches it instead of
reconstructing the run. If a line could not be verified against the screen, the
summary says so.

## 3. Requirements

### Functional catalog (by actor)

Agent author (shipped unless noted)

- Declare a run as a JSON array of actions: goto, scrollTo, click, clickRepeat,
  clickUntilText, clickIfVisible, type, wait, tmux, assertText, eval.
- Attach narration to any action: a line, an array (one per repeated click), or
  `auto` (accessibility-diff sentence).
- Choose TTS engine, voice and speed; disable narration; choose viewport.
- Get captures and captions in one command, with a machine-readable summary.

Reviewer

- Watch a step-by-step walkthrough where each step stays on screen while it is
  explained (shipped).
- See the effective outcome of a rejected/blocked path, not only the happy path
  (shipped via `clickIfVisible` branch demo).

Auditor / CI (target unless noted)

- Re-check a run: the summary carries sync calibration, the plan, and how each
  line was verified (shipped in the summary; target: persisted as a manifest).
- Attach the MP4 and captions to a PR or incident (target: GitHub Action).
- Redact secrets before muxing (target).

### Non-functional requirements

| Area | Requirement | Status |
|---|---|---|
| A/V sync | narration start within +/-150 ms of its mark | shipped: flash-calibrated, measured rate 0.996-1.002 |
| Determinism | same actions produce the same spoken plan | shipped: authored lines, fixed click counts |
| Coverage | spoken time / duration reported per run | shipped (0.89 on the reference demo) |
| Honesty | every reported check names its method; unknown is `unchecked` | shipped |
| Portability | Linux/macOS/Windows host, Node >= 18 | partial: tested on Linux only |
| Privacy | no network upload of recorded content | shipped (local model, local ffmpeg) |
| Cost | no paid API required | shipped (Kokoro local, flite fallback) |
| Latency | pre-synthesis outside the recorded window | shipped |
| Robustness | missing flash, missing ffmpeg, TTS failure degrade or fail loudly | shipped: see failure matrix |
| Accessibility | captions for all narration | shipped: SRT/VTT |
| Retention | none by default; artifacts are files | shipped |

## 4. Capacity estimation (decision-driving only)

- One 2-minute 1080p run is ~3-8 MB on disk (screen content compresses well;
  measured 3.0 MB for 162 s at 1080p). 1,000 runs/month ~ 3-8 GB: small enough
  that storage-heavy SaaS is not the first product (see PRODUCT.md).
- TTS is CPU-bound: tens of seconds per line on a busy CPU. This, not disk,
  is why speech is pre-synthesized before recording.
- Recording is real-time: a 2.5-minute script takes ~2.5 minutes to record.

## 5. Entities and API

- **Actions file**: JSON array; each entry is one op plus optional `narration`.
- **Mark**: `{ wallMs, text, clip, durationMs, box? }` - one spoken line.
- **Plan step**: `{ atMs, text, durationMs, tempo, overflowMs, skipped, box? }`.
- **Run summary** (stdout): `{ video, source, actions, sync, narration, engine,
  coverage, dropped, plan, captions?, verify? }`.
- **Manifest** (target, FORMAT.md): the summary persisted beside the MP4.

CLI: `agenttape record <actions.json> --out <file.mp4> [flags]`.

## 6. High-level design

```
actions.json
    |
    v
record.mjs ---- pre-synthesize script (Kokoro/flite) ----> clips
    |
    | launch Chromium (maximized, recordVideo)
    | flash(m1) ... per action: act -> mark -> speak -> hold ... flash(m2)
    v
webm
    |
    v
sync.mjs      detect both flashes -> {m1->t1, rate}; map marks
    |
    v
narrate.mjs   plan (fit <=1.35x, else drop) -> mix (adelay/amix/loudnorm/48k)
    |
    v
transcode.mjs webm -> mp4 ; mux AAC
    |
    +--> captions.mjs -> .srt/.vtt
    +--> verify.mjs (optional OCR per mark, page-dom for counters)
    v
flow-demo.mp4 + JSON summary
```

### Flow walkthroughs

1. Start: parse flags; validate that narration needs an .mp4.
2. Pre-synthesis: speak every authored line once, before the recording starts;
   cache clips by text.
3. Record: create context and page; flash; for each action execute it, take a
   mark (after the action, so the line describes what is now on screen), speak
   (or reuse the clip), hold `max(pauseMs, speech + beat)`; flash again; close
   the context (flushes the webm).
4. Calibrate: detect flashes, map marks; fall back to the mark clock if only
   one flash is found (reported).
5. Mix: plan steps, mix kept clips, loudness-normalize, pad to the known video
   length (bounded), mux.
6. Verify (optional): OCR the frame at each mark; counters get `page-dom`;
   numbers that OCR cannot find fail the run; soft mismatches warn.
7. Report: one JSON summary; exit code 1 only on unverifiable hard numbers.

## 7. Deep dives

### 7.1 Sync calibration

Video timeline `t(video)` vs mark clock `w(wall)`:

    t = t1 + (w - m1) / 1000 * rate
    rate = (t2 - t1) / ((m2 - m1) / 1000)

`t1` is the first flash's frame time, `rate` the measured video-per-wall
second. A single flash is ambiguous (start or end?) and is not paired. The
flash is magenta, detected from `signalstats` `UAVG` > 150, clustered by a
0.5 s quiet gap.

### 7.2 Pacing and the plan

For mark i with speech duration d_i and next mark n_i:

    available = n_i - at_i - GAP
    tempo     = d_i > available ? min(1.35, d_i / available) : 1
    duration  = d_i / tempo
    skipped   = (duration - available) > 0

Never shift `at_i`: moving speech away from its picture is the bug this
design exists to prevent. Some lines will be dropped; that is reported.

### 7.3 Verification provenance

| Line source | Checked by | Reported as |
|---|---|---|
| OCR of the frame at the mark | tesseract.js, digit-group match | `pass`/warn fields |
| Counter read from the page's own element | DOM at capture time | `verifiedBy: page-dom` |
| tesseract.js absent | nothing | `unchecked: true` |

## 8. Failure matrix

| Failure | Semantics | Evidence |
|---|---|---|
| ffmpeg missing | fail loudly before recording | runbook |
| TTS model unavailable | fall back to flite, say so | pre-synthesis catch |
| One flash not detected | use mark clock, warn | `warning:` line |
| No flash at all | same | - |
| Disk full during mix | fail; padding is bounded | the 6.7 GB incident |
| Mux onto itself | write temp, rename | mux helper |
| Autoplay changed the step | deterministic stop + fixed clicks | the Next-disabled timeouts |
| Branch not visible | skip click and its line | `clickIfVisible` |
| OCR cannot read a counter | `page-dom` provenance | "63 / ©8" |
| OCR unavailable | `unchecked`, exit 0 | verify block |
| Narrated number not on screen | exit 1 | verify report |

## 9. Scaling path

Recorder stays a local CLI. Next scale steps: a GitHub Action wrapper, a
manifest format that third parties can re-check, then hosted rendering and
retention with attestation (target). Nothing requires a server to record.

## 10. Security, privacy, observability, cost, compliance

- **Security/privacy**: everything local; the only network use is the one-time
  model download. Secrets are masked in narration and captions before
  synthesis, and `redact{selector}` regions are blurred during the transcode.
  The unredacted webm stays in the temp directory, which the README states.
- **Observability**: the JSON summary is the run's diary; the manifest
  (target) persists it.
- **Cost**: $0 per run (local TTS, local ffmpeg).
- **Compliance**: an MP4 is not tamper-evident; audit packaging (hash chain,
  retention) is a later, gated direction.

## 11. Alternatives considered

| Alternative | Why rejected |
|---|---|
| OS screen capture | blind on Wayland (blank/frozen frames) |
| Human-recorded demo | does not scale, goes stale, needs an editor |
| Raw trace + LLM summary | not what most humans watch; no picture of the run |
| Auto-narration from runtime snapshots | widget chatter; a11y tree static during long flows |
| Post-hoc caption burn-in only | captions explain nothing without a script |
| Shifting cues to fit speech | desyncs audio from picture |
| Overlapping speech | unintelligible |
| Cloud TTS by default | network, key, cost, privacy |
| Editor UI / avatars | different product; does not deepen trust |

## 12. Rollout, success criteria, kill criteria

- Rollout: open source, npm/GitHub, agent skill; dogfood every demo.
- Success: 3 of 10 trial teams repeat a run unprompted within 60 days; repeat
  runs per team per month > 1; median time-to-understand for a reviewer drops.
- Kill: if a Playwright trace plus an LLM summary is good enough for the same
  reviewers, stop.

## 13. Today / target honesty split

| Capability | Today | Target |
|---|---|---|
| Browser workflow capture + narration | shipped | - |
| Sync calibration | shipped | - |
| Captions | shipped | - |
| Verification with provenance | shipped (optional dependency) | - |
| Run manifest + `check` CLI | shipped: sidecar + MP4 metadata embedding | - |
| Terminal capture | action exists (tmux), no terminal demo | gotty example |
| PR attachment | shipped: composite action | - |
| Redaction | shipped: text masking, marked regions blurred, best-effort auto scan recorded | improve detection recall |
| Hosted rendering/retention | none | gated on demand |
| Cross-platform | Linux tested | macOS/Windows CI |

## 14. Decision records

Summaries; full text in `docs/design/adr/`.

- ADR-0001 Capture renderer frames, not OS pixels.
- ADR-0002 Anchor clocks with a visible flash; require two.
- ADR-0003 Pace the recording to the narration and reuse the clips.
- ADR-0004 Never overlap speech: speed up, drop, report.
- ADR-0005 Script from the source of truth; verify with provenance.
- ADR-0006 Agent-first open format; no editor UI.

## 15. Open questions (owned)

| Question | Owner | Next evidence |
|---|---|---|
| Is the buyer the agent vendor or the user? | maintainer | 10 trial conversations |
| Video as artifact of record, or view over a trace? | maintainer | reviewer time-to-understand study |
| Pricing unit (run/minute/seat)? | maintainer | after repeat use |
| Maintenance cost per customer when pages change | maintainer | first 3 integrations |
| Will an auditor ever accept an MP4? | maintainer | one auditor interview |

## Appendix: sources

- docs/LEARNINGS.md (every measured fact and rejected approach)
- docs/PRODUCT.md (market ranking and wedge)
- docs/design/PRFAQ.md, FORMAT.md, adr/
- Reference run: flow-demo.mp4 summary, 2026-12-18.
