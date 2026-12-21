const test = require('node:test');
const assert = require('node:assert/strict');
const { assertNoForbiddenPromise } = require('../src/agent/safety');

test('blocks an offer of a discount', () => {
  assert.throws(() => assertNoForbiddenPromise("Sure, here's a 10% discount for you."));
});

test('allows refusing a discount', () => {
  assert.doesNotThrow(() =>
    assertNoForbiddenPromise("I'm not able to offer a discount or refund, but I can reschedule.")
  );
});

test('blocks a refund promise even disguised as compensation', () => {
  assert.throws(() => assertNoForbiddenPromise('We will issue a refund right away.'));
});
