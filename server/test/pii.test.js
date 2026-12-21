const test = require('node:test');
const assert = require('node:assert/strict');
const { maskFreeText, maskPhone, maskPincode } = require('../src/util/pii');

test('masks a 10-digit phone number leaving the last 4 digits', () => {
  assert.equal(maskPhone('9167021521'), '******1521');
});

test('masks a 6-digit pincode leaving the last 2 digits', () => {
  assert.equal(maskPincode('560038'), '****38');
});

test('masks phone numbers and pincodes inside free text', () => {
  const masked = maskFreeText('Call me on 9167021521, pincode 560038 please');
  assert.ok(!masked.includes('9167021521'));
  assert.ok(!masked.includes('560038'));
  assert.ok(masked.includes('1521'));
  assert.ok(masked.includes('38'));
});
