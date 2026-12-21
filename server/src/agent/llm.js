// Optional LLM layer. Used only to naturalize phrasing of an already-decided template;
// it never decides the outcome/action \u2014 that stays with the deterministic dialogue
// state machine (nlu.js + dialogue.js) so behaviour is reproducible without an API key.
// M6: only masked text (see pii.js) is ever sent in the prompt \u2014 no raw phone/address/pincode.
const config = require('../config');
const logger = require('../util/logger');
const { maskFreeText } = require('../util/pii');
const { assertNoForbiddenPromise } = require('./safety');

async function naturalizeReply({ draftText, language, brandTone }) {
  if (!config.anthropicApiKey) return { text: draftText, usedLlm: false };

  try {
    const prompt = [
      `You are a polite ${brandTone || 'neutral'}-tone delivery support agent.`,
      `Rewrite the following message naturally in the same language/script (${language}),`,
      `keeping every fact (dates, times, addresses, pincodes, amounts) EXACTLY as given.`,
      `Never add a promise of a discount, refund, or free delivery. Keep it to 1-2 short sentences.`,
      `Message: ${maskFreeText(draftText)}`,
    ].join(' ');

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': config.anthropicApiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: config.anthropicModel,
        max_tokens: 200,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      logger.warn('LLM naturalize failed, falling back to template', { status: res.status });
      return { text: draftText, usedLlm: false };
    }
    const json = await res.json();
    const text = json.content?.[0]?.text;
    if (!text) return { text: draftText, usedLlm: false };
    assertNoForbiddenPromise(text);
    return { text, usedLlm: true };
  } catch (e) {
    logger.warn('LLM naturalize error, falling back to template', { error: e.message });
    return { text: draftText, usedLlm: false };
  }
}

module.exports = { naturalizeReply };
