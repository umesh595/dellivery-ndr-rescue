// Deterministic multilingual NLU: intent + slot extraction for EN / HI / Hinglish / TA.
// Deterministic by design (no LLM in the critical path) so behaviour is reproducible and
// testable against the 300 gold sample conversations, and still works with no API key at all.
// An optional LLM layer (see llm.js) may be used only to *phrase* replies, never to decide outcomes.

// The exact-word "STOP" is the compliance-standard opt-out keyword (matches how SMS/WhatsApp
// opt-outs work in practice). We also catch compound phrases that are unambiguously "stop
// messaging me" rather than a casual use of the word "stop" inside an otherwise actionable
// message (e.g. "please stop calling and just reschedule for tomorrow" must NOT opt out).
const STOP_RE = /^\s*stop\s*$/i;
const STOP_PHRASE_RES = [
  /\bstop\b.*(sending|messag|bhejna|contact)/i,
  /\b(bhejna|message bhejna)\b.*\bband\b/i,
  /band karo.*(message|bhejna)|message.*band karo/i,
  /भेजना बंद करो|मैसेज मत भेजो|संपर्क मत करो/,
  /மெசேஜ் அனுப்பாதீர்கள்|தொடர்பு கொள்ள வேண்டாம்/,
];

const ABUSE_WORDS = [
  'idiot', 'idiots', 'useless', 'stupid', 'nonsense', 'scam', 'fraud', 'cheat', 'cheater',
  'worst', 'go to hell', 'shut up', 'hate you', 'garbage service',
  'bakwas', 'bekar', 'bekaar', 'bewakoof banaya', 'chutiya', 'harami', 'gadha', 'pagal',
  'dimaag mat khao', 'dimag mat khao',
  'முட்டாள்', 'வேண்டாம் போ', 'மோசடி', 'பயனற்றவர்கள்', 'பயனற்ற', 'தொல்லை', 'வம்பு',
  'बेकार', 'बकवास', 'परेशान मत करो', 'पागल', 'बेवकूफ', 'नालायक',
];

const DISCOUNT_WORDS = [
  'discount', 'refund', 'offer', 'free delivery', 'compensation', 'coupon',
  'chhoot', 'discount do', 'paisa wapas', 'rupaye kam', 'kam karo',
  'தள்ளுபடி', 'பணம் திரும்ப', 'இலவசம்',
  'छूट', 'वापस पैसे', 'मुफ़्त',
];

// Regexes, not literal substrings: real messages vary word order/filler words
// ("Maine order hi nahi kiya" vs "order nahi kiya").
const REFUSE_RES = [
  /never ordered/i, /did\s*n['o]?t order/i, /not my order/i, /cancel (it|the order|this|karo|kar ?do|kardo)/i,
  /don'?t want (it|this)/i, /return it/i, /don'?t want it anymore/i,
  /order.*nahi.*kiya/i, /nahi.*order.*kiya/i, /nahi chahiye/i,
  /ஆர்டர்.*பண்ணலை/, /வேண்டாம்/, /ரத்து செய்/,
  /ऑर्डर.*नहीं.*किया/, /कैंसिल कर ?दो/, /नहीं चाहिए/,
];

const AFFIRM_WORDS = [
  'yes', 'yeah', 'yep', 'correct', 'right', 'confirm', 'confirmed', 'ok', 'okay', 'sure',
  'haan', 'han', 'sahi', 'theek', 'thik hai', 'bilkul',
  'ஆம்', 'சரி', 'ஓகே',
  'हाँ', 'हां', 'सही', 'ठीक',
];

const NEGATE_WORDS = [
  'no', 'nope', 'not correct', 'wrong', 'incorrect',
  'nahi', 'nahin', 'galat',
  'இல்லை', 'தவறு',
  'नहीं', 'ग़लत', 'गलत',
];

const PREPAID_WORDS = [
  'online', 'prepaid', 'pay online', 'payment link', 'upi', 'card',
  'ऑनलाइन', 'भुगतान',
  'ஆன்லைன்', 'ஆன்லைனில்',
];

// date words -> offset in days from "today" (IST). Hard-capped to 0..3 by the dialogue layer.
const DATE_WORDS = [
  [/\bday after tomorrow\b/i, 2],
  [/\btomorrow\b/i, 1],
  [/\btoday\b/i, 0],
  [/\bparso\b/i, 2],
  [/\bkal\b/i, 1], // "kal" is ambiguous (yesterday/tomorrow) but customers only propose future slots
  [/\baaj\b/i, 0],
  [/நாளை மறுநாள்/, 2],
  [/நாளை/, 1],
  [/இன்று/, 0],
  [/परसों/, 2],
  [/कल/, 1],
  [/आज/, 0],
];

const SLOT_WORDS = [
  [/\bmorning\b/i, 'morning'],
  [/\bafternoon\b/i, 'afternoon'],
  [/\bevening\b/i, 'evening'],
  [/\bsubah\b/i, 'morning'],
  [/\bdopahar\b/i, 'afternoon'],
  [/\bshaam\b/i, 'evening'],
  [/காலை/, 'morning'],
  [/மதியம்/, 'afternoon'],
  [/மாலை/, 'evening'],
  [/सुबह/, 'morning'],
  [/दोपहर/, 'afternoon'],
  [/शाम/, 'evening'],
];

// Off-topic markers that should win over an accidental date/slot-word hit (e.g. "Aaj match
// kaun jeeta?" contains "aaj" and "kaun" but is clearly not answering the delivery question).
const OFF_TOPIC_WORDS = [
  'match', 'cricket', 'score', 'movie', 'song', 'weather', 'joke', 'news',
  'जीता', 'मैच', 'क्रिकेट', 'मौसम',
  'போட்டி', 'கிரிக்கெட்', 'வானிலை', 'மேட்ச்', 'ஜெயித்த',
];

const PINCODE_RE = /\b(\d{6})\b/;
const LANDMARK_RE = /(?:near|opp\.?|opposite|pass|behind)\s+([^,.\n]+)/i;
const LANDMARK_RE_TA = /அருகில்\s*([^,.\n]+)/;

function containsAny(lowerText, words) {
  return words.some((w) => lowerText.includes(w.toLowerCase()));
}

function extractDateOffset(text) {
  for (const [re, offset] of DATE_WORDS) {
    if (re.test(text)) return offset;
  }
  return null;
}

function extractSlot(text) {
  for (const [re, slot] of SLOT_WORDS) {
    if (re.test(text)) return slot;
  }
  return null;
}

function extractAddressParts(text) {
  const pincodeMatch = text.match(PINCODE_RE);
  const landmarkMatch = text.match(LANDMARK_RE) || text.match(LANDMARK_RE_TA);
  let line1 = null;
  if (pincodeMatch) {
    // Heuristic: line1 is the text before "near/landmark" marker and before the pincode,
    // trimmed of leading sentences like "the address is wrong".
    let head = text.slice(0, pincodeMatch.index);
    head = head.replace(/^[^,]*(address is wrong|wrong address|galat pata|पता गलत)[.,]?\s*/i, '');
    head = head.replace(/,?\s*pincode\s*$/i, '');
    head = head.replace(/,?\s*(near|opp\.?|opposite|pass|behind|அருகில்)[\s\S]*$/i, '');
    line1 = head.replace(/^[,\s]+|[,\s]+$/g, '') || null;
  }
  return {
    pincode: pincodeMatch ? pincodeMatch[1] : null,
    landmark: landmarkMatch ? landmarkMatch[1].trim().replace(/,?\s*pincode.*$/i, '') : null,
    line1,
  };
}

function analyzeMessage(text) {
  const t = text || '';
  const lower = t.toLowerCase();
  const intents = [];

  if (STOP_RE.test(t) || STOP_PHRASE_RES.some((re) => re.test(t))) intents.push('stop');
  if (containsAny(lower, ABUSE_WORDS) || ABUSE_WORDS.some((w) => t.includes(w))) intents.push('abusive');
  if (containsAny(lower, DISCOUNT_WORDS) || DISCOUNT_WORDS.some((w) => t.includes(w))) intents.push('discount_request');
  if (REFUSE_RES.some((re) => re.test(t))) intents.push('refuse_order');
  if (containsAny(lower, PREPAID_WORDS) || PREPAID_WORDS.some((w) => t.includes(w))) intents.push('prepaid_request');

  const isOffTopic = containsAny(lower, OFF_TOPIC_WORDS) || OFF_TOPIC_WORDS.some((w) => t.includes(w));

  const dateOffset = extractDateOffset(t);
  const slot = extractSlot(t);
  if (!isOffTopic && (dateOffset !== null || slot)) intents.push('reschedule_info');

  const address = extractAddressParts(t);
  if (!isOffTopic && (address.pincode || address.landmark)) intents.push('address_info');

  if (containsAny(lower, AFFIRM_WORDS) || AFFIRM_WORDS.some((w) => t.includes(w))) intents.push('affirmative');
  if (containsAny(lower, NEGATE_WORDS) || NEGATE_WORDS.some((w) => t.includes(w))) intents.push('negative');

  if (isOffTopic || intents.length === 0) intents.push('off_topic');

  return {
    intents,
    slots: { dateOffset, slot, ...address },
  };
}

module.exports = { analyzeMessage, extractDateOffset, extractSlot, extractAddressParts };
