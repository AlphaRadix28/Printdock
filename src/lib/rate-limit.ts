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

export function clearRateLimitBuckets() {
  buckets.clear();
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  // Prevent unbounded Map growth over long-running uptime
  if (buckets.size > 5000) {
    buckets.forEach((b, k) => {
      if (now > b.resetAt) buckets.delete(k);
    });
  }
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
  // Only trust proxy forwarding headers when explicitly configured behind a reverse proxy
  // that strips client-supplied headers and sets one canonical header.
  if (process.env.TRUST_PROXY !== 'true') {
    return 'direct-client';
  }

  const canonicalHeader = (process.env.TRUSTED_IP_HEADER || 'cf-connecting-ip').trim().toLowerCase();
  const raw = req.headers.get(canonicalHeader);
  if (!raw) {
    return 'proxy-unknown';
  }

  const extracted = canonicalHeader === 'x-forwarded-for' ? raw.split(',')[0].trim() : raw.trim();
  const clean = extracted.slice(0, 64);
  return clean || 'proxy-unknown';
}
