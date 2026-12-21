const express = require('express');
const config = require('../config');
const logger = require('../util/logger');
const { startConversation } = require('../agent/conversation');
const db = require('../db');

const router = express.Router();

// Receives ndr.created push events. We still rely on the poller as the source of truth
// (the webhook is known to drop events), but handling it lets us react within seconds
// when it does arrive, instead of waiting for the next poll tick.
router.post('/ndr', async (req, res) => {
  res.status(202).json({ ok: true }); // ack immediately; TMS shouldn't wait on us
  const event = req.body || {};
  const awb = event.awb || (event.data && event.data.awb);
  if (!awb || !config.defaultTenantApiKey) return;
  const existing = db.prepare('SELECT id FROM conversations WHERE awb = ?').get(awb);
  if (existing) return;
  try {
    await startConversation({ awb, tmsApiKey: config.defaultTenantApiKey });
    logger.info('auto-started conversation from webhook', { awb });
  } catch (e) {
    logger.warn('webhook-triggered conversation start failed', { awb, error: e.message });
  }
});

module.exports = router;
