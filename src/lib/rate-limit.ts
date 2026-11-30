interface Bucket {
  count: number;
  resetAt: number;
}

const globalForRate = globalThis as unknown as {
  rateBuckets?: Map<string, Bucket>;
};

const buckets = globalForRate.rateBuckets ?? new Map<string, Bucket>();
if (!globalForRate.rateBuckets) {
  globalForRate.rateBuckets = buckets;
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || now > existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}
