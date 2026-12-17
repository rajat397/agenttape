import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSignalStats, findFlashes, calibrate, mapMark } from '../src/sync.mjs';

const stats = `
frame:0    pts:0       pts_time:0
lavfi.signalstats.UAVG=120.1
frame:5    pts:5000    pts_time:0.2
lavfi.signalstats.UAVG=121.0
frame:8    pts:8000    pts_time:0.32
lavfi.signalstats.UAVG=212.4
frame:20   pts:20000   pts_time:0.8
lavfi.signalstats.UAVG=119.7
`;

test('parseSignalStats pairs each frame time with its UAVG', () => {
  assert.deepEqual(parseSignalStats(stats), [
    { ptsTime: 0, uavg: 120.1 },
    { ptsTime: 0.2, uavg: 121.0 },
    { ptsTime: 0.32, uavg: 212.4 },
    { ptsTime: 0.8, uavg: 119.7 },
  ]);
});

test('findFlashes returns one start per flash, not one per frame', () => {
  const frames = [
    { ptsTime: 0.2, uavg: 120 },
    { ptsTime: 0.32, uavg: 212 },
    { ptsTime: 0.36, uavg: 210 },
    { ptsTime: 0.4, uavg: 209 },
    { ptsTime: 20.0, uavg: 121 },
    { ptsTime: 20.4, uavg: 211 },
    { ptsTime: 20.44, uavg: 210 },
  ];
  assert.deepEqual(findFlashes(frames), [0.32, 20.4]);
});

test('findFlashes returns nothing when no flash was recorded', () => {
  assert.deepEqual(findFlashes([{ ptsTime: 0, uavg: 120 }]), []);
});

test('calibrate measures the video rate from two flashes', () => {
  const calibration = calibrate({ first: { wallMs: 10000, ptsTime: 1 }, second: { wallMs: 30000, ptsTime: 21 } });
  assert.deepEqual(calibration, { m1: 10000, t1: 1, rate: 1 });
});

test('calibrate falls back to no correction with a single flash', () => {
  assert.deepEqual(calibrate({ first: { wallMs: 10000, ptsTime: 1 } }), { m1: 10000, t1: 1, rate: 1 });
});

test('mapMark maps a wall-clock mark onto the video timeline', () => {
  const calibration = { m1: 10000, t1: 2, rate: 1 };
  assert.equal(mapMark(12000, calibration), 4000);
});

test('mapMark corrects drift with the measured rate', () => {
  // Video ran 1% slow: one wall second is 0.99 video seconds.
  const calibration = { m1: 10000, t1: 2, rate: 0.99 };
  assert.equal(mapMark(20000, calibration), Math.round((2 + 10 * 0.99) * 1000));
});
