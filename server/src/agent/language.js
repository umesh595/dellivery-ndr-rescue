// Language detection: script-based for Hindi/Tamil, keyword-based for Hinglish vs English.
// We trust this over `customer.preferred_language` from the NDR record, since customers
// often reply in a different language/script than whatever was recorded at order time.

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const TAMIL_RE = /[\u0B80-\u0BFF]/;

// Only words that are unambiguously romanized Hindi (never ordinary English/business
// vocabulary like "order", "delivery", "cod", "pincode") so an English message that happens
// to mention a pincode or an order doesn't get misclassified as Hinglish.
const HINGLISH_WORDS = [
  'hai', 'nahi', 'nahin', 'kal', 'parso', 'aaj', 'subah', 'dopahar', 'shaam', 'raat',
  'theek', 'thik', 'sahi', 'haan', 'han', 'ghar', 'pata', 'bhai', 'kyun', 'bilkul',
  'kyunki', 'matlab', 'kaun', 'jeeta', 'jeet', 'maine', 'mujhe', 'mera', 'humara',
  'chahiye', 'kardo', 'karo', 'bata', 'batao', 'rupaye', 'paisa', 'galat',
  'wapas', 'bhej', 'bhejo', 'milega', 'dedo', 'tha', 'nahi tha',
];

function detectLanguage(text) {
  if (!text || !text.trim()) return 'en';
  if (DEVANAGARI_RE.test(text)) return 'hi';
  if (TAMIL_RE.test(text)) return 'ta';
  const lower = text.toLowerCase();
  const hits = HINGLISH_WORDS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;
  if (hits >= 1) return 'hinglish';
  return 'en';
}

module.exports = { detectLanguage };
