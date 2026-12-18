# ADR-0003: Pace the recording to the narration and reuse the clips

Status: accepted, shipped. Date: 2026-12-18.

## Context
Fixed pauses plus narration of varying length forced three bad outcomes:
speeding speech up beyond natural, dropping lines, or overlapping them. And
synthesizing inside the recorded window recorded the wait as dead air.

## Decision
Speak each authored line before or at its step and hold the frame until it has
been heard (`pauseMs` is a floor). Pre-synthesize the script before the camera
rolls; reuse the live clips in the final mix.

## Consequences
- Every line fits by construction; the video's length follows the explanation.
- A run takes as long as the script plus the actions - no way around it.
- Clips are kept in memory and in the plan, so the mix never regenerates speech.

## Alternatives
Fixed pauses with cue shifting (desync), overlapping speech (unintelligible),
post-hoc stretch with atempo beyond 1.35x (unnatural).

## Confidence
High - every alternative was attempted and observed failing.

## Reevaluate if
A real-time TTS fast enough to generate inside sub-second gaps changes the cost.
