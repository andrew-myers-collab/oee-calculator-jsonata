'use strict';
// Pareto table, command options, exit codes, $fixed, and the demo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT, cli } = require('./helpers');
const { fixed, pareto } = require('../src/engine');

const DEFECTS = path.join(ROOT, 'samples', 'defects');
const lossRows = (items) => [{ loss_availability_min: 0, loss_performance_min: 0, loss_quality_min: 0, downtime_by_reason: items }];
const r6 = (x) => Math.round(x * 1e6) / 1e6;

test('pareto: order, ties by name, gains and zeros left out, cumulative percent', async () => {
  const p = await pareto({ rows: lossRows({ B: 30, A: 50, C: 20, ZERO: 0, GAIN: -5 }) }, 'reason');
  assert.deepEqual(p.rows.map((r) => r.name), ['A', 'B', 'C']);
  assert.deepEqual(p.rows.map((r) => r6(r.pct)), [50, 30, 20]);
  assert.deepEqual(p.rows.map((r) => r6(r.cum_pct)), [50, 80, 100]);
  const ties = await pareto({ rows: lossRows({ ZED: 10, ALPHA: 10, MID: 10 }) }, 'reason');
  assert.deepEqual(ties.rows.map((r) => r.name), ['ALPHA', 'MID', 'ZED']);
  const top = await pareto({ rows: lossRows({ A: 3, B: 97 }) }, 'reason', 1);
  assert.deepEqual(top.rows.map((r) => r.name), ['B']);
});

test('pareto by category for one machine, and --top', async () => {
  const r = await cli(['pareto', '--by', 'category', '--machine', 'DEMO-M01', '--format', 'json']);
  assert.equal(r.exit, 0);
  const names = JSON.parse(r.stdout).rows.map((x) => x.name);
  assert.deepEqual([...names].sort(), ['Availability loss', 'Scrap and rework', 'Speed and minor stops']);
  assert.equal(names[0], 'Speed and minor stops');
  assert.equal(JSON.parse((await cli(['pareto', '--top', '2', '--format', 'json'])).stdout).rows.length, 2);
});

test('exit 0 and empty stderr on the samples', async () => {
  for (const command of ['report', 'check', 'pareto']) {
    const r = await cli([command]);
    assert.deepEqual([command, r.exit, r.stderr], [command, 0, '']);
  }
});

test('exit 1 on the defect samples', async () => {
  const r = await cli(['check'], DEFECTS);
  assert.equal(r.exit, 1);
  for (const id of ['OEE001', 'OEE011', 'OEE012', 'OEE013', 'OEE014', 'OEE015']) assert.match(r.stdout, new RegExp(id));
  assert.equal((await cli(['report'], DEFECTS)).exit, 1);
});

test('usage and input errors exit 2', async () => {
  const cases = [['report', '--machine', 'NOPE'], ['report', '--from', '11/02/2026'],
    ['report', '--from', '2026-11-03', '--to', '2026-11-02'], ['report', '--format', 'xml'],
    ['pareto', '--top', '0'], ['report', '--top', '2'], ['summary'], ['report', '--bogus', 'x']];
  for (const args of cases) assert.equal((await cli(args)).exit, 2, args.join(' '));
});

test('date range and machine filter', async () => {
  const r = await cli(['report', '--from', '2026-11-03', '--to', '2026-11-03', '--machine', 'DEMO-M02']);
  const rows = r.stdout.split('\n').filter((l) => l.startsWith('DEMO-M0') && !l.includes('TOTAL'));
  assert.equal(r.exit, 0);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((l) => l.startsWith('DEMO-M02  2026-11-03')));
});

test('$fixed rounds like Python "%.1f"', () => {
  assert.equal(fixed(0.35, 1), '0.3'); // 0.35 is 0.34999... in binary
  assert.equal(fixed(29.85, 1), '29.9'); // 29.85 is 29.850000...01 in binary
  assert.equal(fixed(0.25, 1), '0.2'); // an exact tie goes to the even digit
  assert.equal(fixed(0.75, 1), '0.8');
  assert.equal(fixed(-0.04, 1), '-0.0');
  assert.equal(fixed(2760, 1), '2760.0');
  assert.equal(fixed(2.5, 0), '2');
});

test('--out writes the file and prints nothing', async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'oee-out-')), 'r.csv');
  const r = await cli(['report', '--format', 'csv', '--out', out]);
  assert.equal(r.exit, 0);
  assert.equal(r.stdout, '');
  const lines = fs.readFileSync(out, 'utf8').split('\n');
  assert.equal(lines.length, 14); // header, 12 rows, and the empty piece after the last newline
  assert.ok(lines[1].startsWith('DEMO-M01,2026-11-02,DAY,480.0,30.0,450.0,45.0,405.0,350.0,332.5,700,665,90.0,86.4,95.0,73.9,73.9,'));
});

test('demo: one command, exit 0, 12 shift rows, reference row first', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'demo.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  const rows = r.stdout.split('\n').filter((l) => l.startsWith('DEMO-M0') && !l.includes('TOTAL'));
  assert.equal(rows.length, 12);
  assert.equal(rows[0], 'DEMO-M01  2026-11-02 DAY    PPT 450.0  A 90.0%  P 86.4%  Q 95.0%  OEE 73.9%  good 665/700');
  assert.match(r.stdout, /Top 5 losses/);
});
