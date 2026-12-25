interface Bucket {
  hits: number[];
}

const buckets = new Map<string, Bucket>();

// Clean up stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets.entries()) {
    const alive = bucket.hits.filter((t) => now - t < 15 * 60 * 1000);
    if (alive.length === 0) buckets.delete(key);
    else bucket.hits = alive;
  }
}, 5 * 60 * 1000).unref();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const bucket = buckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  if (bucket.hits.length >= maxRequests) {
    const oldest = bucket.hits[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { allowed: true, remaining: Math.max(0, maxRequests - bucket.hits.length), retryAfterSeconds: 0 };
}
