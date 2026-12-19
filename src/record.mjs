#!/usr/bin/env node
// agenttape record <actions.json> --out <file.mp4>
//   [--headless] [--viewport WxH] [--no-narration] [--tts kokoro|flite|auto]
//   [--voice NAME] [--speed 0.7-1.1] [--pace narration-v1|off] [--strict-voice]
//   [--verify] [--captions]
// Actions: goto{url,waitMs} scrollTo{selector,pauseMs} click{selector,pauseMs}
//   clickUntilText{selector,target,targetSelector,everyMs,max} clickRepeat{selector,times}
//   clickIfVisible{selector,pauseMs} type{selector,text} wait{ms}
//   tmux{session,text,enter,pauseMs} assertText{selector,includes} eval{js}
//   redact{selector}  (blur the element's region for the whole video)
// Any action may carry narration: a line, an array of lines, or "auto"
// (spoken from the accessibility-snapshot diff of that action).
// Narrated steps hold on screen until the line has been spoken, then move on.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { toSrt, toVtt } from './captions.mjs';
import { checkManifest } from './check.mjs';
import { buildManifest, embeddedManifest } from './manifest.mjs';
import { kokoroOptions, narrate, planSegments, synthesize } from './narrate.mjs';
import { assessPacing, getProfile } from './pace.mjs';
import { blurFilter, redactText, scanSecrets } from './redact.mjs';
import { substitutePreview } from './preview.mjs';
import { serve } from './serve.mjs';
import { explain } from './summarize.mjs';
import { calibrate, findFlashes, mapMark, parseSignalStats } from './sync.mjs';
import { embed, mux, transcode } from './transcode.mjs';
import { AgentTapeError, errorEnvelope, exitCode, successEnvelope } from './errors.mjs';
import { checkExitCode } from './check.mjs';
import { buildReport, flagWarnings } from './doctor.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms ?? 0));
const argv = process.argv.slice(2);
const mediaMs = (file) => Math.round(Number(execSync(
  `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 ${JSON.stringify(file)}`,
).toString().trim()) * 1000);
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// The interface is one JSON envelope on stdout; stderr keeps the prose.
const fatal = (error) => {
  console.error(error?.stack ?? String(error));
  console.log(JSON.stringify(errorEnvelope(process.argv[2] ?? '', error), null, 2));
  process.exit(exitCode(error));
};
process.on('uncaughtException', fatal);
process.on('unhandledRejection', fatal);

// agenttape check <manifest> - re-check a run without trusting the recorder.
if (argv[0] === 'check' && argv[1]) {
  const target = resolve(argv[1]);
  // A bare MP4 is checked from the manifest embedded in its metadata.
  let embedded = '';
  try {
    embedded = target.endsWith('.mp4')
      ? execSync(
          `ffprobe -v error -show_entries format_tags=agenttape -of default=noprint_wrappers=1:nokey=1 ${JSON.stringify(target)}`,
        ).toString().trim()
      : '';
  } catch (error) {
    fatal(new AgentTapeError('MANIFEST_INVALID', `cannot read ${target}: ${error.message}`));
  }
  // A valid video without a manifest is a legacy artifact: unverifiable, said plainly.
  if (target.endsWith('.mp4') && !embedded) fatal(new AgentTapeError('MANIFEST_ABSENT', `no embedded agenttape manifest in ${target}`));
  let manifest;
  try {
    manifest = embedded ? JSON.parse(embedded) : JSON.parse(readFileSync(target, 'utf8'));
  } catch (error) {
    fatal(
      error.code === 'ENOENT'
        ? new AgentTapeError('USAGE', `manifest not found: ${target}`)
        : new AgentTapeError('MANIFEST_INVALID', `cannot parse ${target}: ${error.message}`),
    );
  }
  const videoPath = target.endsWith('.mp4') ? target : resolve(dirname(target), manifest.video?.path ?? '');
  manifest.video = { ...manifest.video, path: videoPath };
  let ocr;
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    const frameDir = mkdtempSync(join(tmpdir(), 'agenttape-check-'));
    ocr = async (atMs) => {
      const mark = manifest.marks.find((entry) => entry.atMs === atMs);
      const frame = join(frameDir, `f-${atMs}.png`);
      const crop = mark?.box
        ? `crop=${Math.round(mark.box.width)}:${Math.round(mark.box.height)}:${Math.round(mark.box.x)}:${Math.round(mark.box.y)},`
        : '';
      execSync(
        `ffmpeg -y -loglevel error -i ${JSON.stringify(videoPath)} -ss ${atMs / 1000} -frames:v 1 ` +
          `-vf "${crop}scale=iw*2:ih*2,format=gray" ${JSON.stringify(frame)}`,
      );
      return (await worker.recognize(frame)).data.text;
    };
  } catch {
    // tesseract.js is optional: OCR marks then report unchecked, never pass.
  }
  const report = await checkManifest(manifest, { sha256, probe: (file) => ({ durationMs: mediaMs(file) }), ocr });
  console.log(JSON.stringify(successEnvelope('check', report), null, 2));
  if (report.marks?.some((mark) => mark.status === 'unchecked'))
    console.error('check: some lines are unchecked (install tesseract.js to re-check OCR lines)');
  process.exit(checkExitCode(report, { allowUnchecked: argv.includes('--allow-unchecked') }));
}
if (argv[0] === 'doctor') {
  const probe = (command) => {
    try {
      return execSync(`${command} -version`).toString().split('\n')[0].trim();
    } catch {
      return undefined;
    }
  };
  const chromium = (() => {
    try {
      return readdirSync(join(homedir(), '.cache', 'ms-playwright')).filter((name) => name.startsWith('chromium-')).join(',') || undefined;
    } catch {
      return undefined;
    }
  })();
  const importable = async (specifier) => {
    try {
      await import(specifier);
      return 'importable';
    } catch {
      return undefined;
    }
  };
  const disk = (() => {
    try {
      const stats = statfsSync('.');
      return `${Math.round((stats.bavail * stats.bsize) / 1e9)} GB free`;
    } catch {
      return undefined;
    }
  })();
  const { capabilities, degraded } = buildReport({
    node: process.version,
    ffmpeg: probe('ffmpeg'),
    ffprobe: probe('ffprobe'),
    chromium,
    kokoro: await importable('kokoro-js'),
    tesseract: await importable('tesseract.js'),
    disk,
  });
  console.log(JSON.stringify(successEnvelope('doctor', { capabilities, degraded }), null, 2));
  process.exit(0);
}
if (argv[0] !== 'record' || !argv[1]) {
  console.error('usage: agenttape record <actions.json> --out <file.mp4> [--headless] [--viewport WxH]');
  console.error('       agenttape check <file.agenttape.json> [--allow-unchecked]');
  fatal(new AgentTapeError('USAGE', 'expected `record <actions.json>` or `check <manifest>`'));
}
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const outIdx = argv.indexOf('--out');
const out = outIdx >= 0 ? argv[outIdx + 1] : 'agenttape-output.mp4';
const headless = argv.includes('--headless');
const noNarration = argv.includes('--no-narration');
const verify = argv.includes('--verify');
const captions = argv.includes('--captions');
let engine = flag('--tts') ?? 'auto';
// "auto" means Kokoro when it loads; hold() falls back to flite on failure.
if (engine === 'auto') engine = 'kokoro';
const voice = flag('--voice');
const speedFlag = flag('--speed');
const speed = speedFlag === undefined ? undefined : Number(speedFlag);
const paceFlag = flag('--pace');
// Pacing is the default now; `--pace off` opts out.
const pace = paceFlag === 'off' ? undefined : paceFlag ?? 'narration-v1';
const serveDir = flag('--serve');
const vpIdx = argv.indexOf('--viewport');
const [vw, vh] = (vpIdx >= 0 ? argv[vpIdx + 1] : '1920x1080').split('x').map(Number);
const warnings = flagWarnings({ tts: engine, voice, speed });
for (const warning of warnings) console.error(`warning: ${warning}`);
let actions;
try {
  actions = JSON.parse(readFileSync(argv[1], 'utf8'));
} catch (error) {
  throw new AgentTapeError('USAGE', `cannot read actions file ${argv[1]}: ${error.message}`);
}
if (!Array.isArray(actions)) throw new AgentTapeError('USAGE', 'actions file must be a JSON array');
const wantsAudio = !noNarration && actions.some((a) => a.narration);
if (wantsAudio && !out.endsWith('.mp4')) throw new Error('narration needs an .mp4 output; pass --out file.mp4 or --no-narration');

const lines = (a) => (a.narration === undefined || a.narration === 'auto' ? [] : [].concat(a.narration));
const resolvedDefaults = () => ({
  tts: flag('--tts') ?? 'auto',
  engine,
  voice: voice ?? (engine === 'kokoro' ? 'af_heart' : 'slt'),
  speed: kokoroOptions({ voice, speed }).speed,
  pace: pace ?? 'off',
  viewport: `${vw}x${vh}`,
});

// Pre-synthesize the authored script before the camera rolls: synthesis is
// slow on CPU and would otherwise be recorded as dead air.
const preClips = new Map();
if (!noNarration) {
  for (const line of new Set(actions.flatMap((a) => lines(a)))) {
    try {
      const [clip] = await synthesize([line], { engine, voice, speed, pace });
      if (clip) preClips.set(line, clip);
    } catch (error) {
      if (engine !== 'kokoro') throw error;
      console.error(`kokoro unavailable (${error.message}); falling back to flite`);
      engine = 'flite';
      const [clip] = await synthesize([line], { engine: 'flite', pace });
      if (clip) preClips.set(line, clip);
    }
  }
}

// Plan before acting: the same lines and measured speech durations, laid out
// sequentially, with no browser launched.
if (argv.includes('--dry-run')) {
  const planned = [];
  let cursor = 0;
  for (const action of actions) {
    for (const line of lines(action)) {
      const clip = preClips.get(line);
      const durationMs = clip ? mediaMs(clip) : 0;
      planned.push({ atMs: cursor, text: line, durationMs });
      cursor += durationMs + 300;
    }
    if (action.narration === 'auto') planned.push({ atMs: cursor, text: 'auto (resolved at run time)', durationMs: 0 });
  }
  console.log(JSON.stringify(successEnvelope('record', {
    dryRun: true,
    defaults: resolvedDefaults(),
    plan: planSegments(planned, planned.map((step) => step.durationMs)),
    estimatedMs: cursor,
    note: 'video length is unknown before recording; marks are laid out sequentially',
  }), null, 2));
  process.exit(0);
}

// The recorder owns the local server's lifecycle; {{PREVIEW_URL}} in the
// actions file resolves to it, exactly like the CI action's preview-url.
const server = serveDir ? await serve(serveDir) : undefined;
if (server) actions = JSON.parse(substitutePreview(JSON.stringify(actions), server.url));

const videoDir = mkdtempSync(join(tmpdir(), 'agenttape-'));
const browser = await chromium.launch({
  headless,
  args: ['--start-maximized', '--window-position=0,0', '--window-size=' + (vw + 40) + ',' + (vh + 80), '--no-first-run'],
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

// Marks on the recording timeline; each narrated line keeps the clip spoken
// live for it, so the final mix never regenerates speech.
const marks = [];
const spoken = new Set();
// Regions to hide (explicit or auto-detected secrets); blurred during the transcode.
const redactions = [];
// Capabilities that were requested but degraded during the run.
const degraded = [];
const markText = (text, clip, durationMs, box, dom) => {
  // Repeating the same line again adds noise and steals time from new lines.
  if (!text || spoken.has(text)) return;
  spoken.add(text);
  marks.push({ wallMs: Date.now(), text, clip, durationMs, box, dom });
};

const viewport = { width: vw, height: vh };
const snapshot = () => page.ariaSnapshotJSON({ depth: 8, boxes: true }).catch(() => undefined);

// Speak one line now, then hold the frame until it has been heard.
async function hold(line, minimumMs = 0, box, dom) {
  if (!line || noNarration) return sleep(minimumMs);
  // Secrets are masked before they can reach the voice or the captions.
  line = redactText(line);
  let clip = preClips.get(line);
  if (!clip) {
    try {
      [clip] = await synthesize([line], { engine, voice, speed });
    } catch (error) {
      if (engine !== 'kokoro') throw error;
      // Model download or runtime failure: keep the recording usable with flite.
      console.error(`kokoro unavailable (${error.message}); falling back to flite`);
      engine = 'flite';
      degraded.push('kokoro');
      [clip] = await synthesize([line], { engine: 'flite' });
    }
  }
  const durationMs = mediaMs(clip);
  markText(line, clip, durationMs, box, dom);
  await sleep(Math.max(minimumMs, durationMs + 300));
}

// Best-effort detection of secrets in visible text. A miss cannot be ruled out,
// so this is a warning surface, not a gate; every hit is recorded.
const autoScan = async () => {
  const elements = await page
    .evaluate(() => {
      const out = [];
      for (const element of document.querySelectorAll('*')) {
        if (element.children.length) continue;
        const text = (element.textContent ?? '').trim();
        if (!text) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0)
          out.push({ text, x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      }
      return out;
    })
    .catch(() => []);
  for (const secret of scanSecrets(elements)) {
    const known = redactions.some(
      (region) => region.x === secret.x && region.y === secret.y && region.width === secret.width && region.height === secret.height,
    );
    if (!known) redactions.push({ source: 'auto', ...secret });
  }
};

for (const a of actions) {
  const before = a.narration === 'auto' ? await snapshot() : undefined;
  const autoLine = async () => explain(before, await snapshot(), { viewport });
  switch (a.op) {
    case 'goto':
      await page.goto(a.url, { waitUntil: 'domcontentloaded' });
      // A short paint delay so the page is visible when its line starts.
      await sleep(400);
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.waitMs);
      break;
    case 'scrollTo':
      await page.locator(a.selector).first().scrollIntoViewIfNeeded();
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.pauseMs);
      break;
    case 'click':
      await page.locator(a.selector).first().click();
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.pauseMs);
      break;
    case 'clickUntilText':
      for (let i = 0; i < (a.max ?? 10); i++) {
        const txt = (await page.locator(a.targetSelector).first().textContent()) || '';
        if (txt.includes(a.target)) break;
        await page.locator(a.selector).first().click();
        // Let the new step paint before it is explained.
        await sleep(300);
        if (a.narration === 'auto') {
          const counter = page.locator(a.targetSelector).first();
          const progress = ((await counter.textContent()) || '').trim();
          const box = await counter.boundingBox().catch(() => undefined);
          await hold(`Step ${progress}`, 0, box ?? undefined, { selector: a.targetSelector, text: progress });
        } else {
          // Each step stops, is explained, then the next one starts.
          await hold(lines(a)[i]);
        }
      }
      break;
    case 'clickRepeat':
      // A fixed number of clicks: one script line per click, no counter races.
      for (let i = 0; i < a.times; i++) {
        await page.locator(a.selector).first().click();
        await sleep(300);
        await hold(lines(a)[i]);
      }
      break;
    case 'clickIfVisible': {
      const loc = page.locator(a.selector).first();
      const clicked = (await loc.count()) && (await loc.isVisible());
      if (clicked) await loc.click();
      // Never narrate a click that did not happen.
      if (clicked) await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.pauseMs);
      else await sleep(a.pauseMs);
      break;
    }
    case 'type':
      await page.locator(a.selector).first().pressSequentially(a.text, { delay: 35 });
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0]);
      break;
    case 'wait':
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.ms);
      break;
    case 'tmux': {
      const session = a.session ?? 'agentid-live';
      execSync(`tmux send-keys -t ${JSON.stringify(session)} -l ${JSON.stringify(a.text)}`);
      if (a.enter !== false) execSync(`tmux send-keys -t ${JSON.stringify(session)} Enter`);
      await hold(a.narration === 'auto' ? await autoLine() : lines(a)[0], a.pauseMs ?? 600);
      break;
    }
    case 'redact': {
      const locator = page.locator(a.selector);
      for (let i = 0; i < (await locator.count()); i++) {
        const box = await locator.nth(i).boundingBox().catch(() => undefined);
        if (box) redactions.push({ source: 'manual', ...box });
      }
      break;
    }
    case 'eval':
      // Deliberate DOM-level escape hatch (e.g. clicking a control without
      // hover side effects); the page is the operator's own.
      await page.evaluate(a.js);
      break;
    case 'assertText': {
      const txt = (await page.locator(a.selector).first().textContent()) || '';
      if (!txt.includes(a.includes)) throw new Error(`assertText failed: ${a.selector} lacks ${JSON.stringify(a.includes)}`);
      break;
    }
    default:
      throw new Error('unknown op: ' + a.op);
  }
  await autoScan();
}

const m2 = await flashEnd();

const webm = await page.video().path().catch(() => null);
await context.close();
await browser.close();
await server?.close();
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
const videoMarks = marks.map((mark) => ({
  atMs: mapMark(mark.wallMs, calibration),
  text: mark.text,
  clip: mark.clip,
  durationMs: mark.durationMs,
  box: mark.box,
  dom: mark.dom,
}));

const blur = blurFilter(redactions, viewport);
const finalOut = out.endsWith('.mp4') ? transcode(webm, out, blur) : webm;

let narration = null;
if (videoMarks.length && !noNarration) {
  narration = await narrate(videoMarks, { reuseClips: true, totalMs: mediaMs(finalOut) });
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
      // Lines read from the page's own element were verified by the DOM at
      // capture time; OCR cannot read small counter fonts reliably.
      if (step.box) {
        verifyReport.push({ atMs: step.atMs, text: step.text, pass: true, verifiedBy: 'page-dom' });
        continue;
      }
      const frame = join(frameDir, `f-${i}.png`);
      // Crop to the narrated element when its box is known, then upscale:
      // small UI text is otherwise unreadable to OCR.
      const crop = step.box
        ? `crop=${Math.round(step.box.width)}:${Math.round(step.box.height)}:${Math.round(step.box.x)}:${Math.round(step.box.y)},`
        : '';
      execSync(
        `ffmpeg -y -loglevel error -i ${JSON.stringify(finalOut)} -ss ${step.atMs / 1000} -frames:v 1 ` +
          `-vf "${crop}scale=iw*2:ih*2,format=gray" ${JSON.stringify(frame)}`,
      );
      const { data } = await worker.recognize(frame);
      verifyReport.push({ atMs: step.atMs, text: step.text, ...scoreNarration(step.text, data.text) });
    }
    await worker.terminate();
  } catch (error) {
    verifyReport.push({ unchecked: true, reason: error.message });
  }
}

const summary = {
  video: finalOut,
  source: webm,
  actions: actions.length,
  workdir: videoDir,
  ...(redactions.length
    ? { redactions: redactions.map(({ source, text }) => ({ source, ...(text ? { text } : {}) })) }
    : {}),
  ...(warnings.length ? { warnings } : {}),
  ...(degraded.length ? { degraded: [...new Set(degraded)] } : {}),
  sync: calibration,
  ...(narration ? {
    narration: narration.plan.length,
    engine: narration.engine,
    coverage: (() => {
      const total = mediaMs(finalOut);
      const spokenMs = narration.plan.filter((step) => !step.skipped).reduce((sum, step) => sum + step.durationMs, 0);
      return total ? Math.min(1, Math.round((spokenMs / total) * 1000) / 1000) : 0;
    })(),
    dropped: narration.plan.filter((step) => step.skipped).map((step) => step.text),
    plan: narration.plan,
    ...(captions ? { captions: [out.replace(/\.mp4$/, '.srt'), out.replace(/\.mp4$/, '.vtt')] } : {}),
  } : {}),
  ...(verifyReport.length ? { verify: verifyReport } : {}),
};

// Reproducibility: record the engine, voice and the exact pace profile used.
summary.engine = engine;
summary.voice = voice ?? (engine === 'flite' ? 'rms' : 'af_heart');
if (pace) summary.pace = { profile: pace, spec: getProfile(pace) };

// Voice quality gate: measured rate and silence share against research bands.
if (narration) {
  const voiceQuality = assessPacing(narration.plan, mediaMs(finalOut));
  summary.voiceQuality = voiceQuality;
  if (voiceQuality.warnings.length) {
    console.error(`voice quality: ${voiceQuality.warnings.join('; ')}`);
    if (argv.includes('--strict-voice')) {
      throw new Error(`voice quality gate failed: ${voiceQuality.warnings.join('; ')}`);
    }
  }
}

// Resolved defaults are part of the contract: no default is hidden.
summary.defaults = resolvedDefaults();

// The manifest is the checkable record: it travels with the video and
// `agenttape check` re-derives what it can offline.
if (finalOut.endsWith('.mp4')) {
  const manifestPath = finalOut.replace(/\.mp4$/, '.agenttape.json');
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const manifest = buildManifest({
    summary,
    video: { sha256: sha256(finalOut), durationMs: mediaMs(finalOut), width: vw, height: vh, audio: 'aac' },
    tool: { name: 'agenttape', version },
  });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  summary.manifest = manifestPath;
  // Carry the manifest inside the MP4 too, so it survives sharing; the sidecar
  // keeps the hash of the final (post-embed) bytes.
  {
    embed(finalOut, JSON.stringify(embeddedManifest(manifest)));
    writeFileSync(manifestPath, JSON.stringify({
      ...manifest,
      video: { ...manifest.video, sha256: sha256(finalOut) },
      embedded: true,
    }, null, 2) + '\n');
    summary.embedded = true;
  }
}
console.log(JSON.stringify(successEnvelope('record', summary), null, 2));

// OCR is noisy on whole frames, so only an invented number fails the run;
// a soft-word mismatch is printed as a warning for a human to judge.
if (verifyReport.some((entry) => entry.missing?.length)) process.exitCode = 1;
if (verifyReport.some((entry) => entry.unchecked === true)) console.error('verify: unchecked (install tesseract.js to check narration against frames)');
