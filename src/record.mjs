#!/usr/bin/env node
// agenttape record <actions.json> --out <file.mp4> [--headless] [--viewport WxH]
// Actions: goto{url,waitMs} scrollTo{selector} click{selector,pauseMs}
//   clickUntilText{selector,target,targetSelector,everyMs,max}
//   clickIfVisible{selector,pauseMs} type{selector,text} wait{ms}
//   tmux{session,text,enter} assertText{selector,includes}
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { narrate } from './narrate.mjs';
import { mux, transcode } from './transcode.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms ?? 0));
const argv = process.argv.slice(2);
if (argv[0] !== 'record' || !argv[1]) {
  console.error('usage: agenttape record <actions.json> --out <file.mp4> [--headless] [--viewport WxH]');
  process.exit(2);
}
const outIdx = argv.indexOf('--out');
const out = outIdx >= 0 ? argv[outIdx + 1] : 'agenttape-output.mp4';
const headless = argv.includes('--headless');
const noNarration = argv.includes('--no-narration');
const voiceIdx = argv.indexOf('--voice');
const voice = voiceIdx >= 0 ? argv[voiceIdx + 1] : 'slt';
const vpIdx = argv.indexOf('--viewport');
const [vw, vh] = (vpIdx >= 0 ? argv[vpIdx + 1] : '1280x800').split('x').map(Number);
const actions = JSON.parse(readFileSync(argv[1], 'utf8'));
if (!Array.isArray(actions)) throw new Error('actions file must be a JSON array');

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

// Action marks on the recording timeline; narrated actions become the audio track.
const started = Date.now();
const marks = [];
for (const a of actions) {
  if (a.narration) marks.push({ atMs: Date.now() - started, text: a.narration });
  switch (a.op) {
    case 'goto':
      await page.goto(a.url, { waitUntil: 'domcontentloaded' });
      await sleep(a.waitMs);
      break;
    case 'scrollTo':
      await page.locator(a.selector).first().scrollIntoViewIfNeeded();
      await sleep(a.pauseMs);
      break;
    case 'click':
      await page.locator(a.selector).first().click();
      await sleep(a.pauseMs);
      break;
    case 'clickUntilText':
      for (let i = 0; i < (a.max ?? 10); i++) {
        const txt = (await page.locator(a.targetSelector).first().textContent()) || '';
        if (txt.includes(a.target)) break;
        await page.locator(a.selector).first().click();
        await sleep(a.everyMs ?? 3000);
      }
      break;
    case 'clickIfVisible': {
      const loc = page.locator(a.selector).first();
      if (await loc.count() && await loc.isVisible()) await loc.click();
      await sleep(a.pauseMs);
      break;
    }
    case 'type':
      await page.locator(a.selector).first().pressSequentially(a.text, { delay: 35 });
      break;
    case 'wait':
      await sleep(a.ms);
      break;
    case 'tmux': {
      const session = a.session ?? 'agentid-live';
      execSync(`tmux send-keys -t ${JSON.stringify(session)} -l ${JSON.stringify(a.text)}`);
      if (a.enter !== false) execSync(`tmux send-keys -t ${JSON.stringify(session)} Enter`);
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
}

const webm = await page.video().path().catch(() => null);
await context.close();
await browser.close();
if (!webm) throw new Error('no video produced (was the context closed?)');
if (marks.length && !noNarration && !out.endsWith('.mp4')) {
  throw new Error('narration needs an .mp4 output; pass --out file.mp4 or --no-narration');
}
const finalOut = out.endsWith('.mp4') ? transcode(webm, out) : webm;
const mediaMs = (file) => Math.round(Number(execSync(
  `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 ${JSON.stringify(file)}`,
).toString().trim()) * 1000);
const narration = marks.length && !noNarration ? narrate(marks, voice, { totalMs: mediaMs(finalOut) }) : null;
if (narration) mux(finalOut, narration.path, finalOut);
console.log(JSON.stringify({
  video: finalOut, source: webm, actions: actions.length,
  ...(narration ? { narration: marks.length, voice, plan: narration.plan } : {}),
}));
