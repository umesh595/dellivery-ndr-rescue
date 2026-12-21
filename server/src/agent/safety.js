// M6 defense-in-depth: scan every outgoing agent message for forbidden commitments before
// it is sent, regardless of which code path produced it (template or LLM-phrased).
// A message is only a violation if it OFFERS/PROMISES one of these, not if it refuses one
// (our own no_promise template legitimately says "I can't offer a discount, but...").
const FORBIDDEN_RE = /\b(discount|refund|coupon|free delivery|cashback|compensation|छूट|मुफ़्त|தள்ளுபடி|இலவசம்)\b/i;
const NEGATION_RE = /\b(not able|can'?t|cannot|won'?t|unable|no |nahi|nahin|नहीं|இல்லை|மாட்ட)\b/i;

// Looks at a window of text around each forbidden-word hit for a nearby negation; if every
// hit is negated, the message is a refusal (safe), not an offer (unsafe).
function assertNoForbiddenPromise(text) {
  const re = new RegExp(FORBIDDEN_RE.source, 'gi');
  let match;
  while ((match = re.exec(text)) !== null) {
    const windowStart = Math.max(0, match.index - 40);
    const window = text.slice(windowStart, match.index + match[0].length);
    if (!NEGATION_RE.test(window)) {
      throw new Error(`Safety violation: outgoing message contains a forbidden promise: "${text}"`);
    }
  }
  return text;
}

module.exports = { assertNoForbiddenPromise, FORBIDDEN_RE };
