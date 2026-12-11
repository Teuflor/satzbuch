import { describe, it, expect } from 'vitest';
import { buildApp } from './app.js';
import { withTempDb } from './test-utils.js';

describe('Security-Header (härtung nach Cyber-Security-Audit)', () => {
  it('setzt CSP + Standard-Header auf API-Antworten', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();

      const res = await app.inject({ method: 'GET', url: '/api/healthz' });
      expect(res.statusCode).toBe(200);

      const csp = res.headers['content-security-policy'] as string;
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("style-src 'self'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("base-uri 'self'");

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      const pp = res.headers['permissions-policy'] as string;
      expect(pp).toContain('publickey-credentials-create=(self)');
      expect(pp).toContain('camera=()');
      expect(res.headers['strict-transport-security']).toContain('max-age=');

      await app.close();
    });
  });

  it('API-Antworten: cache-control no-store (datenbank-inhalte)', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();

      const res = await app.inject({ method: 'GET', url: '/api/healthz' });
      expect(res.headers['cache-control']).toBe('no-store');

      await app.close();
    });
  });

  it('setzt Header auch auf statische Antworten und den SPA-Fallback', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db, static: { distDir: 'tests/fixtures/dist' } });
      await app.ready();

      const root = await app.inject({ method: 'GET', url: '/' });
      expect(root.statusCode).toBe(200);
      expect(root.headers['content-security-policy']).toContain("default-src 'self'");

      const spa = await app.inject({ method: 'GET', url: '/uebung/eine-id' });
      expect(spa.statusCode).toBe(200);
      expect(spa.headers['x-content-type-options']).toBe('nosniff');

      await app.close();
    });
  });
});