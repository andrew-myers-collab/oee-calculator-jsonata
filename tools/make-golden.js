'use strict';
// Rebuild the golden outputs from the original Python tool (oee-calculator).
// Usage: node tools/make-golden.js <folder of the original repository> [python command]
// Each case in golden/cases.json runs on golden/inputs/<set>/ and writes
// golden/expected/<case>.json: { exit, stdout, stderr }.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const [original, python = 'python'] = process.argv.slice(2);
if (!original) {
  console.error('usage: node tools/make-golden.js <original repository folder> [python]');
  process.exit(2);
}
const golden = path.join(__dirname, '..', 'golden');
const cases = JSON.parse(fs.readFileSync(path.join(golden, 'cases.json'), 'utf8'));
fs.mkdirSync(path.join(golden, 'expected'), { recursive: true });
for (const c of cases) {
  const files = ['--states', 'states.csv', '--counts', 'counts.csv', '--shifts', 'shifts.json', '--products', 'products.csv'];
  const args = ['-m', 'oee_calculator', c.args[0], ...files, ...c.args.slice(1)];
  const run = spawnSync(python, args, {
    cwd: path.join(golden, 'inputs', c.inputs),
    env: { ...process.env, PYTHONPATH: path.resolve(original), PYTHONIOENCODING: 'utf-8' },
    encoding: 'utf8',
  });
  if (run.error) throw run.error;
  const out = { exit: run.status, stdout: run.stdout.replace(/\r\n/g, '\n'), stderr: run.stderr.replace(/\r\n/g, '\n') };
  fs.writeFileSync(path.join(golden, 'expected', `${c.name}.json`), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${c.name}: exit ${out.exit}`);
}
