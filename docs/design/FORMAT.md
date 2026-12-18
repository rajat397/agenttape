# RFC-0001 - agenttape run manifest (evidence format)

Status: draft. Shipped: the sidecar manifest written by every run, the same
manifest embedded in the MP4 metadata (the embedded copy omits the file hash,
which embedding changes; `check` reports it `unchecked`), `page-dom` marks
carrying their DOM snippet, and the `agenttape check` CLI for video hash,
duration and OCR-line re-checks. Target: versioning rules.

## Why

An MP4 alone is not checkable. If the run's claims (what was said, when, and
how it was verified) travel with the video in a machine-readable manifest, a
third party - a reviewer, a CI job, an auditor - can re-check the video
without trusting whoever recorded it. This is the piece that could become the
default evidence format for agent runs; the recorder itself is commodity.

## Format

A JSON object stored beside the MP4 (`<name>.agenttape.json`) and optionally
embedded as an MP4 metadata tag.

```json
{
  "format": "agenttape/1",
  "tool": { "name": "agenttape", "version": "0.2.0" },
  "video": { "path": "flow-demo.mp4", "sha256": "<hex>", "durationMs": 161920,
             "width": 1920, "height": 1080, "audio": "aac" },
  "source": { "webm": "page@<hash>.webm" },
  "sync": { "m1": 1797585219193, "t1": 0.2, "rate": 1.0001994912971923,
            "method": "flash-uavg" },
  "marks": [
    { "atMs": 2541, "durationMs": 12900,
      "text": "Here's the problem...",
      "verifiedBy": "ocr", "verify": { "pass": false, "missing": [], "soft": { "matched": 7, "total": 10 } } },
    { "atMs": 39742, "durationMs": 13625, "text": "The issuer turns...", "box": { "x": 1128, "y": 312, "width": 60, "height": 19 },
      "verifiedBy": "page-dom" }
  ],
  "captions": { "srt": "flow-demo.srt", "vtt": "flow-demo.vtt" },
  "dropped": [],
  "redactions": [{ "source": "auto", "text": "sk-[REDACTED]" }],
  "coverage": 0.89
}
```

## Semantics

- `sync.method`: `flash-uavg` means the offset and rate were measured from two
  detected flashes. Any other value means the mark clock was assumed; consumers
  must treat timing as approximate.
- `marks[].atMs` is on the **video** timeline after calibration.
- `marks[].verifiedBy` is `ocr`, `page-dom`, or absent. Absent means not
  checked; consumers must not read it as pass.
- `marks[].verify.pass` is only meaningful for `ocr` lines; `page-dom` lines
  were verified at capture time and cannot be re-derived offline.
- `dropped` lists lines that were planned but removed because they could not
  fit; their absence from the audio is intentional and declared.
- `video.sha256` binds the manifest to the exact file.

## Re-checking (target CLI)

    agenttape check flow-demo.agenttape.json

Steps: hash the file and compare; confirm duration and streams with ffprobe;
for each `ocr` mark, extract the frame at `atMs` and rerun the score; report
`pass`, `fail` or `unchecked` per mark. Never upgrade `unchecked`.

## Open questions

- Embed in MP4 metadata or keep a sidecar? (Sidecar is simple; metadata survives sharing.)
- Should marks carry the DOM snippet that produced a `page-dom` line, so it
  can be spot-checked?
- Versioning: additive fields only within `agenttape/1`?
