require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  tmsBaseUrl: process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net',
  tmsRateLimitPerMinute: parseInt(process.env.TMS_RATE_LIMIT_PER_MIN || '30', 10),
  enableEvalHooks: process.env.ENABLE_EVAL_HOOKS === 'true',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  dbPath: process.env.DB_PATH || require('path').join(__dirname, '..', '..', 'data', 'app.db'),
  reminderDelayMs: parseInt(process.env.REMINDER_DELAY_MS || String(10 * 60 * 1000), 10), // default 10 min
  reminderScanIntervalMs: parseInt(process.env.REMINDER_SCAN_INTERVAL_MS || String(60 * 1000), 10),
  pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || String(60 * 1000), 10),
  pollEnabled: process.env.POLL_ENABLED !== 'false',
  defaultTenantApiKey: process.env.TMS_API_KEY || '',
  costPerLlmCallInrPaise: parseInt(process.env.COST_PER_LLM_CALL_PAISE || '20', 10), // heuristic cost model when LLM used
  staticCostPerConversationPaise: parseInt(process.env.STATIC_COST_PER_CONVERSATION_PAISE || '5', 10),
};

module.exports = config;
