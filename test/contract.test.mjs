import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkExitCode } from '../src/check.mjs';

const report = (statuses, pass) => ({
  pass,
  problems: [],
  marks: statuses.map((status, i) => ({ atMs: i, status })),
});

test('a verified run exits 0', () => {
  assert.equal(checkExitCode(report(['pass', 'capture-time'], true)), 0);
});

test('a failed check exits 1', () => {
  assert.equal(checkExitCode(report(['pass', 'fail'], false)), 1);
});

test('unchecked marks exit 3: unverified is not success', () => {
  assert.equal(checkExitCode(report(['pass', 'unchecked'], true)), 3);
});

test('unchecked marks are allowed explicitly', () => {
  assert.equal(checkExitCode(report(['pass', 'unchecked'], true), { allowUnchecked: true }), 0);
});

test('an invalid manifest exits 1', () => {
  assert.equal(checkExitCode({ pass: false, problems: ['format'] }), 1);
});
