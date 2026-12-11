import { describe, it, expect } from 'vitest';
import { createRateLimiter } from './rate-limit.js';

const t0 = new Date('2026-12-11T10:00:00.000Z');

describe('createRateLimiter', () => {
  it('lässt genau max. Treffer pro Fenster durch, dann Block mit Retry-After', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    const blocked = limiter.check('1.2.3.4', t0);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
  });

  it('verschiedene Keys werden getrennt gezählt', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    expect(limiter.check('a', t0).allowed).toBe(true);
    expect(limiter.check('a', t0).allowed).toBe(false);
    expect(limiter.check('b', t0).allowed).toBe(true);
  });

  it('das Fenster gleitet: nach windowMs ist der Key wieder frei', () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
    limiter.check('ip', t0);
    limiter.check('ip', t0);
    expect(limiter.check('ip', t0).allowed).toBe(false);
    expect(limiter.check('ip', new Date(t0.getTime() + 1001)).allowed).toBe(true);
  });
});