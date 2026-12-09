function createRateLimiter({ maxRequests = 40, windowMs = 5 * 60_000, maxBuckets = 5000 } = {}) {
  const buckets = new Map();
  return function isLimited(key, now = Date.now()) {
    if (!key) return false;
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      if (buckets.size >= maxBuckets) {
        for (const [k, v] of buckets) {
          if (v.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size >= maxBuckets) {
          const oldest = buckets.keys().next().value;
          if (oldest !== undefined) buckets.delete(oldest);
        }
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    return entry.count > maxRequests;
  };
}

function clientIp(req) {
  const forwarded = typeof req.headers?.['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : '';
  return forwarded || req.socket?.remoteAddress || '';
}

module.exports = { clientIp, createRateLimiter };
