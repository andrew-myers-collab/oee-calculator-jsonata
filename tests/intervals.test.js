'use strict';
// Shift calendar, splits at shift and break edges, and count assignment.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cli, folderWith, reportJson, shift, ids, states, counts } = require('./helpers');

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const shifts = (list, offset = '+00:00') => JSON.stringify({ utc_offset: offset, shifts: list });

test('overnight shift belongs to its start date and lasts 480 min', async () => {
  const { data } = await reportJson({ 'states.csv': states([['11-02 06:00', 'RUN']]), 'counts.csv': counts([]) });
  const night = shift(data, 'NIGHT');
  assert.equal(night.date, '2026-11-02');
  assert.equal(night.st_min, 480);
});

test('a stop that crosses a shift change counts in both shifts', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 21:40', 'DOWN', 'JAM'], ['11-02 22:20', 'RUN']]),
    'counts.csv': counts([]),
  });
  close(shift(data, 'SWING').dt_min, 20);
  close(shift(data, 'NIGHT').dt_min, 20);
});

test('a stop is split at a break edge', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 09:30', 'DOWN', 'JAM'], ['11-02 10:15', 'RUN']]),
    'counts.csv': counts([]),
  });
  close(shift(data, 'DAY').dt_min, 30);
  close(shift(data, 'DAY').pst_min, 30);
});

test('RUN in a break is planned and fires OEE014', async () => {
  const { data } = await reportJson({ 'states.csv': states([['11-02 06:00', 'RUN']]), 'counts.csv': counts([]) });
  close(shift(data, 'DAY').ppt_min, 450);
  assert.ok(ids(data).has('OEE014'));
});

test('IDLE is planned stop time', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN'], ['11-02 12:00', 'IDLE'], ['11-02 13:00', 'RUN']]),
    'counts.csv': counts([]),
  });
  const day = shift(data, 'DAY');
  close(day.pst_min, 90); close(day.ppt_min, 390); close(day.dt_min, 0);
});

test('a count on a shift start goes to the earlier shift', async () => {
  const { data } = await reportJson({
    'states.csv': states([['11-02 06:00', 'RUN']]),
    'counts.csv': counts([['11-02 14:00', 10, 10], ['11-02 14:30', 20, 20], ['11-02 22:00', 5, 5]]),
  });
  assert.equal(shift(data, 'DAY').total, 10);
  assert.equal(shift(data, 'SWING').total, 25);
  assert.equal(shift(data, 'NIGHT').total, 0);
});

test('SHF001 for a gap and for an overlap, none for the samples', async () => {
  const gap = shifts([{ name: 'A', start: '06:00', end: '14:00' }, { name: 'B', start: '14:00', end: '21:00' },
    { name: 'C', start: '22:00', end: '06:00' }]);
  const overlap = shifts([{ name: 'A', start: '06:00', end: '15:00' }, { name: 'B', start: '14:00', end: '22:00' },
    { name: 'C', start: '22:00', end: '06:00' }]);
  for (const text of [gap, overlap]) {
    const r = await cli(['check', '--format', 'json'], folderWith({ 'shifts.json': text }));
    assert.equal(r.exit, 1);
    assert.deepEqual(JSON.parse(r.stdout).map((f) => f.id), ['SHF001']);
  }
  assert.equal((await cli(['check'])).stdout, 'No findings.\n');
});

test('SHF002 break outside its shift stops the computation', async () => {
  const text = shifts([{ name: 'A', start: '06:00', end: '14:00', breaks: [['15:00', '15:30']] },
    { name: 'B', start: '14:00', end: '22:00' }, { name: 'C', start: '22:00', end: '06:00' }]);
  const r = await cli(['report'], folderWith({ 'shifts.json': text }));
  assert.equal(r.exit, 1);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, 'SHF002 error   : break 15:00-15:30 is outside shift A\n');
});

test('one shift of 24 hours tiles the day', async () => {
  const text = shifts([{ name: 'ALL', start: '00:00', end: '00:00' }], '-06:00');
  const r = await cli(['report', '--format', 'json', '--from', '2026-11-02', '--to', '2026-11-02'],
    folderWith({ 'shifts.json': text }));
  const rows = JSON.parse(r.stdout).rows.filter((x) => x.machine === 'DEMO-M01');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].st_min + rows[0].unknown_min, 1440); // the first state row is at 06:00
  assert.equal(rows[0].unknown_min, 360);
});
