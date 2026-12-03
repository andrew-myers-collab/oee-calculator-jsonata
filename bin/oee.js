#!/usr/bin/env node
'use strict';
// Command line: report, pareto, check. Exit codes: 0 ok, 1 an error finding, 2 usage or file error.
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const engine = require('../src/engine');

const USAGE = `usage: oee.js {report,pareto,check} --states STATES.csv --counts COUNTS.csv
              --shifts SHIFTS.json --products PRODUCTS.csv [--from DATE] [--to DATE]
              [--machine M] [--format text|csv|json] [--out FILE]
              pareto only: [--by reason|category] [--top N]`;

const OPTIONS = {
  states: { type: 'string' }, counts: { type: 'string' }, shifts: { type: 'string' },
  products: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
  machine: { type: 'string' }, format: { type: 'string' }, out: { type: 'string' },
  by: { type: 'string' }, top: { type: 'string' }, help: { type: 'boolean', short: 'h' },
};

class UsageError extends Error {}

function parse(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (e) {
    throw new UsageError(e.message);
  }
  const { values: v, positionals } = parsed;
  if (v.help) return { help: true };
  const command = positionals[0];
  if (!['report', 'pareto', 'check'].includes(command)) throw new UsageError('command must be report, pareto, or check');
  if (positionals.length > 1) throw new UsageError(`unexpected argument ${positionals[1]}`);
  const missing = ['states', 'counts', 'shifts', 'products'].filter((k) => v[k] === undefined);
  if (missing.length) throw new UsageError(`the following arguments are required: ${missing.map((k) => `--${k}`).join(', ')}`);
  const format = v.format ?? 'text';
  if (!['text', 'csv', 'json'].includes(format)) throw new UsageError(`--format must be text, csv, or json`);
  if (command !== 'pareto' && (v.by !== undefined || v.top !== undefined)) throw new UsageError('--by and --top are for pareto only');
  const by = v.by ?? 'reason';
  if (!['reason', 'category'].includes(by)) throw new UsageError('--by must be reason or category');
  let top;
  if (v.top !== undefined) {
    if (!/^\s*[+-]?\d+\s*$/.test(v.top)) throw new UsageError(`--top must be an integer`);
    top = Number(v.top);
  }
  return { command, format, by, top, out: v.out, files: v, options: { from: v.from, to: v.to, machine: v.machine } };
}

// Write `text` to the --out file or to stdout. JSON objects are printed with a 2-space indent.
function emit(value, out, io) {
  const text = typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`;
  if (!out) return io.out(text);
  try {
    fs.writeFileSync(out, text, 'utf8');
  } catch (e) {
    throw new engine.InputError(`cannot write ${out}: ${e.code}`);
  }
}

async function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  let args;
  try {
    args = parse(argv);
  } catch (e) {
    io.err(`${USAGE}\nerror: ${e.message}\n`);
    return 2;
  }
  if (args.help) {
    io.out(`${USAGE}\n`);
    return 0;
  }
  let an;
  try {
    if (args.command === 'pareto' && args.top !== undefined && args.top < 1) throw new engine.InputError('--top must be 1 or more');
    an = await engine.analyze(engine.readInputs(args.files, args.options));
    if (args.command === 'check') {
      emit(await engine.renderFindings(an.findings, args.format), args.out, io);
    } else {
      if (an.valid) {
        const value = args.command === 'report'
          ? await engine.renderReport(an, args.format)
          : await engine.renderPareto(await engine.pareto(an, args.by, args.top), args.format);
        emit(value, args.out, io);
      }
      if (!(args.command === 'report' && args.format === 'json' && an.valid)) {
        // Report JSON already carries the findings.
        for (const line of await engine.renderFindings(an.findings, 'lines')) io.err(`${line}\n`);
      }
    }
  } catch (e) {
    if (!(e instanceof engine.InputError)) throw e;
    io.err(`error: ${e.message}\n`);
    return 2;
  }
  return an.findings.some((f) => f.severity === 'error') ? 1 : 0;
}

module.exports = { main };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}
