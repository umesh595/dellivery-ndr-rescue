const path = require('path');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const logger = require('./util/logger');
require('./db'); // init schema on boot

const evalRoutes = require('./routes/eval');
const consoleRoutes = require('./routes/console');
const chatRoutes = require('./routes/chat');
const webhookRoutes = require('./routes/webhook');
const { startReminderLoop } = require('./agent/reminder');
const { startPoller } = require('./tms/poller');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/healthz', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.use('/api/eval', evalRoutes);
app.use('/api/console', consoleRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/webhooks', webhookRoutes);

// Ops console + customer chat widget (static SPA)
app.use(express.static(path.join(__dirname, '..', '..', 'web', 'public')));

app.use((err, req, res, next) => {
  logger.error('unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'internal error' });
});

app.listen(config.port, () => {
  logger.info(`server listening on :${config.port}`, { evalHooks: config.enableEvalHooks });
  startReminderLoop();
  startPoller();
});
