// Token-bucket limiter: N requests per rolling 60s window, per key (per tenant API key).
// Keeps us under the TMS's 30 req/min/key limit even before it has to answer us with a 429.

class KeyedRateLimiter {
  constructor(limitPerMinute) {
    this.limit = limitPerMinute;
    this.windows = new Map(); // key -> array of timestamps (ms)
  }

  _prune(key, now) {
    const arr = this.windows.get(key) || [];
    const fresh = arr.filter((t) => now - t < 60_000);
    this.windows.set(key, fresh);
    return fresh;
  }

  // Resolves once it is safe to send one more request for `key`; may wait.
  async acquire(key) {
    for (;;) {
      const now = Date.now();
      const fresh = this._prune(key, now);
      if (fresh.length < this.limit) {
        fresh.push(now);
        this.windows.set(key, fresh);
        return;
      }
      const oldest = fresh[0];
      const waitMs = 60_000 - (now - oldest) + 25;
      await new Promise((r) => setTimeout(r, Math.max(waitMs, 25)));
    }
  }
}

module.exports = { KeyedRateLimiter };
