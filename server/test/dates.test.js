const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveReattemptDate } = require('../src/agent/dates');

test('never resolves to a Sunday', () => {
  for (let offset = 0; offset <= 3; offset += 1) {
    const { date } = resolveReattemptDate(offset);
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    assert.notEqual(day, 0, `offset ${offset} resolved to a Sunday (${date})`);
  }
});

test('clamps an out-of-range offset into 0..3', () => {
  const { offsetUsed } = resolveReattemptDate(10);
  assert.ok(offsetUsed >= 0 && offsetUsed <= 3);
});
