# ADR-0004: Never overlap speech - speed up, drop, report

Status: accepted, shipped. Date: 2026-12-18.

## Context
When a line is longer than the gap before the next mark, one of three things
can happen: move it (desync), play both (garble), or shorten/drop.

## Decision
Fit with tempo up to 1.35x; if it still does not fit, drop the line and list it
in `dropped`. Never shift a cue away from its mark.

## Consequences
- Some lines are lost on dense scripts; the loss is declared in the summary.
- The script has to be written for the pacing (short lines per step).

## Alternatives
Shift (rejected: 8 s cumulative desync observed), overlap (rejected: coverage
1.0 with 12 overlaps and unintelligible audio), truncate mid-word (worse than
dropping).

## Confidence
High.

## Reevaluate if
A ducking/priority mixer proves intelligible in listening tests.
