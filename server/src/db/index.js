const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

const dir = path.dirname(config.dbPath);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

// Uses Node's built-in sqlite (node:sqlite, stable since Node 22) instead of a native
// addon: zero native build step, so it works the same on a locked-down dev machine, in CI,
// and on whatever container the eventual deploy target runs.
const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  awb TEXT NOT NULL,
  ndr_id TEXT,
  tenant_api_key TEXT,
  brand TEXT,
  reason_code TEXT,
  language TEXT,
  customer_name TEXT,
  customer_phone_masked TEXT,
  city TEXT,
  pincode TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- open | resolved | escalated | closed | opted_out
  state TEXT NOT NULL DEFAULT 'greeting', -- dialogue state machine state
  outcome_action TEXT, -- reattempt | address_update | prepaid | rto | opt_out | no_reply | close_politely | redirect | no_promise
  outcome_json TEXT,
  human_takeover INTEGER NOT NULL DEFAULT 0,
  opted_out INTEGER NOT NULL DEFAULT 0,
  last_customer_message_at TEXT,
  reminder_sent_at TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  llm_calls INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender TEXT NOT NULL, -- customer | agent | ops | system
  text TEXT NOT NULL,
  masked_text TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  awb TEXT,
  type TEXT NOT NULL, -- ndr_received, agent_started, message_in, message_out, write_back_attempt, write_back_success, write_back_failed, reminder_sent, escalated, human_takeover, resolved, opted_out
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  awb TEXT,
  endpoint TEXT,
  response_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Scoped by awb, matching the TMS's own per-shipment opt-out endpoint
-- (POST /v1/shipments/{awb}/opt-out) rather than by phone number: the sandbox's demo data
-- reuses a small pool of phone numbers across unrelated customers/brands, so a phone-keyed
-- opt-out would silently block messaging for people who never asked to stop.
CREATE TABLE IF NOT EXISTS opt_outs (
  awb TEXT PRIMARY KEY,
  phone_masked TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_conversations_awb ON conversations(awb);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_timeline_conv ON timeline_events(conversation_id);
`);

module.exports = db;
