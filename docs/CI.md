# Using agenttape in CI

The repository ships a composite GitHub Action (`action.yml`): it records an
agent workflow in the runner, uploads the MP4 and captions as an artifact, and
posts a summary comment on the pull request.

## Workflow example

```yaml
name: agenttape
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  record:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: rajat397/agenttape@main
        with:
          actions-file: examples/flow-page.json
          output: agenttape-demo.mp4
          speed: "0.9"
          browser-deps: "true"
```

Inputs: `actions-file` (required), `output`, `speed`, `voice`, `tts`,
`captions`, `headless` (default true), `comment`, `artifact-name`,
`browser-deps`, `preview-url`, `github-token`.
Outputs: `video`, `summary` (the run summary JSON).

## Recording a preview or a local build

The actions file may use `{{PREVIEW_URL}}` wherever a URL belongs; pass
`preview-url` and the action substitutes it into a temporary copy:

```yaml
      - run: python3 -m http.server 4173 --directory dist &
      - uses: rajat397/agenttape@main
        with:
          actions-file: examples/flow-page.json
          preview-url: http://127.0.0.1:4173/
```

Without a `preview-url` the placeholder is an error, not a literal URL.

## What runs

1. Node 22, agenttape installed from the action checkout, ffmpeg ensured
   (installed on Linux runners when missing).
2. Chromium installed (`browser-deps: true` also installs its system
   dependencies with sudo).
3. `agenttape record <actions-file> --out <output> --speed <speed> --captions`.
4. The MP4, SRT/VTT and `summary.json` are uploaded as one artifact.
5. On `pull_request`, a comment summarises sync rate, line count, engine,
   coverage, dropped lines and verification results, and links the run.

## Honesty notes

- The action was validated locally (YAML schema, every shell block with
  `bash -n`, and the comment generator against a real summary) and then run
  for real in GitHub Actions on a pull request: success in 4m31s with the
  summary comment and a 6.9 MB video artifact (run 50283545767).
- Recording is real-time: a two-minute demo costs about two minutes plus TTS.
  Use `tts: flite` for the fastest CI feedback.
- The target page must be reachable from the runner; prefer a preview URL or a
  local static server started in an earlier step.
- Captions and the summary are the checkable parts; the video artifact needs
  authentication to download from the run page.
