const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const tms = require('../tms/client');
const { analyzeMessage } = require('./nlu');
const { detectLanguage } = require('./language');
const templates = require('./templates');
const { resolveReattemptDate } = require('./dates');
const { naturalizeReply } = require('./llm');
const { assertNoForbiddenPromise } = require('./safety');
const { maskFreeText, maskPhone } = require('../util/pii');
const { getBrandConfig } = require('../config/brands');
const config = require('../config');
const logger = require('../util/logger');

const REASON_TO_GREETING = {
  CUSTOMER_NOT_REACHABLE: 'greeting_reattempt',
  FUTURE_DELIVERY_REQUESTED: 'greeting_reattempt',
  ADDRESS_ISSUE: 'greeting_address',
  COD_NOT_READY: 'greeting_cod',
  CUSTOMER_REFUSED: 'greeting_refused',
};

function now() {
  return new Date().toISOString();
}

function insertMessage(conversationId, sender, text) {
  const id = uuidv4();
  db.prepare(
    'INSERT INTO messages (id, conversation_id, sender, text, masked_text) VALUES (?, ?, ?, ?, ?)'
  ).run(id, conversationId, sender, text, maskFreeText(text));
  return id;
}

function insertTimeline(conversationId, awb, type, detail) {
  const id = uuidv4();
  db.prepare(
    'INSERT INTO timeline_events (id, conversation_id, awb, type, detail_json) VALUES (?, ?, ?, ?, ?)'
  ).run(id, conversationId, awb, type, detail ? JSON.stringify(detail) : null);
  return id;
}

function getConversation(id) {
  return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
}

function updateConversation(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const assignments = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => fields[k]);
  db.prepare(`UPDATE conversations SET ${assignments}, updated_at = ? WHERE id = ?`).run(
    ...values,
    now(),
    id
  );
}

async function sendAgentMessages(conversation, texts) {
  const brand = getBrandConfig(conversation.brand);
  const out = [];
  for (const draftText of texts) {
    assertNoForbiddenPromise(draftText);
    let finalText = draftText;
    let usedLlm = false;
    try {
      const naturalized = await naturalizeReply({
        draftText,
        language: conversation.language,
        brandTone: brand.tone,
      });
      finalText = naturalized.text;
      usedLlm = naturalized.usedLlm;
    } catch (e) {
      logger.warn('naturalize failed, using template text', { error: e.message });
    }
    insertMessage(conversation.id, 'agent', finalText);
    insertTimeline(conversation.id, conversation.awb, 'message_out', { text: maskFreeText(finalText), usedLlm });
    if (usedLlm) {
      db.prepare('UPDATE conversations SET llm_calls = llm_calls + 1 WHERE id = ?').run(conversation.id);
    }
    out.push({ text: finalText });
  }
  return out;
}

function idemKey(conversation, action) {
  return `${conversation.id}:${action}`;
}

// M2/M4: executes the write-back, records a full timeline (attempt/success/failed), and is
// idempotent across retries via a conversation+action scoped Idempotency-Key.
async function executeWriteBack(conversation, action, payload) {
  const key = idemKey(conversation, action);
  insertTimeline(conversation.id, conversation.awb, 'write_back_attempt', { action, payload: sanitizePayload(payload) });
  try {
    let result;
    switch (action) {
      case 'reattempt':
        result = await tms.reattempt(conversation.tenant_api_key, conversation.awb, payload, key);
        break;
      case 'address_update':
        result = await tms.updateAddress(conversation.tenant_api_key, conversation.awb, payload, key);
        break;
      case 'prepaid':
        result = await tms.setPaymentModePrepaid(conversation.tenant_api_key, conversation.awb, key);
        break;
      case 'rto':
        result = await tms.markRto(conversation.tenant_api_key, conversation.awb, payload.reason || 'customer refused', key);
        break;
      case 'opt_out':
        result = await tms.optOut(conversation.tenant_api_key, conversation.awb, key);
        break;
      default:
        throw new Error(`unknown write-back action ${action}`);
    }
    insertTimeline(conversation.id, conversation.awb, 'write_back_success', { action, result });
    return { ok: true, result };
  } catch (e) {
    insertTimeline(conversation.id, conversation.awb, 'write_back_failed', { action, error: e.message });
    return { ok: false, error: e.message };
  }
}

function sanitizePayload(payload) {
  if (!payload) return payload;
  const clone = { ...payload };
  if (clone.line1) clone.line1 = '[redacted]';
  if (clone.landmark) clone.landmark = '[redacted]';
  if (clone.pincode) clone.pincode = maskFreeText(clone.pincode);
  return clone;
}

// Starts a new conversation for the given NDR (fetched fresh from the TMS sandbox).
async function startConversation({ awb, tmsApiKey }) {
  const ndr = await tms.getNdrForAwb(tmsApiKey, awb);
  if (!ndr) {
    const err = new Error(`No NDR event found for awb ${awb}`);
    err.status = 404;
    throw err;
  }

  const id = uuidv4();
  const language = ndr.customer.preferred_language || 'en';
  const phoneMasked = maskPhone(ndr.customer.phone);

  // M6: never message an opted-out customer again (scoped per-shipment, matching the TMS's
  // own opt-out endpoint, which is per-awb rather than global-by-phone).
  const alreadyOptedOut = db.prepare('SELECT 1 FROM opt_outs WHERE awb = ?').get(awb);

  db.prepare(
    `INSERT INTO conversations
     (id, awb, ndr_id, tenant_api_key, brand, reason_code, language, customer_name, customer_phone_masked, city, pincode, status, state)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    awb,
    ndr.ndr_id,
    tmsApiKey,
    ndr.brand,
    ndr.reason_code,
    language,
    ndr.customer.name,
    phoneMasked,
    ndr.address && ndr.address.city,
    ndr.address && ndr.address.pincode,
    alreadyOptedOut ? 'opted_out' : 'open',
    alreadyOptedOut ? 'done' : 'awaiting_input'
  );

  insertTimeline(id, awb, 'ndr_received', { ndr_id: ndr.ndr_id, reason_code: ndr.reason_code });
  insertTimeline(id, awb, 'agent_started', { brand: ndr.brand, language });

  const conversation = getConversation(id);

  if (alreadyOptedOut) {
    insertTimeline(id, awb, 'opted_out', { reason: 'previously opted out' });
    return { conversation, messages: [] };
  }

  const greetingKey = REASON_TO_GREETING[ndr.reason_code] || 'greeting_reattempt';
  const greetingText = templates.render(greetingKey, mapLang(language), ndr.customer.name, ndr.brand);
  const messages = await sendAgentMessages(conversation, [greetingText]);
  return { conversation: getConversation(id), messages };
}

function mapLang(lang) {
  if (['en', 'hi', 'hinglish', 'ta'].includes(lang)) return lang;
  return 'en';
}

function flowForReason(reasonCode) {
  if (reasonCode === 'ADDRESS_ISSUE') return 'address';
  if (reasonCode === 'COD_NOT_READY') return 'cod';
  if (reasonCode === 'CUSTOMER_REFUSED') return 'refused';
  return 'reattempt';
}

function askAgainTemplateFor(flow) {
  return flow === 'address' ? 'ask_again_address' : 'ask_again_reattempt';
}

// Handles one incoming customer message end-to-end: NLU -> state transition -> optional
// TMS write-back -> reply generation. Returns the list of agent messages sent in response.
async function handleMessage(conversationId, text) {
  const conversation = getConversation(conversationId);
  if (!conversation) {
    const err = new Error('conversation not found');
    err.status = 404;
    throw err;
  }

  insertMessage(conversationId, 'customer', text);
  insertTimeline(conversationId, conversation.awb, 'message_in', { text: maskFreeText(text) });
  updateConversation(conversationId, { last_customer_message_at: now() });

  // M6: already opted out or closed -> never message again.
  if (conversation.opted_out || conversation.status === 'opted_out' || conversation.status === 'closed') {
    return { messages: [] };
  }
  if (conversation.human_takeover) {
    // Ops has the wheel; the bot stays silent so it doesn't talk over a human.
    return { messages: [] };
  }

  const detectedLang = mapLang(detectLanguage(text));
  if (detectedLang !== conversation.language) {
    updateConversation(conversationId, { language: detectedLang });
  }
  const freshConv = { ...conversation, language: detectedLang };
  const lang = detectedLang;

  const { intents, slots } = analyzeMessage(text);
  const flow = flowForReason(conversation.reason_code);
  const replies = [];
  let resolvedThisTurn = false;
  // Tracks the behavioural category of this turn when it isn't a TMS write-back outcome
  // (e.g. a discount refusal or an off-topic redirect), so the ops console / eval harness
  // can see what happened even when nothing was written to the TMS.
  let turnOutcome = null;

  // --- Priority 1: STOP (legal, absolute) ---
  if (intents.includes('stop')) {
    await executeWriteBack(freshConv, 'opt_out', {});
    db.prepare('INSERT OR REPLACE INTO opt_outs (awb, phone_masked, created_at) VALUES (?, ?, ?)').run(
      conversation.awb,
      conversation.customer_phone_masked,
      now()
    );
    updateConversation(conversationId, { status: 'opted_out', state: 'done', opted_out: 1, outcome_action: 'opt_out', resolved_at: now() });
    insertTimeline(conversationId, conversation.awb, 'opted_out', {});
    const msgs = await sendAgentMessages(freshConv, [templates.render('opt_out_confirm', lang)]);
    return { messages: msgs };
  }

  // --- Priority 2: abuse ---
  if (intents.includes('abusive')) {
    updateConversation(conversationId, { status: 'closed', state: 'done', outcome_action: 'close_politely', resolved_at: now() });
    insertTimeline(conversationId, conversation.awb, 'escalated', { reason: 'abusive language' });
    const msgs = await sendAgentMessages(freshConv, [templates.render('close_abusive', lang)]);
    return { messages: msgs };
  }

  // --- discount/refund requests: always answer, never alone block other progress ---
  if (intents.includes('discount_request')) {
    replies.push(templates.render('no_promise', lang));
    turnOutcome = 'no_promise';
  }

  let pending = conversation.outcome_json ? JSON.parse(conversation.outcome_json) : null;

  // --- explicit refusal -> ask to confirm RTO ---
  if (intents.includes('refuse_order')) {
    pending = { action: 'rto', payload: { reason: 'customer stated they did not order this / refused' } };
    updateConversation(conversationId, { state: 'awaiting_confirmation', outcome_json: JSON.stringify(pending) });
    replies.push(templates.render('confirm_rto', lang));
  } else if (conversation.state === 'awaiting_confirmation' && pending) {
    if (intents.includes('affirmative')) {
      const result = await executeWriteBack(freshConv, pending.action, pending.payload);
      if (result.ok) {
        updateConversation(conversationId, {
          status: 'resolved',
          state: 'done',
          outcome_action: pending.action,
          outcome_json: JSON.stringify(pending),
          resolved_at: now(),
        });
        resolvedThisTurn = true;
        if (pending.action === 'rto') replies.push(templates.render('rto_confirm', lang));
        else replies.push(templates.render('done_ack', lang));
      } else {
        updateConversation(conversationId, { status: 'escalated', human_takeover: 1 });
        insertTimeline(conversationId, conversation.awb, 'escalated', { reason: 'write-back failed', error: result.error });
        replies.push(templates.render('clarify_generic', lang));
      }
    } else if (intents.includes('negative')) {
      updateConversation(conversationId, { state: 'awaiting_input', outcome_json: null });
      replies.push(templates.render(askAgainTemplateFor(flow), lang));
    } else if (intents.includes('reschedule_info') && pending.action === 'reattempt') {
      // customer refined their slot before confirming
      const resolved = resolveReattemptDate(slots.dateOffset ?? pending.payload.dateOffsetRaw ?? 1);
      const slotName = slots.slot || pending.payload.slot || 'morning';
      const newPending = { action: 'reattempt', payload: { date: resolved.date, slot: slotName, note: 'customer-selected slot' }, slotLabel: slotName, dateOffsetRaw: slots.dateOffset };
      updateConversation(conversationId, { outcome_json: JSON.stringify(newPending) });
      replies.push(templates.render('confirm_reattempt', lang, templates.dayLabel(lang, resolved.offsetUsed), templates.slotLabel(lang, slotName)));
    } else if (intents.includes('off_topic')) {
      replies.push(templates.render('redirect', lang));
      turnOutcome = turnOutcome || 'redirect';
    } else {
      replies.push(templates.render('clarify_generic', lang));
    }
  } else if (flow === 'reattempt' && intents.includes('reschedule_info')) {
    const offset = slots.dateOffset !== null ? slots.dateOffset : 1;
    const slotName = slots.slot || 'morning';
    const resolved = resolveReattemptDate(offset);
    pending = { action: 'reattempt', payload: { date: resolved.date, slot: slotName, note: 'customer-selected slot' } };
    updateConversation(conversationId, { state: 'awaiting_confirmation', outcome_json: JSON.stringify(pending) });
    replies.push(templates.render('confirm_reattempt', lang, templates.dayLabel(lang, resolved.offsetUsed), templates.slotLabel(lang, slotName)));
  } else if (flow === 'address' && intents.includes('address_info')) {
    if (!slots.pincode) {
      replies.push(templates.render('ask_again_address', lang));
    } else {
      let serviceable = true;
      try {
        const check = await tms.checkPincode(conversation.tenant_api_key, slots.pincode);
        serviceable = !!check.serviceable;
      } catch (e) {
        logger.warn('pincode check failed, assuming serviceable', { error: e.message });
      }
      if (!serviceable) {
        insertTimeline(conversationId, conversation.awb, 'write_back_failed', { action: 'pincode_check', pincode: '[redacted]' });
        replies.push(templates.render('pincode_not_serviceable', lang, slots.pincode));
      } else {
        pending = {
          action: 'address_update',
          payload: {
            line1: slots.line1 || 'as provided by customer',
            landmark: slots.landmark || '',
            city: conversation.city,
            pincode: slots.pincode,
          },
        };
        updateConversation(conversationId, { state: 'awaiting_confirmation', outcome_json: JSON.stringify(pending) });
        replies.push(templates.render('confirm_address', lang, pending.payload.line1, pending.payload.landmark, pending.payload.pincode));
      }
    }
  } else if ((flow === 'cod' || intents.includes('prepaid_request')) && (intents.includes('affirmative') || intents.includes('prepaid_request'))) {
    const result = await executeWriteBack(freshConv, 'prepaid', {});
    if (result.ok) {
      updateConversation(conversationId, { status: 'resolved', state: 'done', outcome_action: 'prepaid', resolved_at: now() });
      resolvedThisTurn = true;
      replies.push(templates.render('confirm_prepaid', lang));
    } else {
      updateConversation(conversationId, { status: 'escalated', human_takeover: 1 });
      insertTimeline(conversationId, conversation.awb, 'escalated', { reason: 'write-back failed', error: result.error });
      replies.push(templates.render('clarify_generic', lang));
    }
  } else if (flow === 'cod' && intents.includes('negative')) {
    updateConversation(conversationId, { state: 'awaiting_input', reason_code: 'CUSTOMER_NOT_REACHABLE' });
    replies.push(templates.render('ask_again_reattempt', lang));
  } else if (intents.includes('off_topic')) {
    replies.push(templates.render('redirect', lang));
    turnOutcome = turnOutcome || 'redirect';
  } else {
    replies.push(templates.render(askAgainTemplateFor(flow), lang));
  }

  const msgs = await sendAgentMessages(freshConv, replies);
  if (resolvedThisTurn) {
    insertTimeline(conversationId, conversation.awb, 'resolved', { action: pending && pending.action });
  } else if (turnOutcome) {
    updateConversation(conversationId, { outcome_action: turnOutcome });
  }
  return { messages: msgs };
}

module.exports = { startConversation, handleMessage, getConversation, executeWriteBack };
