# agenttape

Record what your agent did, and let the recording explain itself. One MP4 of the
browser or terminal workflow, narrated from the product's own source data, with
a manifest anyone can re-check offline.

![The agentid flow walkthrough, recorded and narrated by agenttape](docs/assets/flow-preview.gif)

## Pick your path

| You are | First command |
|---|---|
| A developer watching your own run | `npm install -g github:rajat397/agenttape` then `agenttape record examples/flow-page.json --out demo.mp4 --captions` |
| An agent driving the recorder | read `AGENTS.md` or `SKILL.md`, then `agenttape doctor` |
| A CI pipeline | `uses: rajat397/agenttape@v0.12.0` in a workflow (see `docs/CI.md`) |
| Working from a clone | `npm install && npx playwright-core install chromium && npm run demo` |

Needs Node 18+, `ffmpeg` and `ffprobe` on PATH, and a Playwright Chromium. The npm
package name `agenttape` belongs to another project, so install from GitHub.

## What a run leaves on disk

    demo.mp4              the narrated recording (H.264 video + AAC audio)
    demo.srt, demo.vtt    captions from the same script as the audio (--captions)
    demo.agenttape.json   the manifest: sync calibration, the plan, how each line was checked

The manifest is also embedded in the MP4 metadata, so it survives sharing.

## Why the narration is worth listening to

The script comes from the product's own data - the page's journey JSON, its
docs, its types - never from screenshots. A magenta flash at a known instant
anchors the wall clock to the video's real timeline, and the measured drift rate
corrects the rest (observed 0.996 to 1.002). Each step holds on screen until its
line has been spoken, so nothing is explained after it has left the picture.

## Check a run

    agenttape check demo.agenttape.json   # or: agenttape check demo.mp4

It re-hashes the video, compares its duration and re-OCRs the OCR-verified
lines. Exit 0 means verified, 1 failed, 3 unverified. Lines checked at capture
time are marked as such, and anything it cannot check is reported `unchecked`,
never as pass.

## Honest edges

Secret handling is best-effort: narration text is masked, visible text is
scanned and blurred, explicit regions can be redacted - review the video before
sharing it (`PRIVACY.md`). It records the browser viewport, not the OS window;
typing is script-driven; the voice is synthesized speech. There are no paying
customers yet.

## Terminal workflows

    gotty -a 127.0.0.1 -p 18099 -w tmux attach -t agenttape-demo
    agenttape record examples/terminal-gotty.json --out terminal-demo.mp4

The recorder drives the tmux session and captures the rendered terminal page.

## Docs

`AGENTS.md` is the agent contract and `SKILL.md` the agent skill. `docs/design/`
holds the PRFAQ, the high-level design, the run-manifest RFC and the ADRs.
`docs/LEARNINGS.md` records what works and which approaches were rejected, with
evidence. `docs/PRODUCT.md` is the market synthesis, `docs/CI.md` the action, and
`llms.txt` points agents at all of it.

Apache-2.0.
