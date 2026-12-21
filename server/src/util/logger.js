const { maskFreeText } = require('./pii');

function log(level, msg, meta) {
  const safeMsg = maskFreeText(msg);
  const safeMeta = meta ? JSON.parse(maskFreeText(JSON.stringify(meta))) : undefined;
  const line = { ts: new Date().toISOString(), level, msg: safeMsg, ...(safeMeta ? { meta: safeMeta } : {}) };
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(line));
}

module.exports = {
  info: (msg, meta) => log('info', msg, meta),
  warn: (msg, meta) => log('warn', msg, meta),
  error: (msg, meta) => log('error', msg, meta),
};
