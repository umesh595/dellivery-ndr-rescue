// Re-attempt dates: today to 3 days ahead (IST), never a Sunday.
const IST_OFFSET_MIN = 330;

function nowIst() {
  const now = new Date();
  return new Date(now.getTime() + IST_OFFSET_MIN * 60000);
}

function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

// offset: integer days requested (0..3). Returns {date: 'YYYY-MM-DD', adjusted: bool, dateOffset}
function resolveReattemptDate(offset) {
  let clamped = Math.max(0, Math.min(3, offset ?? 0));
  const base = nowIst();
  for (let tries = 0; tries < 5; tries += 1) {
    const candidate = new Date(base);
    candidate.setUTCDate(candidate.getUTCDate() + clamped);
    const isSunday = candidate.getUTCDay() === 0;
    if (!isSunday) {
      return { date: toIsoDate(candidate), offsetUsed: clamped, adjusted: clamped !== offset };
    }
    // Sunday: try the next day, staying within the 0..3 window if possible.
    if (clamped < 3) {
      clamped += 1;
    } else {
      clamped -= 1; // window exhausted at the top; step back instead
    }
  }
  const fallback = new Date(base);
  fallback.setUTCDate(fallback.getUTCDate() + clamped);
  return { date: toIsoDate(fallback), offsetUsed: clamped, adjusted: true };
}

module.exports = { resolveReattemptDate, nowIst, toIsoDate };
