import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../src/serve.mjs';

const fixture = () => {
  const dir = mkdtempSync(join(tmpdir(), 'agenttape-serve-'));
  writeFileSync(join(dir, 'index.html'), '<h1>hello</h1>');
  writeFileSync(join(dir, 'page.json'), '{"ok":true}');
  return dir;
};

test('serve answers files on a loopback port and closes cleanly', async () => {
  const server = await serve(fixture());
  try {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const index = await fetch(server.url);
    assert.equal(index.status, 200);
    assert.match(await index.text(), /hello/);
    const json = await fetch(new URL('page.json', server.url));
    assert.equal(json.headers.get('content-type'), 'application/json');
    assert.deepEqual(await json.json(), { ok: true });
  } finally {
    await server.close();
  }
});

test('serve refuses files outside the directory', async () => {
  const server = await serve(fixture());
  try {
    const escaped = await fetch(new URL('../etc/passwd', server.url));
    assert.equal(escaped.status, 404);
  } finally {
    await server.close();
  }
});

test('serve reports a missing file as 404, not a crash', async () => {
  const server = await serve(fixture());
  try {
    assert.equal((await fetch(new URL('missing.html', server.url))).status, 404);
  } finally {
    await server.close();
  }
});
