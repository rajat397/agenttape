# ADR-0005: Script from the source of truth; verify with provenance

Status: accepted, shipped. Date: 2026-12-18.

## Context
Narration derived from live screenshots/snapshots produced shallow widget
chatter, missed updates, and could not say why a line was true.

## Decision
Author the script from the product's own data (journey JSON, docs, types).
When checking, record how: OCR for free text, page DOM for counters, and
`unchecked` when nothing could run. Hard numbers that OCR cannot confirm fail
the run; soft mismatches warn.

## Consequences
- Lines explain concepts, not just pixels.
- The verification gate is honest but cannot judge conceptual aptness; a human
  view remains the final gate.
- Counters verified by DOM are marked `page-dom` and cannot be re-derived
  offline by a third party (open problem in FORMAT.md).

## Alternatives
Runtime-derived narration (rejected with evidence), OCR-only verification
(rejected: cannot read 18 px counter fonts), claiming pass when unchecked
(rejected: dishonest).

## Confidence
High.

## Reevaluate if
A visual model can judge semantic match better than word matching.
