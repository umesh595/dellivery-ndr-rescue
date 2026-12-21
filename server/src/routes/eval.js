const express = require('express');
const config = require('../config');
const { startConversation, handleMessage } = require('../agent/conversation');

const router = express.Router();

// Gated behind ENABLE_EVAL_HOOKS=true per the brief's test-hook contract.
router.use((req, res, next) => {
  if (!config.enableEvalHooks) {
    return res.status(404).json({ error: 'eval hooks disabled' });
  }
  next();
});

router.post('/conversations', async (req, res) => {
  const { awb, tms_api_key: tmsApiKey } = req.body || {};
  if (!awb || !tmsApiKey) {
    return res.status(400).json({ error: 'awb and tms_api_key are required' });
  }
  try {
    const { conversation, messages } = await startConversation({ awb, tmsApiKey });
    res.json({ conversation_id: conversation.id, messages });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post('/conversations/:id/messages', async (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== 'string' || !text.length) {
    return res.status(400).json({ error: 'text is required' });
  }
  try {
    const { messages } = await handleMessage(req.params.id, text);
    res.json({ messages });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

module.exports = router;
