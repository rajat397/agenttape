# ADR-0001: Capture renderer frames, not OS pixels

Status: accepted, shipped. Date: 2026-12-17.

## Context
The product records what an agent did in a browser. On a composited desktop
(Wayland), capturing OS pixels with X11 tools reads the X root pixmap: blank or
frozen frames, while the operator sees content.

## Decision
Record with Playwright's `recordVideo` on the browser context - the frames the
renderer itself painted.

## Consequences
- Honest picture of the page, viewport only (no OS chrome, tabs, address bar).
- No other apps or the terminal itself; terminal content is shown through a
  page (tmux via gotty) when needed.
- Headed window is visible to the operator during the run.

## Alternatives
Phone/OS screen capture (blind on Wayland), CDP screencast (no start timestamp
exposed to Node, more plumbing).

## Confidence
High - the runbook's dead-ends section documents the blind captures.

## Reevaluate if
A cross-platform OS capture becomes reliable and we need other apps in frame.
