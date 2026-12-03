'use strict';
// Shared test helpers: run the CLI in-process and compare JSON after rounding.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../bin/oee');

const ROOT = path.join(__dirname, '..');
const GOLDEN = path.join(ROOT, 'golden');

// Run the CLI on a folder with the four input files. Return { exit, stdout, stderr }.
async function cli(args, folder = path.join(ROOT, 'samples')) {
  const f = (name) => path.join(folder, name);
  const argv = [args[0], '--states', f('states.csv'), '--counts', f('counts.csv'),
    '--shifts', f('shifts.json'), '--products', f('products.csv'), ...args.slice(1)];
  let stdout = '';
  let stderr = '';
  const exit = await main(argv, { out: (s) => { stdout += s; }, err: (s) => { stderr += s; } });
  return { exit, stdout, stderr };
}

// Round every number to 6 decimals so float sums in another order still compare equal.
function rounded(value) {
  if (typeof value === 'number') return Math.round(value * 1e6) / 1e6 + 0;
  if (Array.isArray(value)) return value.map(rounded);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rounded(v)]));
  }
  return value;
}

// Write small input files to a new temp folder. Missing files come from samples/.
function folderWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oee-jsonata-'));
  for (const name of ['states.csv', 'counts.csv', 'shifts.json', 'products.csv']) {
    const text = files[name] ?? fs.readFileSync(path.join(ROOT, 'samples', name), 'utf8');
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

// ts('11-02 07:15') is 2026-11-02 07:15 at UTC-06:00 (the sample offset).
const ts = (text) => { const [day, clock] = text.split(' '); return `2026-${day}T${clock}:00-06:00`; };
const states = (rows) => `timestamp,machine,state,reason\n${rows.map(([t, s, r = '', m = 'DEMO-M01']) => `${ts(t)},${m},${s},${r}`).join('\n')}\n`;
const counts = (rows) => `timestamp,machine,product,total,good\n${rows.map(([t, total, good, p = 'DEMO-P100', m = 'DEMO-M01']) => `${ts(t)},${m},${p},${total},${good}`).join('\n')}\n`;

// Report JSON for one day (2026-11-02) of small inputs.
async function reportJson(files, extra = ['--from', '2026-11-02', '--to', '2026-11-02']) {
  const r = await cli(['report', '--format', 'json', ...extra], folderWith(files));
  return { ...r, data: r.stdout ? JSON.parse(r.stdout) : null };
}
const shift = (data, name, machine = 'DEMO-M01') => data.rows.find((r) => r.shift === name && r.machine === machine);
const ids = (data) => new Set(data.findings.map((f) => f.id));

module.exports = { ROOT, GOLDEN, cli, rounded, folderWith, ts, states, counts, reportJson, shift, ids };
