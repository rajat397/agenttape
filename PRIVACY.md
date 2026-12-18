# Privacy

agenttape runs on your machine or your CI runner. The developer does not
operate a service and does not receive your recorded content.

## What the tool touches

- **The page you point it at** - it drives your browser and records the
  browser viewport you ask it to record.
- **Your actions file** and the local files you pass on the command line.
- **Local tools**: ffmpeg/ffprobe.
- **Network**: only (a) the URL you tell it to open, and (b) a one-time
  download of the Kokoro speech model from Hugging Face when a voice is
  synthesized locally. Nothing is uploaded to the developer.

## What it produces

The MP4, captions (SRT/VTT), the manifest and the JSON summary are written
where you direct them. In the GitHub Action they are uploaded as an artifact to
your own repository and the summary is posted as a comment with your own
token. They stay in your GitHub account, under your retention settings.

## Personal data in recordings

Recorded pages can show personal data or secrets. agenttape masks common
secret shapes in narration, scans visible text after each action, and blurs
explicit `redact` regions - but detection is best-effort, not a guarantee.
You are responsible for reviewing a recording before you share it.

## Retention and contact

The developer retains nothing, because nothing reaches the developer. Questions
go to https://github.com/rajat397/agenttape/issues.
