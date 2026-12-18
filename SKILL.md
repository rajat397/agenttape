---
name: agenttape
description: Record an agent's browser workflow (and terminal) as one narrated MP4 with a spoken explanation synced to the picture, captions, and a verification gate. Use when an agent must show what it did and how, produce a product demo, or teach a concept it just worked through.
---

# agenttape

You are an agent that did something in a browser or terminal. agenttape turns
that run into one MP4 that explains itself - and checks its own claims.

## When to use it

- Show a human what you did: a workflow, a bug reproduction, a review walkthrough.
- Produce a product demo or a Feynman-style explainer of a concept.
- Attach evidence to a PR, an incident, or an audit trail.

## Run

    npm install && npx playwright-core install chromium
    node src/record.mjs record actions.json --out demo.mp4 --captions

Options: `--headless`, `--viewport WxH` (default 1920x1080), `--no-narration`,
`--tts kokoro|flite|auto`, `--voice NAME`, `--speed 0.7-1.1`, `--captions`,
`--verify`.

The command prints one JSON summary (`sync`, `plan`, `coverage`, `dropped`,
`captions`, `verify`). Quote it; never claim a video exists before reading it.

## Actions

    goto{url,waitMs}  scrollTo{selector,pauseMs}  click{selector,pauseMs}
    clickRepeat{selector,times,narration[]}  clickUntilText{...}
    clickIfVisible{selector,pauseMs}  type{selector,text}  wait{ms}
    tmux{session,text,enter,pauseMs}  assertText{selector,includes}  eval{js}

Any action may carry `narration`: a line, an array (one per repeated click),
or `"auto"` (accessibility-diff sentence - weakest; prefer authored lines).

## Rules

1. Script from the source of truth (the product's data or docs), in Feynman
   style: intuition, mechanism, why it matters. Never derive lines from
   screenshots.
2. Name the flow, not the widgets.
3. Let the recorder pace: each step holds until its line is heard.
4. Stop autoplay before stepping (DOM-level `eval` click), then `clickRepeat`.
5. Verify before reporting: ffprobe both streams, frame uniqueness, audio not
   silent, OCR spot check, and a human view. `unchecked` is not `pass`.
6. Report honestly: dropped lines and soft mismatches are stated.

Details: `AGENTS.md` (operating contract), `docs/LEARNINGS.md` (what works and
what was rejected), `docs/PRODUCT.md` (where this is going).
