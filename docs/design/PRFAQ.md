# PRFAQ - agenttape

Status: draft, 2026-12-18. Style: Amazon working-backwards (press release + FAQ).
Sources: docs/PRODUCT.md, docs/LEARNINGS.md, the recorded demo runs.

## Press release

**Agent runs become videos that explain themselves - and can be checked.**

*San Francisco, 2026* - Developers and platform teams using AI agents today get a
diff, a trace or a wall of logs and rebuild the story by hand. agenttape, an
open-source CLI from rajat397, turns an agent's browser and terminal run into
one MP4: the workflow as it happened, narrated in plain language, with
captions, and with a record of how each spoken claim was checked against the
screen. Scripts are authored from the product's own source of truth - not
guessed from screenshots - and the recorder holds each step until its
explanation finishes, so nothing is explained while it is no longer visible.
A visible flash anchors the audio to the video's real timeline, so narration
cannot drift. Teams can attach a run to a pull request, an incident, or a QA
report, and anyone can re-watch it without reading a trace.

"An agent's work should be as easy to trust as it is to run," said the
maintainer. "We make the run explain itself, and we show our work when we
check it."

agenttape is Apache-2.0, installs from GitHub or npm, and works with any
Playwright-driven browser workflow.

## Customer FAQ

**Who is it for?** Engineering teams reviewing agent output, QA reproducing
bugs, on-call engineers writing incident reviews, agent platform teams that
want legible runs - and anyone teaching a concept an agent just worked through.

**What do I get?** An MP4 with synchronized narration and an optional SRT/VTT,
plus a JSON run summary (`sync`, `plan`, `coverage`, `dropped`, `verify`).

**Does it need my data?** No. Everything runs locally: your browser, your
ffmpeg, a local TTS model. Nothing is uploaded.

**Can I trust the narration?** It is scripted from source data and checked: the
OCR gate compares each line with the frame it plays over, and counter lines
read from the page are marked `page-dom`. Lines it cannot check are reported
`unchecked`, never `pass` - and a human views the result.

**How long does a run take?** Speech is synthesized before recording; a
two-minute demo takes a few minutes on a CPU, longer on a loaded machine.

**What does it not do?** It does not edit video, does not capture OS chrome or
other apps, does not clone voices, and does not run headful-only tricks.

## Internal FAQ

**Why renderer capture?** OS capture on a composited desktop (Wayland) reads
blank or frozen pixels. Playwright's `recordVideo` captures what the browser
painted. (ADR-0001)

**Why a flash marker?** Playwright exposes no video start timestamp; two
flashes give offset and drift rate. (ADR-0002)

**Why pace to speech?** Fixed pauses forced sped-up, dropped or overlapping
lines. Holding until a line is heard makes every line fit by construction.
(ADR-0003)

**Why never overlap?** Two simultaneous voices are unintelligible; a dropped
line is reported instead. (ADR-0004)

**Why script from source?** Runtime snapshot narration produced "button
disabled" chatter and stayed static through whole pages. (ADR-0005)

**Why open format and agent-first distribution?** The recorder is commodity;
the evidence format and verification are not. (ADR-0006)

**What is the biggest risk?** That a trace plus an LLM summary is "good
enough" for the same reviewers. Kill criterion: repeat use by trial teams.
