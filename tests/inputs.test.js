'use strict';
// Input file reading and validation (exit code 2).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT, cli, folderWith, reportJson, shift, states, counts } = require('./helpers');
const { parseCsv } = require('../src/csv');

const bad = async (files, pattern) => {
  const r = await cli(['report'], folderWith(files));
  assert.equal(r.exit, 2);
  assert.match(r.stderr, pattern);
};

test('CSV parser: quotes, CRLF, BOM, blank lines, line numbers', () => {
  const f = parseCsv('﻿a,b\r\n"x,1","say ""hi"""\r\n\r\n3,\r\n', 'f.csv');
  assert.deepEqual(f.header, ['a', 'b']);
  assert.deepEqual(f.rows, [{ line: 2, cells: { a: 'x,1', b: 'say "hi"' } }, { line: 4, cells: { a: '3', b: '' } }]);
});

test('bad timestamp, no offset, and a date that does not exist', async () => {
  await bad({ 'states.csv': 'timestamp,machine,state,reason\nnot-a-time,DEMO-M01,RUN,\n' }, /line 2: bad timestamp 'not-a-time'/);
  await bad({ 'states.csv': 'timestamp,machine,state,reason\n2026-11-02T07:00:00,DEMO-M01,RUN,\n' }, /has no UTC offset/);
  await bad({ 'states.csv': 'timestamp,machine,state,reason\n2026-02-30T07:00:00Z,DEMO-M01,RUN,\n' }, /bad timestamp/);
});

test('offsets Z, +01:00, and -06:00 give the same instant', async () => {
  const text = (stamp) => `timestamp,machine,state,reason\n${stamp},DEMO-M01,RUN,\n`;
  const a = await reportJson({ 'states.csv': text('2026-11-02T12:00:00Z'), 'counts.csv': counts([]) });
  const b = await reportJson({ 'states.csv': text('2026-11-02T13:00:00+01:00'), 'counts.csv': counts([]) });
  const c = await reportJson({ 'states.csv': text('2026-11-02 06:00-06:00'), 'counts.csv': counts([]) });
  assert.equal(shift(a.data, 'DAY').st_min, 480);
  assert.deepEqual(a.data, b.data);
  assert.deepEqual(a.data, c.data);
});

test('missing column, bad state, empty machine, bad integer', async () => {
  await bad({ 'counts.csv': 'timestamp,machine,product,total\n' }, /missing column\(s\) good/);
  await bad({ 'states.csv': states([['11-02 06:00', 'STOP']]) }, /state 'STOP' is not one of RUN, DOWN, PLANNED, IDLE/);
  await bad({ 'states.csv': states([['11-02 06:00', 'RUN', '', '']]) }, /empty machine/);
  await bad({ 'counts.csv': counts([['11-02 07:00', '5.5', 5]]) }, /total '5\.5' is not an integer/);
});

test('products: a positive number, no duplicates', async () => {
  await bad({ 'products.csv': 'product,ideal_cycle_s\nDEMO-P100,0\n' }, /must be greater than 0/);
  await bad({ 'products.csv': 'product,ideal_cycle_s\nDEMO-P100,fast\n' }, /'fast' is not a number/);
  await bad({ 'products.csv': 'product,ideal_cycle_s\nDEMO-P100,30\nDEMO-P100,31\n' }, /duplicate product 'DEMO-P100'/);
  const ok = await cli(['report'], folderWith({ 'products.csv': 'product,ideal_cycle_s\nDEMO-P100,3e1\nDEMO-P200,+45.\n' }));
  assert.equal(ok.exit, 0);
  assert.equal(ok.stdout, (await cli(['report'])).stdout);
});

test('shifts file: bad time, bad offset, bad JSON, no shifts', async () => {
  await bad({ 'shifts.json': '{"utc_offset": "-06:00", "shifts": [{"name": "A", "start": "6am", "end": "14:00"}]}' },
    /invalid shifts file: bad time '6am'/);
  await bad({ 'shifts.json': '{"utc_offset": "UTC", "shifts": []}' }, /bad utc_offset 'UTC'/);
  await bad({ 'shifts.json': '{"utc_offset": ' }, /invalid JSON/);
  await bad({ 'shifts.json': '{"utc_offset": "+00:00", "shifts": []}' }, /no shifts defined/);
});

test('a missing file exits 2 with "cannot read"', async () => {
  const r = await cli(['report'], path.join(ROOT, 'nowhere'));
  assert.equal(r.exit, 2);
  assert.match(r.stderr, /cannot read/);
});
