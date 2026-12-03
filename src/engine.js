'use strict';
// Run the JSONata stages in order. All business rules are in expr/*.jsonata.
const fs = require('node:fs');
const path = require('node:path');
const jsonata = require('jsonata'); // npm install jsonata@2.3.1
const { parseCsv } = require('./csv');

const EXPR_DIR = path.join(__dirname, '..', 'expr');

class InputError extends Error {}

// Python-style fixed-point text ("%.Nf"): round the exact binary value, ties to even.
// $formatNumber rounds the shortest decimal text instead, so 0.35 gives "0.4" there and "0.3" here.
function fixed(x, digits) {
  const neg = x < 0 || Object.is(x, -0);
  const [ip, fp] = Math.abs(x).toFixed(100).split('.');
  const kept = ip + fp.slice(0, digits);
  const rest = fp.slice(digits);
  const odd = Number(kept[kept.length - 1]) % 2 === 1;
  const up = rest[0] > '5' || (rest[0] === '5' && (/[1-9]/.test(rest.slice(1)) || odd));
  const n = (BigInt(kept) + (up ? 1n : 0n)).toString().padStart(digits + 1, '0');
  const text = digits ? `${n.slice(0, -digits)}.${n.slice(-digits)}` : n;
  return (neg ? '-' : '') + text;
}

const compiled = new Map();
function expression(name) {
  if (!compiled.has(name)) {
    const expr = jsonata(fs.readFileSync(path.join(EXPR_DIR, `${name}.jsonata`), 'utf8'));
    expr.registerFunction('fixed', fixed, '<nn:s>');
    compiled.set(name, expr);
  }
  return compiled.get(name);
}

// Evaluate one stage. $error() in an expression becomes an InputError (exit code 2).
async function stage(name, input) {
  try {
    return await expression(name).evaluate(input);
  } catch (e) {
    if (e && e.code === 'D3137') throw new InputError(e.message);
    throw e;
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    throw new InputError(`cannot read ${file}: ${e.code === 'ENOENT' ? 'No such file or directory' : e.code}`);
  }
}

// files: { states, counts, products, shifts } as paths. options: { from, to, machine }.
function readInputs(files, options = {}) {
  const shiftsText = readText(files.shifts).replace(/^﻿/, '');
  let data;
  try {
    data = JSON.parse(shiftsText);
  } catch (e) {
    throw new InputError(`${files.shifts}: invalid JSON: ${e.message}`);
  }
  const opts = {};
  for (const k of ['from', 'to', 'machine']) if (options[k] !== undefined) opts[k] = options[k];
  return {
    states: parseCsv(readText(files.states), files.states),
    counts: parseCsv(readText(files.counts), files.counts),
    products: parseCsv(readText(files.products), files.products),
    shifts: { path: files.shifts, data },
    options: opts,
  };
}

// Return { valid, rows, totals, findings }. valid is false when the shift calendar is invalid.
async function analyze(raw) {
  const inp = await stage('inputs', raw);
  const shift = await stage('shift-checks', inp.cfg);
  if (shift.findings.length) return { valid: false, rows: [], totals: [], findings: shift.findings };
  const cal = await stage('calendar', inp);
  const common = { machines: cal.machines, products: inp.products, w0: cal.w0, w1: cal.w1, offset: inp.cfg.offset };
  const counts = await stage('counts', { ...common, counts: inp.counts });
  const times = await stage('times', { ...common, instances: cal.instances, states: inp.states, ok: counts.ok });
  const metrics = await stage('metrics', times);
  const checks = await stage('checks', {
    ...common, states: inp.states, okCounts: counts.ok, countFindings: counts.findings, rows: metrics.rows,
  });
  return { valid: true, rows: metrics.rows, totals: metrics.totals, findings: checks.findings };
}

const pareto = (an, by = 'reason', top) => stage('pareto', { rows: an.rows, by, top });

async function renderReport(an, format) {
  const par = await pareto(an, 'reason', 5);
  return stage('render-report', { ...an, pareto: par, format });
}

const renderPareto = (par, format) => stage('render-pareto', { ...par, format });
const renderFindings = (findings, format) => stage('render-check', { findings, format });

module.exports = {
  InputError, fixed, stage, readInputs, analyze, pareto, renderReport, renderPareto, renderFindings,
};
