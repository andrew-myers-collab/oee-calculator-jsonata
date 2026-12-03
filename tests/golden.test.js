'use strict';
// Golden tests: the port must give the same output as the original on the same inputs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { GOLDEN, cli, rounded } = require('./helpers');

const cases = JSON.parse(fs.readFileSync(path.join(GOLDEN, 'cases.json'), 'utf8'));

for (const c of cases) {
  test(`golden: ${c.name}`, async () => {
    const want = JSON.parse(fs.readFileSync(path.join(GOLDEN, 'expected', `${c.name}.json`), 'utf8'));
    const got = await cli(c.args, path.join(GOLDEN, 'inputs', c.inputs));
    assert.equal(got.exit, want.exit, 'exit code');
    if (c.args.includes('json') && want.stdout) {
      assert.deepEqual(rounded(JSON.parse(got.stdout)), rounded(JSON.parse(want.stdout)));
    } else {
      assert.equal(got.stdout, want.stdout);
    }
    assert.equal(got.stderr, want.stderr, 'stderr');
  });
}

test('golden: at least 3 cases on 3 or more input sets', () => {
  assert.ok(cases.length >= 3);
  assert.ok(new Set(cases.map((c) => c.inputs)).size >= 3);
});
