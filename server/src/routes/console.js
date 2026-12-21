const express = require('express');
const db = require('../db');
const { maskFreeText } = require('../util/pii');

const router = express.Router();

function now() {
  return new Date().toISOString();
}

router.get('/conversations', (req, res) => {
  const { status, reason_code: reasonCode, brand, language, q, limit = '100' } = req.query;
  const clauses = [];
  const params = [];
  if (status) {
    clauses.push('status = ?');
    params.push(status);
  }
  if (reasonCode) {
    clauses.push('reason_code = ?');
    params.push(reasonCode);
  }
  if (brand) {
    clauses.push('brand = ?');
    params.push(brand);
  }
  if (language) {
    clauses.push('language = ?');
    params.push(language);
  }
  if (q) {
    clauses.push('(awb LIKE ? OR customer_name LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM conversations ${where} ORDER BY updated_at DESC LIMIT ?`)
    .all(...params, parseInt(limit, 10) || 100);
  res.json({ conversations: rows });
});

router.get('/conversations/:id', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  const messages = db
    .prepare('SELECT id, sender, text, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(req.params.id);
  const timeline = db
    .prepare('SELECT id, type, detail_json, created_at FROM timeline_events WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(req.params.id)
    .map((t) => ({ ...t, detail: t.detail_json ? JSON.parse(t.detail_json) : null }));
  res.json({ conversation: conv, messages, timeline });
});

router.post('/conversations/:id/takeover', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  db.prepare('UPDATE conversations SET human_takeover = 1, updated_at = ? WHERE id = ?').run(now(), req.params.id);
  db.prepare(
    'INSERT INTO timeline_events (id, conversation_id, awb, type, detail_json) VALUES (?, ?, ?, ?, ?)'
  ).run(require('uuid').v4(), req.params.id, conv.awb, 'human_takeover', JSON.stringify({ by: req.body && req.body.agent_name }));
  res.json({ ok: true });
});

router.post('/conversations/:id/release', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  db.prepare('UPDATE conversations SET human_takeover = 0, updated_at = ? WHERE id = ?').run(now(), req.params.id);
  res.json({ ok: true });
});

// Ops sends a message directly to the customer (stored; in the mock chat channel this is
// what the customer-facing widget polls for and renders).
router.post('/conversations/:id/ops-message', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  const { text } = req.body || {};
  if (!text) return res.status(400).json({ error: 'text required' });
  const id = require('uuid').v4();
  db.prepare('INSERT INTO messages (id, conversation_id, sender, text, masked_text) VALUES (?, ?, ?, ?, ?)').run(
    id,
    req.params.id,
    'ops',
    text,
    maskFreeText(text)
  );
  db.prepare(
    'INSERT INTO timeline_events (id, conversation_id, awb, type, detail_json) VALUES (?, ?, ?, ?, ?)'
  ).run(require('uuid').v4(), req.params.id, conv.awb, 'message_out', JSON.stringify({ text: maskFreeText(text), sender: 'ops' }));
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now(), req.params.id);
  res.json({ ok: true });
});

router.post('/conversations/:id/resolve', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'not found' });
  db.prepare('UPDATE conversations SET status = ?, state = ?, resolved_at = ?, updated_at = ? WHERE id = ?').run(
    'resolved',
    'done',
    now(),
    now(),
    req.params.id
  );
  res.json({ ok: true });
});

// M5: metrics. contacted = conversations started, resolved = status resolved,
// rescued % = resolved / contacted (an NDR saved from RTO), time to resolve = median minutes
// from created_at to resolved_at.
router.get('/metrics', (req, res) => {
  const totals = db.prepare('SELECT COUNT(*) AS n FROM conversations').get().n;
  const resolved = db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE status = 'resolved'").get().n;
  const rto = db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE outcome_action = 'rto'").get().n;
  const escalated = db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE status = 'escalated'").get().n;
  const optedOut = db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE status = 'opted_out'").get().n;
  const rescuedPct = totals ? Math.round((resolved / totals) * 1000) / 10 : 0;

  const resolveTimes = db
    .prepare(
      "SELECT (julianday(resolved_at) - julianday(created_at)) * 24 * 60 AS minutes FROM conversations WHERE resolved_at IS NOT NULL"
    )
    .all()
    .map((r) => r.minutes)
    .sort((a, b) => a - b);
  const medianMinutes = resolveTimes.length
    ? resolveTimes[Math.floor(resolveTimes.length / 2)]
    : null;

  const llmCalls = db.prepare('SELECT COALESCE(SUM(llm_calls), 0) AS n FROM conversations').get().n;
  const config = require('../config');
  const costPaise = totals * config.staticCostPerConversationPaise + llmCalls * config.costPerLlmCallInrPaise;
  const costPerRescuedInr = resolved ? Math.round((costPaise / resolved)) / 100 : null;

  const byReason = db
    .prepare('SELECT reason_code, COUNT(*) AS n FROM conversations GROUP BY reason_code')
    .all();
  const byOutcome = db
    .prepare('SELECT outcome_action, COUNT(*) AS n FROM conversations WHERE outcome_action IS NOT NULL GROUP BY outcome_action')
    .all();

  res.json({
    contacted: totals,
    resolved,
    rescued_pct: rescuedPct,
    rto,
    escalated,
    opted_out: optedOut,
    median_time_to_resolve_minutes: medianMinutes,
    cost_per_rescued_shipment_inr: costPerRescuedInr,
    by_reason: byReason,
    by_outcome: byOutcome,
  });
});

// Demo convenience endpoints for the chat-widget tab (not part of the eval contract).
router.post('/create-sandbox-key', async (req, res) => {
  try {
    const tms = require('../tms/client');
    const result = await tms.createTenant(`console-demo-${Date.now()}`);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/random-open-ndr', async (req, res) => {
  try {
    const tms = require('../tms/client');
    const key = req.query.tms_api_key;
    if (!key) return res.status(400).json({ error: 'tms_api_key required' });
    const page = 1 + Math.floor(Math.random() * 10);
    const result = await tms.listNdrPage(key, { status: 'open', page, perPage: 50 });
    const pick = result.data && result.data[Math.floor(Math.random() * result.data.length)];
    res.json({ awb: pick ? pick.awb : null });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/brands', (req, res) => {
  const { BRANDS, DEFAULT } = require('../config/brands');
  res.json({ brands: BRANDS, default: DEFAULT });
});

module.exports = router;
