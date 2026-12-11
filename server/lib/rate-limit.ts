export interface RateLimitOptions {
  windowMs: number;
  max: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Restwartezeit bis zum nächsten Freischalter (ms), 0 wenn erlaubt. */
  retryAfterMs: number;
}

/**
 * Einfacher In-Memory-Sliding-Window-Limiter (eine Server-Instanz,
 * single-user – kein Redis nötig). Keys sind z. B. `login:<ip>`.
 */
export function createRateLimiter(opts: RateLimitOptions) {
  const hits = new Map<string, number[]>();

  return {
    check(key: string, now: Date = new Date()): RateLimitResult {
      const t = now.getTime();
      const cutoff = t - opts.windowMs;

      // Memory-Schutz: abgelaufene Keys gelegentlich entsorgen
      if (hits.size > 500) {
        for (const [k, times] of hits) {
          if (times.length === 0 || times[times.length - 1] < cutoff) hits.delete(k);
        }
      }

      const times = (hits.get(key) ?? []).filter((x) => x > cutoff);
      if (times.length >= opts.max) {
        hits.set(key, times);
        return { allowed: false, retryAfterMs: times[0] + opts.windowMs - t };
      }
      times.push(t);
      hits.set(key, times);
      return { allowed: true, retryAfterMs: 0 };
    },
  };
}