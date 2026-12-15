export interface RateLimitConfig {
  /** Kunci unik bucket (mis. `ocr:ip:1.2.3.4` atau `ocr:room:uuid`) */
  key: string;
  /** Maksimal request dalam satu jendela waktu */
  limit: number;
  /** Durasi jendela waktu dalam milidetik */
  windowMs: number;
  /** Timestamp opsional untuk pengujian deterministik */
  nowMs?: number;
}

export type RateLimitDecision =
  | {
      allowed: true;
      remaining: number;
      retryAfterSeconds: 0;
    }
  | {
      allowed: false;
      remaining: 0;
      retryAfterSeconds: number;
    };

interface BucketState {
  timestamps: number[];
  expiresAt: number;
}

const MAX_TRACKED_BUCKETS = 4_000;
const bucketStore = new Map<string, BucketState>();

function pruneBuckets(now: number): void {
  if (bucketStore.size < 1_000) {
    return;
  }

  for (const [key, state] of bucketStore) {
    if (state.expiresAt <= now) {
      bucketStore.delete(key);
    }
  }

  if (bucketStore.size > MAX_TRACKED_BUCKETS) {
    const excess = bucketStore.size - MAX_TRACKED_BUCKETS;
    let removed = 0;
    for (const key of bucketStore.keys()) {
      bucketStore.delete(key);
      removed += 1;
      if (removed >= excess) {
        break;
      }
    }
  }
}

/**
 * Sliding-window in-memory rate limiter untuk melindungi endpoint server dan Server Actions.
 */
export function consumeRateLimit(config: RateLimitConfig): RateLimitDecision {
  const now = config.nowMs ?? Date.now();
  pruneBuckets(now);

  const windowStart = now - config.windowMs;
  const existing = bucketStore.get(config.key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];

  if (recent.length >= config.limit) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldestInWindow + config.windowMs - now);
    bucketStore.set(config.key, {
      timestamps: recent,
      expiresAt: now + config.windowMs,
    });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  recent.push(now);
  bucketStore.set(config.key, {
    timestamps: recent,
    expiresAt: now + config.windowMs,
  });

  return {
    allowed: true,
    remaining: Math.max(0, config.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Mengambil alamat IP client dari header proxy standar Vercel / reverse proxy.
 */
export function extractClientIp(headers: Pick<Headers, "get"> | null | undefined): string {
  if (!headers) {
    return "unknown";
  }

  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-forwarded-for"),
    headers.get("x-real-ip"),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  return "unknown";
}

/** Khusus keperluan reset state di unit test. */
export function resetRateLimitStoreForTests(): void {
  bucketStore.clear();
}
