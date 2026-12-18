# Runbook - whole-window terminal/page capture

Cold-start procedure for reproducing a verified recording. Follow in order;
do not re-derive the dead ends at the end.

## Principle

Record the renderer's own frames (Chromium via Playwright `recordVideo`),
not OS screen pixels. On Wayland sessions the compositor shows XWayland
window pixels to the eye while `x11grab` reads the X root pixmap and gets
blank/identical frames - capture at the source instead.

## Acceptance criteria (all must hold)

1. A headed browser window showing the page/terminal is visible on the
   desktop during the run (operator can see it).
2. Commands/clicks appear in real time, with ~2 s quiet at start and end.
3. Output is an MP4 of the browser viewport; sampled frames are all unique.
4. OCR of the MP4 reads the expected on-screen text.
5. A human views the MP4 and confirms it matches the live window.

## Prerequisites (verify, don't assume)

    node --version                        # v22+ observed
    ls ~/.cache/ms-playwright/            # a chromium-* build must exist
    ffmpeg -version | head -1
    tmux -V                               # only for terminal-driving actions

Install deps (maintainer step, not part of a recording run):

    npm install
    npx playwright-core install chromium

## Record

    agenttape record examples/flow-page.json --out flow-demo.mp4

What happens: headed Chromium launches (visible), opens the page, waits 2 s
(quiet head), executes the JSON actions (clicks pause ~4-5 s per step so a
viewer can read), waits 2 s (quiet tail), closes the context (this flushes
the webm - skipping it loses the file), then transcodes webm -> mp4 with
ffmpeg (`-movflags +faststart -pix_fmt yuv420p`). Actions with a
`narration` line get spoken audio mixed at their marks and muxed as AAC
(`--voice`, `--no-narration` to opt out). Missing ffmpeg fails loudly.

A ready-made terminal example is `examples/terminal-gotty.json` (start the
tmux session `agenttape-demo` and gotty first, as below).

For terminal workflows, serve a tmux session via gotty
(`gotty -a 127.0.0.1 -p 18099 -w tmux attach -t agentid-live`), point the
recorder at `http://127.0.0.1:18099/`, and drive typing with `tmux` actions
(character-by-character in the action runner keeps typing visible).

## Verification gates (every run)

    ffprobe -v error -show_entries format=duration,size \
      -show_entries stream=width,height,nb_frames,codec_name \
      -of default=noprint_wrappers=1 flow-demo.mp4

    ffmpeg -y -loglevel error -i flow-demo.mp4 -vf fps=2 /tmp/frames/f_%03d.png
    ls /tmp/frames | wc -l
    md5sum /tmp/frames/*.png | awk '{print $1}' | sort -u | wc -l   # must equal frame count

    # OCR the MP4 (e.g. with tesseract.js via a small node script) and grep
    # for expected strings; mid-typing variants are positive evidence of
    # real-time typing. Then a human watches the MP4 (criterion 5).

    # Narrated runs: audio stream present, aligned, not silent.
    ffprobe -v error -show_entries stream=codec_type,codec_name,duration \
      -of default=noprint_wrappers=1 flow-demo.mp4
    ffmpeg -hide_banner -i flow-demo.mp4 -af astats -f null - 2>&1 | grep "RMS level"

## Troubleshooting

- Blank/identical frames but operator sees content -> you are capturing OS
  pixels on a composited session; switch to renderer capture (this tool).
- No webm produced -> context was not closed before reading the video path.
- Typed text never appears -> driver and viewer on different tmux sessions;
  use exactly one named session shared by both.
- Window not visible -> headed mode dropped or DISPLAY wrong; the visible
  headed window is the one to watch during recording.
- ffmpeg missing -> install it; transcode fails loudly by design.

## Dead ends already paid for - do not repeat

gnome-terminal on Wayland (invisible to X11 tools) · snap-Docker /tmp bind
mounts (silently empty) · `pkill -f` matching your own shell · waiting on
pane text that matches the typed command instead of the artifact file ·
brightness statistics (YAVG/YMAX) as content proof · `agg` GNU build
(GLIBC 2.38; use its musl build or ffmpeg transcode) .

## Honesty bounds

Viewport only (not OS window chrome); synthetic script-driven typing stated
as such; no audio or in-capture captions (overlays are post-production).
