export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const MAX_RATE_KEYS = 500;
const MAX_CACHE_ENTRIES = 150;

const g = globalThis as typeof globalThis & {
  __ecoRateBuckets?: Map<string, number[]>;
  __ecoResponseCache?: Map<string, CacheEntry>;
};

const rateBuckets = (g.__ecoRateBuckets ??= new Map<string, number[]>());
const responseCache = (g.__ecoResponseCache ??= new Map<string, CacheEntry>());

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function checkRateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const ip = getClientIp(req);
  const key = `${bucket}:${ip}`;
  const cutoff = now - windowMs;

  if (rateBuckets.size > MAX_RATE_KEYS) {
    for (const [k, stamps] of Array.from(rateBuckets.entries())) {
      const active = stamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        rateBuckets.delete(k);
      } else {
        rateBuckets.set(k, active);
      }
    }
    if (rateBuckets.size > MAX_RATE_KEYS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
  }

  const recent = (rateBuckets.get(key) ?? []).filter((t) => t > cutoff);
  if (recent.length >= limit) {
    const retryAfterMs = Math.max(1000, windowMs - (now - recent[0]));
    rateBuckets.set(key, recent);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSec: 0,
  };
}

export function buildRateLimitHeaders(rl: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rl.limit),
    "X-RateLimit-Remaining": String(rl.remaining),
  };
  if (!rl.allowed) {
    headers["Retry-After"] = String(rl.retryAfterSec);
  }
  return headers;
}

export function buildRateLimitBody(rl: RateLimitResult, label: "chat" | "EcoScan") {
  const msg = `Too many requests to ${label} right now. Please wait ${rl.retryAfterSec} second${rl.retryAfterSec === 1 ? "" : "s"} and try again.`;
  return {
    error: msg,
    is_known: false,
    is_error: true,
    answer: msg,
    recommendations: [],
    sdg_tags: [],
    sources: [],
  };
}

export function buildChatCacheKey(
  concernMode: "auto" | "manual",
  concern: string,
  query: string
): string {
  const normQuery = query.toLowerCase().replace(/\s+/g, " ").trim();
  return `chat:${concernMode}:${concern}:${normQuery}`;
}

export function getCachedJson<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedJson<T>(key: string, value: T, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES && !responseCache.has(key)) {
    const now = Date.now();
    for (const [k, v] of Array.from(responseCache.entries())) {
      if (now > v.expiresAt) responseCache.delete(k);
    }
    if (responseCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}