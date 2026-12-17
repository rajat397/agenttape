// agenttape sync: map wall-clock action marks onto the recorded video timeline.
// Playwright exposes no video start timestamp, so a visible magenta flash at a
// known wall-clock instant is detected in the recording and becomes the anchor.

// Parses the metadata=print output of the signalstats filter into frame times.
export function parseSignalStats(text) {
  const frames = [];
  let current;
  for (const line of text.split('\n')) {
    const frame = line.match(/^frame:\d+\s+pts:\d+\s+pts_time:([0-9.]+)/);
    if (frame) {
      current = { ptsTime: Number(frame[1]), uavg: 0 };
      frames.push(current);
      continue;
    }
    const uavg = line.match(/lavfi\.signalstats\.UAVG=([0-9.]+)/);
    if (uavg && current) current.uavg = Number(uavg[1]);
  }
  return frames;
}

// Start time of every flash, clustered: one flash spans many frames, and two
// flashes are told apart by a quiet gap. Ordinary page content stays near the
// neutral chroma range and does not cross the threshold.
export function findFlashes(frames, threshold = 150) {
  const starts = [];
  let last;
  for (const frame of frames) {
    if (frame.uavg <= threshold) continue;
    if (last === undefined || frame.ptsTime - last > 0.5) starts.push(frame.ptsTime);
    last = frame.ptsTime;
  }
  return starts;
}

// Calibration from the start (and optionally end) flash: rate is video seconds
// per wall second, which also absorbs encoder drift over a long recording.
export function calibrate({ first, second }) {
  if (first === undefined) return undefined;
  if (second === undefined || second.ptsTime <= first.ptsTime) return { m1: first.wallMs, t1: first.ptsTime, rate: 1 };
  return {
    m1: first.wallMs,
    t1: first.ptsTime,
    rate: (second.ptsTime - first.ptsTime) / ((second.wallMs - first.wallMs) / 1000),
  };
}

// Wall-clock mark (ms) -> video milliseconds.
export function mapMark(markMs, calibration) {
  return Math.round((calibration.t1 + ((markMs - calibration.m1) / 1000) * calibration.rate) * 1000);
}
