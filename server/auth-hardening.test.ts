import { describe, it, expect } from 'vitest';
import { buildApp } from './app.js';
import { withTempDb } from './test-utils.js';
import { AUTH_RATE_LIMIT } from './routes/auth.js';

describe('Login/Registrierungs-Härtung', () => {
  it('IP-Rate-Limit: nach max. Versuchen 429 – auch mit wechselnden Namen (umgeht Konto-Lockout)', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();

      let lastStatus = 0;
      for (let i = 0; i < AUTH_RATE_LIMIT.max + 1; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { name: `nutzer${i}`, password: 'falsch1234' },
        });
        lastStatus = res.statusCode;
      }
      expect(lastStatus).toBe(429);

      await app.close();
    });
  });

  it('Rate-Limit zählt Login und Registrierung getrennt', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();

      // Registrierung einmal verbrauchen ( Konto existiert danach )
      await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });

      // Login-Versuche bis kurz vor dem Limit
      for (let i = 0; i < AUTH_RATE_LIMIT.max - 1; i++) {
        await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { name: 'Theri', password: 'falsch1234' },
        });
      }
      // Registrierung darf trotz Login-Limit noch (eigener Zähler) – hier 409 (Konto existiert), nicht 429
      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Angreifer', password: 'geheim123' },
      });
      expect(reg.statusCode).toBe(409);

      await app.close();
    });
  });

  it('unbekannter Nutzer: Antwort kostet weiterhin scrypt-Zeit (keine Enumeration über Timing)', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();

      const start = performance.now();
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'gibts-nicht', password: 'falsch1234' },
      });
      const dauer = performance.now() - start;

      expect(res.statusCode).toBe(401);
      // scrypt (N=16384) dauert deutlich >10 ms; ein Fast-Path wäre <5 ms.
      expect(dauer).toBeGreaterThanOrEqual(10);

      await app.close();
    });
  });
});