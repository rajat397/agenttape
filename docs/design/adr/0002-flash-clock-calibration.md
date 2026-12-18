# ADR-0002: Anchor clocks with a visible flash; require two

Status: accepted, shipped. Date: 2026-12-17.

## Context
Marks use `Date.now()`; the video has its own timeline that starts at context
creation and can drift. Playwright exposes no video start timestamp.

## Decision
Flash a full-screen magenta overlay at two known wall-clock instants (start and
end). Detect them in the recording via `signalstats` UAVG (>150, clustered by a
0.5 s gap). Map marks:

    t = t1 + (w - m1) / 1000 * rate
    rate = (t2 - t1) / ((m2 - m1) / 1000)

A single flash is ambiguous and is NOT paired; the mark clock is used instead
and the fallback is reported.

## Consequences
- Measured offset and drift (rate 0.996-1.002 across runs); one wrong pairing
  once shifted every cue by ~58 s, which this rule now prevents.
- The flash is visible in the first/last half second of the video; acceptable,
  and it doubles as a "this recording is calibrated" signal.

## Alternatives
Container `creation_time` (not the same clock, dropped on transcode), frame
index math on a VFR webm (wrong), assuming clocks agree (the original bug).

## Confidence
High - the +58 s incident is evidence for the strict pairing.

## Reevaluate if
Playwright exposes a recorded start timestamp or screencast timestamps.
