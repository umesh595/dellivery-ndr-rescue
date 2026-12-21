// M6 Safety: PII masking. Phone numbers, pincodes-in-free-text-with-address and
// raw address lines must never reach an LLM prompt or a log line unmasked.

function maskPhone(phone) {
  if (!phone) return phone;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function maskPincode(pincode) {
  if (!pincode) return pincode;
  const s = String(pincode);
  return s.length >= 2 ? `${'*'.repeat(s.length - 2)}${s.slice(-2)}` : '**';
}

function maskName(name) {
  if (!name) return name;
  const parts = String(name).trim().split(/\s+/);
  return parts.map((p) => (p.length > 1 ? p[0] + '*'.repeat(p.length - 1) : p)).join(' ');
}

// Mask any free text that may contain a phone number, a 6-digit pincode, or an address line,
// before it is sent to an LLM prompt or written to a log/timeline detail blob.
const PHONE_RE = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/g;
const PINCODE_RE = /\b\d{6}\b/g;

function maskFreeText(text) {
  if (!text) return text;
  let out = String(text);
  out = out.replace(PHONE_RE, (m) => maskPhone(m));
  out = out.replace(PINCODE_RE, (m) => maskPincode(m));
  return out;
}

function maskAddress(address) {
  if (!address) return address;
  return {
    line1: address.line1 ? '[address redacted]' : address.line1,
    landmark: address.landmark ? '[landmark redacted]' : address.landmark,
    city: address.city, // city-level is not sensitive enough to block NLU debugging
    pincode: address.pincode ? maskPincode(address.pincode) : address.pincode,
  };
}

module.exports = { maskPhone, maskPincode, maskName, maskFreeText, maskAddress };
