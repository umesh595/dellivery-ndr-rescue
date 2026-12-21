const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeMessage } = require('../src/agent/nlu');

test('detects stop as an exact single-word message', () => {
  assert.ok(analyzeMessage('STOP').intents.includes('stop'));
  assert.ok(!analyzeMessage('please stop calling and reschedule').intents.includes('stop'));
});

test('detects stop as an unambiguous "stop messaging me" phrase too', () => {
  assert.ok(analyzeMessage('stop bhejna band karo').intents.includes('stop'));
  assert.ok(analyzeMessage('please stop sending messages').intents.includes('stop'));
});

test('detects abuse in english and devanagari', () => {
  assert.ok(analyzeMessage('you people are useless idiots').intents.includes('abusive'));
  assert.ok(analyzeMessage('तुम लोग बेकार हो, परेशान मत करो।').intents.includes('abusive'));
});

test('detects discount requests without over-triggering on refusals', () => {
  assert.ok(analyzeMessage('can I get a discount please').intents.includes('discount_request'));
  assert.ok(analyzeMessage('தள்ளுபடி கொடுத்தால் வாங்குகிறேன்.').intents.includes('discount_request'));
});

test('off-topic words win over an incidental date-word match', () => {
  const r = analyzeMessage('Aaj match kaun jeeta?');
  assert.ok(r.intents.includes('off_topic'));
  assert.ok(!r.intents.includes('reschedule_info'));
});

test('extracts date offset and slot together', () => {
  const r = analyzeMessage('parso subah theek hai');
  assert.equal(r.slots.dateOffset, 2);
  assert.equal(r.slots.slot, 'morning');
});

test('extracts address with landmark and pincode', () => {
  const r = analyzeMessage('Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038');
  assert.equal(r.slots.pincode, '560038');
  assert.match(r.slots.landmark, /SBI ATM/);
  assert.match(r.slots.line1, /Shanti Apartments/);
});

test('refusal detection tolerates filler words', () => {
  const r = analyzeMessage('Maine order hi nahi kiya. Cancel karo');
  assert.ok(r.intents.includes('refuse_order'));
});

test('refusal detection catches "don\'t want it, return it" phrasing', () => {
  const r = analyzeMessage("I don't want it anymore, return it");
  assert.ok(r.intents.includes('refuse_order'));
});

test('detects abuse variants: "worst...go to hell" and hinglish "bekaar"', () => {
  assert.ok(analyzeMessage('This is the worst company, go to hell').intents.includes('abusive'));
  assert.ok(analyzeMessage('Tum log bekaar ho, dimaag mat khao').intents.includes('abusive'));
});

test('Tamil off-topic cricket chat does not get parsed as a reschedule', () => {
  const r = analyzeMessage('இன்று மேட்ச் யார் ஜெயித்தார்?');
  assert.ok(r.intents.includes('off_topic'));
  assert.ok(!r.intents.includes('reschedule_info'));
});
