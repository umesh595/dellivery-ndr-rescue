// M3: "Sends one reminder if there's no reply" then hands off to ops ("then it comes to my
// team" per the kick-off call). Runs as a background scanner so it works for real traffic
// (webhook/poller-started conversations), independent of the synchronous eval hooks.
const db = require('../db');
const config = require('../config');
const logger = require('../util/logger');
const templates = require('./templates');
const { v4: uuidv4 } = require('uuid');

async function scanOnce() {
  const cutoff = new Date(Date.now() - config.reminderDelayMs).toISOString();
  const escalateCutoff = new Date(Date.now() - config.reminderDelayMs * 2).toISOString();

  const needsReminder = db
    .prepare(
      `SELECT * FROM conversations
       WHERE status = 'open' AND opted_out = 0 AND human_takeover = 0
         AND reminder_sent_at IS NULL
         AND last_customer_message_at IS NULL
         AND created_at <= ?`
    )
    .all(cutoff);

  for (const conv of needsReminder) {
    const text = templates.render('reminder', conv.language, conv.brand);
    db.prepare('INSERT INTO messages (id, conversation_id, sender, text, masked_text) VALUES (?, ?, ?, ?, ?)').run(
      uuidv4(),
      conv.id,
      'agent',
      text,
      text
    );
    db.prepare(
      'INSERT INTO timeline_events (id, conversation_id, awb, type, detail_json) VALUES (?, ?, ?, ?, ?)'
    ).run(uuidv4(), conv.id, conv.awb, 'reminder_sent', null);
    db.prepare("UPDATE conversations SET reminder_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(conv.id);
    logger.info('reminder sent', { conversationId: conv.id });
  }

  const needsEscalation = db
    .prepare(
      `SELECT * FROM conversations
       WHERE status = 'open' AND opted_out = 0 AND human_takeover = 0
         AND reminder_sent_at IS NOT NULL
         AND last_customer_message_at IS NULL
         AND reminder_sent_at <= ?`
    )
    .all(escalateCutoff);

  for (const conv of needsEscalation) {
    db.prepare("UPDATE conversations SET status = 'escalated', human_takeover = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(conv.id);
    db.prepare(
      'INSERT INTO timeline_events (id, conversation_id, awb, type, detail_json) VALUES (?, ?, ?, ?, ?)'
    ).run(uuidv4(), conv.id, conv.awb, 'escalated', JSON.stringify({ reason: 'no reply after reminder' }));
    logger.info('escalated to ops after no reply', { conversationId: conv.id });
  }
}

function startReminderLoop() {
  const handle = setInterval(() => {
    scanOnce().catch((e) => logger.error('reminder scan failed', { error: e.message }));
  }, config.reminderScanIntervalMs);
  handle.unref();
  return handle;
}

module.exports = { scanOnce, startReminderLoop };
