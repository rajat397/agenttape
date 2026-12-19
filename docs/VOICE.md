# Voice and narration contract

Lessons from the agentid story video, baked in so the next video is right in
one pass. Read this before changing narration, pacing, or voice defaults.

## Defaults
- `--pace narration-v1` is the default; `--pace off` opts out.
- flite voice default: `rms` (available voices: `awb`, `kal`, `kal16`, `rms`, `slt`).
- If `kokoro-js` is installed, `--tts kokoro` uses `af_heart` at speed 0.92.

## Script rules (apply before recording)
1. **Feynman discipline:** plain words, one idea per sentence, an everyday
   analogy for each abstract idea, no jargon without an image, admit unknowns.
2. **Humanizer pass:** no significance inflation, no -ing pseudo-analysis, no
   forced triads, no em dashes, no "not just X, it's Y", no vague attributions.
   Use contractions and vary sentence length.
3. **Do not read the screen.** On-screen text is a headline plus a 2-4 word
   kicker. Narration says what it *means* and *why*, in different words.
4. **One stress per clause.** Emphasis is a separate channel; stressing
   everything stresses nothing.
5. **Pause before the payload**, not after it. The pause table is data
   (`src/pace.mjs`), not inline magic numbers.

## Quality gate
After recording, agenttape measures the narration and reports
`voiceQuality: { wpm, silenceShare, warnings }` in the manifest.
Bands (from the communication research): rate 130-180 wpm, silence share
0.08-0.18. Warnings print to stderr; `--strict-voice` makes them fatal.

## Reproducibility
The manifest records `engine`, `voice`, the full `pace` profile spec, and the
`voiceQuality` report. A manifest without these cannot be reproduced - never
record a narrated video without them (the older agentid flow video had audio
but no manifest, so its voice is now unknowable from the file).

## Honest limits
- Artifact control (8 ms edge fades, near-unity tempo skipped, segments
  resampled before concat) reduces clicks and smearing; it cannot make flite
  sound like a neural voice.
- Nobody can verify "sounds better" from a machine. Report measured rate,
  silence share, loudness, and sampled frames - never a subjective claim.
- OCR re-checking needs `tesseract.js`; without it, marks are `unchecked`.

## Workflow for the next video
1. Write the story + narration with the script rules above.
2. Shorten on-screen copy until it is not a transcript.
3. Record: `node src/record.mjs record actions.json --out story.mp4 --headless --voice rms --captions`
   (pacing is on by default).
4. Read the `voiceQuality` summary. Tune `src/pace.mjs` data - never inline pauses.
5. Verify: ffprobe streams, loudness, sampled frames, and the manifest.
