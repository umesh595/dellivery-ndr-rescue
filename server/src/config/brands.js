// G2: per-brand configuration. Unknown brands fall back to DEFAULT.
// tone: greeting register. allowedActions: outcomes this brand permits the agent to take
// unattended (others always escalate to ops). languages: languages this brand supports;
// a customer writing in an unsupported language still gets a graceful fallback reply in English.

const DEFAULT = {
  tone: 'neutral',
  allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'],
  languages: ['en', 'hi', 'hinglish', 'ta'],
  signOff: 'Team Dellivery',
};

const BRANDS = {
  Wakefit: { ...DEFAULT, tone: 'warm' },
  Plum: { ...DEFAULT, tone: 'friendly' },
  boAt: { ...DEFAULT, tone: 'energetic' },
  Bewakoof: { ...DEFAULT, tone: 'casual' },
  Mamaearth: { ...DEFAULT, tone: 'warm' },
  Snitch: { ...DEFAULT, tone: 'casual' },
};

function getBrandConfig(brand) {
  return BRANDS[brand] || DEFAULT;
}

module.exports = { getBrandConfig, DEFAULT, BRANDS };
