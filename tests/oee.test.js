'use strict';
// Formulas, zero rules, and totals.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cli, reportJson, shift, states, counts } = require('./helpers');

const close = (a, b, places = 9) => assert.ok(Math.abs(a - b) < 10 ** -places, `${a} != ${b}`);
const sampleReport = async () => JSON.parse((await cli(['report', '--format', 'json'])).stdout);

test('reference shift to four places', async () => {
  const ref = (await sampleReport()).rows[0];
  assert.deepEqual([ref.machine, ref.date, ref.shift], ['DEMO-M01', '2026-11-02', 'DAY']);
  close(ref.st_min, 480); close(ref.pst_min, 30); close(ref.ppt_min, 450); close(ref.rt_min, 405);
  close(ref.availability, 0.9, 4); close(ref.performance, 0.8642, 4);
  close(ref.quality, 0.95, 4); close(ref.oee, 0.7389, 4);
  assert.deepEqual([ref.good, ref.total], [665, 700]);
  assert.deepEqual(ref.downtime_by_reason, { 'JAM-INFEED': 30, CHANGEOVER: 15 });
  close(ref.performance, 350 / 405, 14);
  assert.equal(ref.oee_headline, ref.oee_direct);
});

test('losses add up to PPT - GIT on every shift', async () => {
  const data = await sampleReport();
  assert.equal(data.rows.length, 12);
  for (const r of data.rows) {
    close(r.loss_availability_min + r.loss_performance_min + r.loss_quality_min, r.ppt_min - r.git_min);
  }
  const ref = data.rows[0];
  close(ref.loss_availability_min, 45); close(ref.loss_performance_min, 55); close(ref.loss_quality_min, 17.5);
});

test('OEE direct equals A x P x Q with one product, differs with two', async () => {
  const data = await sampleReport();
  close(data.rows[0].oee_direct, 332.5 / 450, 12);
  close(data.rows[0].oee_direct, data.rows[0].oee, 12);
  const night = data.rows.find((r) => r.machine === 'DEMO-M02' && r.date === '2026-11-02' && r.shift === 'NIGHT');
  assert.ok(Math.abs(night.oee - night.oee_direct) > 1e-4);
  assert.equal(night.oee_headline, night.oee_direct);
});

test('machine total sums times before it divides', async () => {
  const data = await sampleReport();
  const rows = data.rows.filter((r) => r.machine === 'DEMO-M01');
  const total = data.totals.find((t) => t.machine === 'DEMO-M01');
  const ppt = rows.reduce((s, r) => s + r.ppt_min, 0);
  close(total.ppt_min, ppt);
  close(total.oee_direct, rows.reduce((s, r) => s + r.git_min, 0) / ppt);
  const mean = rows.reduce((s, r) => s + r.oee_direct, 0) / rows.length;
  assert.ok(Math.abs(total.oee_direct - mean) > 1e-6);
  assert.equal(total.date, null);
  assert.equal(total.shift, 'TOTAL');
});

test('PPT = 0 gives n/a and no loss', async () => {
  const { data } = await reportJson({ 'states.csv': states([['11-02 06:00', 'PLANNED', 'NO-STAFF']]), 'counts.csv': counts([]) });
  const day = shift(data, 'DAY');
  assert.equal(day.ppt_min, 0);
  for (const k of ['availability', 'performance', 'quality', 'oee', 'oee_direct',
    'loss_availability_min', 'loss_performance_min', 'loss_quality_min']) assert.equal(day[k], null, k);
});

test('RT = 0 gives OEE 0 and P n/a', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'DOWN', 'JAM'], ['11-02 14:00', 'RUN']]), 'counts.csv': counts([]),
  });
  const day = shift(data, 'DAY');
  assert.equal(day.rt_min, 0);
  assert.equal(day.availability, 0);
  assert.equal(day.performance, null);
  assert.deepEqual([day.oee, day.oee_direct], [0, 0]);
});

test('total count 0 gives Q n/a', async () => {
  const { data } = await reportJson({ 'states.csv': states([['11-02 06:00', 'RUN']]), 'counts.csv': counts([]) });
  const day = shift(data, 'DAY');
  assert.equal(day.quality, null);
  assert.equal(day.oee, null);
  assert.equal(day.performance, 0);
  assert.equal(day.oee_direct, 0);
});

test('performance is not capped', async () => {
  const { data, exit } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN']]), 'counts.csv': counts([['11-02 14:00', 1000, 1000]]),
  });
  const day = shift(data, 'DAY');
  close(day.performance, 500 / 450);
  assert.ok(day.oee_direct > 1);
  assert.equal(exit, 1);
});
