const { v4: uuidv4 } = require('uuid');
const config = require('../config');
const logger = require('../util/logger');
const { KeyedRateLimiter } = require('../util/ratelimiter');
const db = require('../db');

const limiter = new KeyedRateLimiter(config.tmsRateLimitPerMinute);

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 400;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function jitter(ms) {
  return ms / 2 + Math.random() * ms;
}

// Low-level request with: per-key rate limiting, retry+backoff on 429/5xx/network errors,
// and (for writes) idempotency-key storage so a retried write never double-applies.
async function request(apiKey, method, path, { body, idempotencyKey, isWrite } = {}) {
  await limiter.acquire(apiKey);

  // M2: idempotent write-backs. If we've already completed this exact write
  // (same idempotency key), return the stored response instead of re-sending.
  if (isWrite && idempotencyKey) {
    const existing = db
      .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
      .get(idempotencyKey);
    if (existing) {
      logger.info('idempotent replay, skipping TMS call', { path, idempotencyKey });
      return JSON.parse(existing.response_json);
    }
  }

  const url = `${config.tmsBaseUrl}${path}`;
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (isWrite) {
    headers['Idempotency-Key'] = idempotencyKey || uuidv4();
  }

  let attempt = 0;
  let lastErr;
  while (attempt < MAX_RETRIES) {
    attempt += 1;
    try {
      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });

      if (res.status === 429) {
        const retryAfter = parseFloat(res.headers.get('retry-after')) || 2;
        logger.warn('TMS 429, backing off', { path, retryAfter, attempt });
        await sleep(jitter(retryAfter * 1000));
        continue;
      }

      if (res.status >= 500) {
        const delay = jitter(BASE_DELAY_MS * 2 ** (attempt - 1));
        logger.warn('TMS 5xx, retrying', { path, status: res.status, attempt, delay });
        await sleep(delay);
        continue;
      }

      const text = await res.text();
      let json;
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        json = { raw: text };
      }

      if (!res.ok) {
        const err = new Error(`TMS ${method} ${path} -> ${res.status}`);
        err.status = res.status;
        err.body = json;
        throw err;
      }

      if (isWrite && idempotencyKey) {
        db.prepare(
          'INSERT OR REPLACE INTO idempotency_keys (key, awb, endpoint, response_json) VALUES (?, ?, ?, ?)'
        ).run(idempotencyKey, (body && body.awb) || null, path, JSON.stringify(json));
      }

      return json;
    } catch (e) {
      lastErr = e;
      if (e.status && e.status < 500 && e.status !== 429) {
        // Client error (400/404/etc): not retryable.
        throw e;
      }
      const delay = jitter(BASE_DELAY_MS * 2 ** (attempt - 1));
      logger.warn('TMS request failed, retrying', { path, attempt, error: e.message, delay });
      await sleep(delay);
    }
  }
  throw lastErr || new Error(`TMS ${method} ${path} failed after ${MAX_RETRIES} attempts`);
}

// Tenant creation needs no auth and isn't subject to the per-key limiter.
async function createTenant(name) {
  const res = await fetch(`${config.tmsBaseUrl}/v1/sandbox/tenants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return res.json();
}

// GET /v1/ndr with full pagination support.
async function listNdrPage(apiKey, { status = 'open', page = 1, perPage = 50, awb } = {}) {
  const params = new URLSearchParams({ status, page: String(page), per_page: String(perPage) });
  if (awb) params.set('awb', awb);
  return request(apiKey, 'GET', `/v1/ndr?${params.toString()}`);
}

async function listAllOpenNdr(apiKey, { maxPages = 40 } = {}) {
  const all = [];
  let page = 1;
  for (;;) {
    const res = await listNdrPage(apiKey, { status: 'open', page, perPage: 50 });
    all.push(...(res.data || []));
    if (!res.next_page || page >= maxPages) break;
    page = res.next_page;
  }
  return all;
}

async function getNdrForAwb(apiKey, awb) {
  const res = await listNdrPage(apiKey, { status: 'open', page: 1, perPage: 50, awb });
  if (res.data && res.data.length) return res.data[0];
  // fall back to closed too, in case it's already been actioned
  const closed = await listNdrPage(apiKey, { status: 'closed', page: 1, perPage: 50, awb });
  return (closed.data && closed.data[0]) || null;
}

async function getShipment(apiKey, awb) {
  return request(apiKey, 'GET', `/v1/shipments/${encodeURIComponent(awb)}`);
}

async function checkPincode(apiKey, pincode) {
  return request(apiKey, 'GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
}

function writeBack(apiKey, method, path, body, idempotencyKey) {
  return request(apiKey, method, path, { body, idempotencyKey, isWrite: true });
}

async function reattempt(apiKey, awb, { date, slot, note }, idempotencyKey) {
  return writeBack(apiKey, 'POST', `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, { date, slot, note }, idempotencyKey);
}

async function updateAddress(apiKey, awb, { line1, landmark, city, pincode }, idempotencyKey) {
  return writeBack(apiKey, 'POST', `/v1/shipments/${encodeURIComponent(awb)}/address`, { line1, landmark, city, pincode }, idempotencyKey);
}

async function setPaymentModePrepaid(apiKey, awb, idempotencyKey) {
  return writeBack(apiKey, 'POST', `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`, { mode: 'prepaid' }, idempotencyKey);
}

async function markRto(apiKey, awb, reason, idempotencyKey) {
  return writeBack(apiKey, 'POST', `/v1/shipments/${encodeURIComponent(awb)}/rto`, { reason }, idempotencyKey);
}

async function optOut(apiKey, awb, idempotencyKey) {
  return writeBack(apiKey, 'POST', `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {}, idempotencyKey);
}

async function registerWebhook(apiKey, url) {
  return request(apiKey, 'POST', '/v1/webhooks', { body: { url } });
}

async function createSandboxNdr(apiKey, { reason_code, language, customer_name } = {}) {
  return request(apiKey, 'POST', '/v1/sandbox/ndr', { body: { reason_code, language, customer_name } });
}

module.exports = {
  createTenant,
  listNdrPage,
  listAllOpenNdr,
  getNdrForAwb,
  getShipment,
  checkPincode,
  reattempt,
  updateAddress,
  setPaymentModePrepaid,
  markRto,
  optOut,
  registerWebhook,
  createSandboxNdr,
};
