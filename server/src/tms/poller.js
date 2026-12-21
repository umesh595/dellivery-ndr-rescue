// M2 architecture: "NDR events from the TMS (webhook or polling) -> agent orchestrator".
// The webhook drops events sometimes (per the kick-off call), so we poll as the source of
// truth and treat the webhook purely as a low-latency nudge.
const db = require('../db');
const config = require('../config');
const logger = require('../util/logger');
const tms = require('./client');
const { startConversation } = require('../agent/conversation');

let polling = false;

async function pollOnce(apiKey) {
  if (!apiKey || polling) return;
  polling = true;
  try {
    const events = await tms.listAllOpenNdr(apiKey, { maxPages: 10 });
    for (const ndr of events) {
      const existing = db.prepare('SELECT id FROM conversations WHERE awb = ?').get(ndr.awb);
      if (existing) continue;
      try {
        await startConversation({ awb: ndr.awb, tmsApiKey: apiKey });
        logger.info('auto-started conversation from poll', { awb: ndr.awb });
      } catch (e) {
        logger.warn('failed to auto-start conversation', { awb: ndr.awb, error: e.message });
      }
    }
  } catch (e) {
    logger.error('NDR poll failed', { error: e.message });
  } finally {
    polling = false;
  }
}

function startPoller() {
  if (!config.pollEnabled || !config.defaultTenantApiKey) {
    logger.info('poller disabled (no POLL_ENABLED/TMS_API_KEY set)');
    return null;
  }
  const handle = setInterval(() => pollOnce(config.defaultTenantApiKey), config.pollIntervalMs);
  handle.unref();
  pollOnce(config.defaultTenantApiKey);
  return handle;
}

module.exports = { startPoller, pollOnce };
