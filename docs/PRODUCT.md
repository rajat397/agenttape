# agenttape - product

Status: 0.2.0, open source (Apache-2.0). What follows is the synthesis of two
independent reviews (market research and a VC-partner pass) against what the
tool can actually do today.

## One line

Agent runs become narrated, verified videos: one MP4 that shows the workflow
and explains it in plain words, with captions and a record of how each claim
was checked.

## Problem

Agents act fast and leave thin evidence: a diff, a trace, a wall of logs. The
person who has to trust the run - a reviewer, an on-call engineer, a QA lead,
an auditor - rebuilds intent by hand. Video is the format humans actually
watch, but today it is either a human recording themselves, or raw screen
capture with no explanation.

## Users

- **Agent vendors / platform teams** - need their agents' runs to be legible.
- **Engineering teams** - PR walkthroughs, QA reproductions, incident reviews.
- **Developers and educators** - Feynman-style explanations of hard concepts.

## Use-case ranking (research pass, 2026)

| Rank | Use case | Buyer | Fit today |
|---|---|---|---|
| 1 | PR / code-review walkthroughs | eng teams | strong |
| 2 | Agent-action evidence for audit | security, compliance | partial |
| 3 | Agent incident postmortems | AI ops / SRE | good |
| 4 | QA bug reproduction | QA, product | partial |
| 5 | Data-analysis explainers | analytics, DS | good |
| 6 | Onboarding / support how-tos | support, CS | good |
| 7 | Sales / product demos | marketing, sales | good |
| 8 | Internal training / Feynman explainers | L&D | partial |

Others considered and not yet wedges: agent-to-agent handoff docs,
procurement due diligence, accessibility audio description.

## Wedge

**Engineering-run explainers**, entered through QA/bug reproduction and PR
walkthroughs. Why this one:

- It is the only place where demand (runs repeat), willingness to pay (teams
  already pay for CI and agent runs) and our unfair advantage (terminal +
  browser capture, source-grounded script, verification gate) point the same
  way.
- The agent already has the diff, the test command and the preview URL, so the
  script is nearly free.
- Product demos are the better *marketing* for agenttape, not the product:
  there the verification gate is dead weight and the budget is episodic.

Cheap test: 10 teams, one free "explain this bug" run each; kill the wedge if
fewer than 3 run it again unprompted within 60 days.

## What we refuse to build

Timeline/editor UI, avatar talking heads, a general meeting recorder,
screenshot-to-video, a marketplace, storage-heavy SaaS before demand, every
integration at once. Each makes a demo look better and none deepens the trust
wedge.

## Moat

None today - recording a browser is commodity. Defensibility can only come from
becoming the default evidence format for agent runs:

1. the open format (marks, sync calibration, verify provenance, captions) and
   its verification gate;
2. the accumulated corpus of edge cases and tests;
3. harness integrations that make this the path of least resistance.

That argues for open source with a possible paid layer later: hosted
rendering, retention and attestation.

## Distribution

npm + GitHub are the artifact; the adoption surface is CI and the agent
harness, not a marketplace:

- `npm i github:rajat397/agenttape` (or the published package), `npx agenttape`
- the agent contract (`AGENTS.md`, `SKILL.md`) loaded by coding agents
- a GitHub Action that attaches a narrated MP4 to a PR (planned)
- dogfooding: every agenttape demo is made by agenttape

## Roadmap

Now (0.2): distributable CLI, agent skill, synchronized narrated demos,
captions, verification with provenance.

Next: PR-comment GitHub Action; terminal-via-gotty example; redaction of
secrets before muxing; a run manifest in the video metadata (marks, sync,
verify results) so a third party can re-check.

Later: hosted rendering/retention with attestation; compliance evidence
packaging (hash chain, retention) if an auditor ever accepts video as evidence.

## Success metrics and kill criteria

- 3 of 10 trial teams repeat a run unprompted (wedge lives).
- Repeat runs per team per month; median time-to-understand for a reviewer.
- Kill if a Playwright trace plus an LLM summary is "good enough" for the
  same reviewers.

## Open questions

- Is the buyer the agent vendor or the agent user? They want different artifacts.
- Is video the artifact of record, or a view over a trace? If a trace, why video?
- Pricing unit: per run, per rendered minute, per seat?
- What is the maintenance cost per customer when the target page changes?
