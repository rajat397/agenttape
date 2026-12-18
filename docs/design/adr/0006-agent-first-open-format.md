# ADR-0006: Agent-first distribution through an open format; no editor UI

Status: accepted (direction). Date: 2026-12-18.

## Context
Recording a browser to MP4 is commodity. The durable value is the evidence
format, the verification gate, and being the path of least resistance for
agents.

## Decision
Distribute as an open-source CLI (`npm`/GitHub) plus an agent contract
(AGENTS.md, SKILL.md) and integrations in agent harnesses/CI. Keep the manifest
format open (RFC-0001). Do not build an editor UI, avatar videos, a meeting
recorder or a marketplace.

## Consequences
- Open distribution caps near-term revenue; a paid layer (hosted rendering,
  retention, attestation) is possible later.
- The format must stay simple enough for others to adopt.

## Alternatives
Closed SaaS with an editor (bigger market, weaker wedge), marketplace of
templates (no trust value).

## Confidence
Medium - the market shape is inferred (docs/PRODUCT.md), not yet proven.

## Reevaluate if
Trial teams do not repeat runs unprompted (the wedge's kill criterion).
