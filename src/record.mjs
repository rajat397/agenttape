#!/usr/bin/env node
// agenttape record <actions.json> --out <file.mp4>
//   [--headless] [--viewport WxH] [--no-narration] [--tts kokoro|flite|auto]
//   [--voice NAME] [--verify] [--captions]
// Actions: goto{url,waitMs} scrollTo{selector,pauseMs} click{selector,pauseMs}
//   clickUntilText{selector,target,targetSelector,everyMs,max}
//   clickIfVisible{selector,pauseMs} type{selector,text} wait{ms}
//   tmux{session,text,enter,pauseMs} assertText{selector,includes}
// Any action may carry narration: a line, an array of lines, or "auto"
// (spoken from the accessibility-snapshot diff of that action).
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { toSrt, toVtt } from './captions.mjs';
import { coverage, narrate } from './narrate.mjs';
import { explain, freshText } from './summarize.mjs';
import { calibrate, findFlashes, mapMark, parseSignalStats } from './sync.mjs';
import { mux, transcode } from './transcode.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms ?? 0));
const argv = process.argv.slice(2);
if (argv[0] !== 'record' || !argv[1]) {
  console.error('usage: agenttape record <actions.json> --out <file.mp4> [--headless] [--viewport WxH]');
  process.exit(2);
}
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const outIdx = argv.indexOf('--out');
const out = outIdx >= 0 ? argv[outIdx + 1] : 'agenttape-output.mp4';
const headless = argv.includes('--headless');
const noNarration = argv.includes('--no-narration');
const verify = argv.includes('--verify');
const captions = argv.includes('--captions');
const tts = flag('--tts') ?? 'auto';
const voice = flag('--voice');
const vpIdx = argv.indexOf('--viewport');
const [vw, vh] = (vpIdx >= 0 ? argv[vpIdx + 1] : '1280x800').split('x').map(Number);
const actions = JSON.parse(readFileSync(argv[1], 'utf8'));
if (!Array.isArray(actions)) throw new Error('actions file must be a JSON array');
const wantsAudio = !noNarration && actions.some((a) => a.narration);
if (wantsAudio && !out.endsWith('.mp4')) throw new Error('narration needs an .mp4 output; pass --out file.mp4 or --no-narration');

const videoDir = mkdtempSync(join(tmpdir(), 'agenttape-'));
const browser = await chromium.launch({
  headless,
  args: ['--window-size=' + (vw + 40) + ',' + (vh + 80), '--window-position=80,80', '--no-first-run'],
});
const context = await browser.newContext({
  viewport: { width: vw, height: vh },
  recordVideo: { dir: videoDir, size: { width: vw, height: vh } },
});
const page = await context.newPage();
// The recording starts when the context was created; this clock is the marks'
// origin and is calibrated against a visible flash later.
const t0 = Date.now();

const FLASH = `
  const flash = document.createElement('div');
  Object.assign(flash.style, {
    position: 'fixed', inset: '0', background: '#ff00ff', zIndex: '2147483647', pointerEvents: 'none',
  });
  document.body.appendChild(flash);`;
const FLASH_MS = 500;
const flashStart = async () => {
  await page.evaluate(FLASH);
  return Date.now();
};
const flashEnd = async () => {
  const wallMs = await flashStart();
  await sleep(FLASH_MS);
  return wallMs;
};

// A magenta flash at a known wall-clock instant is the only sync anchor
// Playwright exposes (it has no video start timestamp). The first frames can
// predate the flash, so give the recorder time to start before flashing.
await sleep(500);
const m1 = await flashStart();
await sleep(FLASH_MS);
await page.evaluate(() => document.querySelector('div[style*="2147483647"]')?.remove());

// Action marks on the recording timeline; narrated actions become the audio track.
const marks = [];
const lines = (a) => (a.narration === undefined || a.narration === 'auto' ? [] : [].concat(a.narration));
const spoken = new Set();
const markText = (text) => {
  // Repeating the same line again adds noise and steals time from new lines.
  if (!text || spoken.has(text)) return;
  spoken.add(text);
  marks.push({ wallMs: Date.now(), text });
};
const mark = (a, index = 0) => {
  const list = lines(a);
  // A single line marks once; an array spreads one line per repeated action.
  markText(list[index] ?? (index === 0 ? list.at(-1) : undefined));
};
const auto = (a) => a.narration === 'auto';
const viewport = { width: vw, height: vh };
const snapshot = () => page.ariaSnapshotJSON({ depth: 8, boxes: true }).catch(() => undefined);
// Rendered text as a viewer sees it. The accessibility tree can stay static
// while a region's content updates, so sub-marks read the DOM instead.
const screenText = () =>
  page.evaluate(() => document.body.innerText)
    .then((text) => text.split('\n').map((line) => line.trim()).filter(Boolean))
    .catch(() => []);
// Long waits are where a video goes silent: mark every few seconds with what
// the screen shows now, instead of one line per action.
const markedSleep = async (ms, a) => {
  if (!auto(a) || !ms || ms < 3000) return sleep(ms);
  let previous = await screenText();
  let lastProgress;
  for (let remaining = ms; remaining > 0; remaining -= 3000) {
    await sleep(Math.min(3000, remaining));
    // The action's own progress signal is the most reliable thing to narrate.
    if (a.targetSelector) {
      const progress = await page.locator(a.targetSelector).first().textContent().catch(() => undefined);
      if (progress && progress !== lastProgress) {
        lastProgress = progress;
        markText(`Step ${progress.trim()}`);
      }
    }
    const now = await screenText();
    // Newly rendered text explains the subject; a counter line is the most
    // telling, then a real sentence, then anything new. The a11y diff is the fallback.
    const fresh = now.filter((line) => !previous.includes(line) && line.length >= 3 && line.length < 200);
    const pick = fresh.find((line) => /^\d+\s*\/\s*\d+$/.test(line)) ??
      fresh.find((line) => line.split(/\s+/).length >= 4) ?? fresh[0];
    markText(pick ? `Now: ${pick}` : explain(await snapshot(), await snapshot(), { viewport }));
    previous = now;
  }
};

for (const a of actions) {
  const before = auto(a) ? await snapshot() : undefined;
  switch (a.op) {
    case 'goto':
      await page.goto(a.url, { waitUntil: 'domcontentloaded' });
      // Mark after the page settles: narration about a page must not play over a blank paint.
      await markedSleep(a.waitMs, a);
      mark(a);
      break;
    case 'scrollTo':
      await page.locator(a.selector).first().scrollIntoViewIfNeeded();
      mark(a);
      await markedSleep(a.pauseMs, a);
      break;
    case 'click':
      await page.locator(a.selector).first().click();
      mark(a);
      await markedSleep(a.pauseMs, a);
      break;
    case 'clickUntilText':
      for (let i = 0; i < (a.max ?? 10); i++) {
        const txt = (await page.locator(a.targetSelector).first().textContent()) || '';
        if (txt.includes(a.target)) break;
        await page.locator(a.selector).first().click();
        // Long waits get one narrated line per iteration instead of a silent gap.
        mark(a, i);
        await markedSleep(a.everyMs ?? 3000, a);
      }
      break;
    case 'clickIfVisible': {
      const loc = page.locator(a.selector).first();
      if (await loc.count() && await loc.isVisible()) await loc.click();
      mark(a);
      await markedSleep(a.pauseMs, a);
      break;
    }
    case 'type':
      await page.locator(a.selector).first().pressSequentially(a.text, { delay: 35 });
      mark(a);
      break;
    case 'wait':
      await markedSleep(a.ms, a);
      mark(a);
      break;
    case 'tmux': {
      const session = a.session ?? 'agentid-live';
      execSync(`tmux send-keys -t ${JSON.stringify(session)} -l ${JSON.stringify(a.text)}`);
      if (a.enter !== false) execSync(`tmux send-keys -t ${JSON.stringify(session)} Enter`);
      mark(a);
      await sleep(a.pauseMs ?? 600);
      break;
    }
    case 'assertText': {
      const txt = (await page.locator(a.selector).first().textContent()) || '';
      if (!txt.includes(a.includes)) throw new Error(`assertText failed: ${a.selector} lacks ${JSON.stringify(a.includes)}`);
      break;
    }
    default:
      throw new Error('unknown op: ' + a.op);
  }
  if (auto(a)) markText(explain(before, await snapshot(), { viewport }));
}

const m2 = await flashEnd();

const webm = await page.video().path().catch(() => null);
await context.close();
await browser.close();
if (!webm) throw new Error('no video produced (was the context closed?)');

// Detect both flashes in the recording and map wall-clock marks onto it.
function measureSync() {
  const statsFile = join(videoDir, 'stats.txt');
  execSync(
    `ffmpeg -y -loglevel error -i ${JSON.stringify(webm)} ` +
      `-vf "signalstats,metadata=print:key=lavfi.signalstats.UAVG:file=${statsFile}" -an -f null -`,
  );
  const flashes = findFlashes(parseSignalStats(readFileSync(statsFile, 'utf8')));
  // Pair only when both flashes were seen: a lone flash is ambiguous.
  if (flashes.length < 2) return undefined;
  return calibrate({ first: { wallMs: m1, ptsTime: flashes[0] }, second: { wallMs: m2, ptsTime: flashes.at(-1) } });
}

// Without a measured anchor, assume the video starts with the mark clock (t0).
const calibration = measureSync() ?? { m1: t0, t1: 0, rate: 1 };
if (calibration.m1 === t0) console.error('warning: sync flashes not both found; assuming the recording starts with the marks');
const videoMarks = marks.map((mark) => ({ atMs: mapMark(mark.wallMs, calibration), text: mark.text }));

const finalOut = out.endsWith('.mp4') ? transcode(webm, out) : webm;
const mediaMs = (file) => Math.round(Number(execSync(
  `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 ${JSON.stringify(file)}`,
).toString().trim()) * 1000);

let narration = null;
if (videoMarks.length && !noNarration) {
  narration = await narrate(videoMarks, { engine: tts, voice, totalMs: mediaMs(finalOut) });
  mux(finalOut, narration.path, finalOut);
  if (captions) {
    const base = out.replace(/\.mp4$/, '');
    writeFileSync(`${base}.srt`, toSrt(narration.plan));
    writeFileSync(`${base}.vtt`, toVtt(narration.plan));
  }
}

// Does each narration match the frame it plays over? OCR is optional: when
// tesseract.js is not installed the gate reports unchecked, never pass.
const verifyReport = [];
if (verify && narration) {
  try {
    const { createWorker } = await import('tesseract.js');
    const { scoreNarration } = await import('./verify.mjs');
    const worker = await createWorker('eng');
    const frameDir = mkdtempSync(join(tmpdir(), 'agenttape-frames-'));
    for (const [i, step] of narration.plan.entries()) {
      const frame = join(frameDir, `f-${i}.png`);
      execSync(`ffmpeg -y -loglevel error -i ${JSON.stringify(finalOut)} -ss ${step.atMs / 1000} -frames:v 1 ${JSON.stringify(frame)}`);
      const { data } = await worker.recognize(frame);
      verifyReport.push({ atMs: step.atMs, text: step.text, ...scoreNarration(step.text, data.text) });
    }
    await worker.terminate();
  } catch (error) {
    verifyReport.push({ unchecked: true, reason: error.message });
  }
}

console.log(JSON.stringify({
  video: finalOut,
  source: webm,
  actions: actions.length,
  sync: calibration,
  ...(narration ? {
    narration: narration.plan.length,
    engine: narration.engine,
    coverage: coverage(narration.plan, mediaMs(finalOut)),
    dropped: narration.plan.filter((step) => step.skipped).map((step) => step.text),
    plan: narration.plan,
    ...(captions ? { captions: [out.replace(/\.mp4$/, '.srt'), out.replace(/\.mp4$/, '.vtt')] } : {}),
  } : {}),
  ...(verifyReport.length ? { verify: verifyReport } : {}),
}, null, 2));

// OCR is noisy on whole frames, so only an invented number fails the run;
// a soft-word mismatch is printed as a warning for a human to judge.
if (verifyReport.some((entry) => entry.missing?.length)) process.exitCode = 1;
if (verifyReport.some((entry) => entry.unchecked === true)) console.error('verify: unchecked (install tesseract.js to check narration against frames)');
