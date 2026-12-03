'use strict';
// Demo: the OEE report on the synthetic sample files. Exit code 0.
const path = require('node:path');
const { main } = require('./bin/oee');

const s = (name) => path.join(__dirname, 'samples', name);
main(['report', '--states', s('states.csv'), '--counts', s('counts.csv'),
  '--shifts', s('shifts.json'), '--products', s('products.csv')])
  .then((code) => { process.exitCode = code; });
