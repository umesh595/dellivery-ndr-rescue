const express = require('express');
const db = require('../db');
const { startConversation, handleMessage } = require('../agent/conversation');

const router = express.Router();

// Customer-facing WhatsApp-style chat channel (the "web chat you build" from the brief's
// architecture). Mirrors the eval hooks' semantics but is the channel the ops-console /
// public chat widget actually talks to for a live demo.

router.post('/start', async (req, res) => {
  const { awb, tms_api_key: tmsApiKey } = req.body || {};
  if (!awb || !tmsApiKey) return res.status(400).json({ error: 'awb and tms_api_key are required' });
  try {
    const { conversation, messages } = await startConversation({ awb, tmsApiKey });
    res.json({ conversation_id: conversation.id, messages });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post('/:id/messages', async (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== 'string' || !text.length) return res.status(400).json({ error: 'text is required' });
  try {
    const { messages } = await handleMessage(req.params.id, text);
    res.json({ messages });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

// Polling endpoint so the chat widget can pick up ops-console takeover messages too.
router.get('/:id/messages', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  const since = req.query.since || '1970-01-01';
  const messages = db
    .prepare('SELECT id, sender, text, created_at FROM messages WHERE conversation_id = ? AND created_at > ? ORDER BY created_at ASC')
    .all(req.params.id, since);
  res.json({ conversation: conv, messages });
});

module.exports = router;
