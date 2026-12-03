'use strict';
// Data checks OEE001 to OEE016.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reportJson, shift, ids, states, counts } = require('./helpers');

const RUNNING = states([['11-02 06:00', 'RUN']]);
const of = (data, id) => data.findings.filter((f) => f.id === id);

test('OEE001 performance above 100%', async () => {
  const { data, exit } = await reportJson({ 'states.csv': RUNNING, 'counts.csv': counts([['11-02 14:00', 1000, 990]]) });
  assert.equal(of(data, 'OEE001').length, 1);
  assert.equal(of(data, 'OEE001')[0].severity, 'error');
  assert.equal(of(data, 'OEE002').length, 0); // a high P suppresses OEE002 for P and OEE
  assert.equal(exit, 1);
});

test('OEE010 unknown time before the first row', async () => {
  const { data } = await reportJson({ 'states.csv': states([['11-02 08:00', 'RUN']]), 'counts.csv': counts([]) });
  const f = of(data, 'OEE010');
  assert.equal(f.length, 1);
  assert.match(f[0].message, /120\.0 min/);
  const day = shift(data, 'DAY');
  assert.equal(day.st_min, 360);
  assert.equal(day.ppt_min, 330);
  assert.equal(day.unknown_min, 120);
});

test('OEE011 two rows at the same time', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 08:00', 'DOWN', 'JAM'], ['11-02 08:00', 'RUN']]),
    'counts.csv': counts([]),
  });
  assert.equal(of(data, 'OEE011').length, 1);
  assert.match(of(data, 'OEE011')[0].message, /lines 3 and 4/);
});

test('OEE012 bad count numbers are left out of the sums', async () => {
  const { data } = await reportJson({
    'states.csv': RUNNING,
    'counts.csv': counts([['11-02 07:00', 5, 6], ['11-02 08:00', -1, -1], ['11-02 09:00', 10, 10]]),
  });
  assert.equal(of(data, 'OEE012').length, 2);
  assert.equal(shift(data, 'DAY').total, 10);
});

test('OEE013 unknown product', async () => {
  const { data } = await reportJson({ 'states.csv': RUNNING, 'counts.csv': counts([['11-02 07:00', 5, 5, 'DEMO-P999']]) });
  assert.equal(of(data, 'OEE013').length, 1);
  assert.equal(shift(data, 'DAY').total, 0);
});

test('OEE015 empty reason, and the DOWN time goes to (blank)', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 08:00', 'DOWN'], ['11-02 08:10', 'PLANNED'], ['11-02 08:20', 'RUN']]),
    'counts.csv': counts([]),
  });
  assert.equal(of(data, 'OEE015').length, 2);
  assert.ok('(blank)' in shift(data, 'DAY').downtime_by_reason);
});

test('OEE016 counts while DOWN is a warning only', async () => {
  const { data, exit } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 07:30', 'DOWN', 'JAM'], ['11-02 08:30', 'RUN']]),
    'counts.csv': counts([['11-02 08:00', 5, 5], ['11-02 09:00', 5, 5]]),
  });
  const f = of(data, 'OEE016');
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, 'warning');
  assert.equal(exit, 0);
});

test('findings sort by id, machine, where, message', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 08:00', 'RUN'], ['11-02 09:00', 'DOWN'], ['11-02 09:00', 'RUN']]),
    'counts.csv': counts([['11-02 07:30', 5, 6]]),
  });
  const keys = data.findings.map((f) => [f.id, f.machine, f.where, f.message].join('|'));
  assert.deepEqual(keys, [...keys].sort());
  assert.deepEqual([...ids(data)].sort(), ['OEE010', 'OEE011', 'OEE012', 'OEE014', 'OEE015']);
});
