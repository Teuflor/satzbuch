import { describe, it, expect } from 'vitest';
import { buildApp } from './app.js';
import { withTempDb, registerAndLogin } from './test-utils.js';

describe('buildApp mit statischem Client (static-Opt-in)', () => {
  it('liefert index.html für / und hält /api/healthz JSON', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db, static: { distDir: 'tests/fixtures/dist' } });
      await app.ready();

      const root = await app.inject({ method: 'GET', url: '/' });
      expect(root.statusCode).toBe(200);
      expect(root.body).toContain('<h1>Satzbuch</h1>');

      const health = await app.inject({ method: 'GET', url: '/api/healthz' });
      expect(health.statusCode).toBe(200);
      expect(health.json()).toEqual({ ok: true });

      await app.close();
    });
  });

  it('SPA-Fallback: unbekannte Nicht-API-Route → index.html; API bleibt JSON-404', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db, static: { distDir: 'tests/fixtures/dist' } });
      await app.ready();

      const spa = await app.inject({ method: 'GET', url: '/uebung/eine-id' });
      expect(spa.statusCode).toBe(200);
      expect(spa.body).toContain('<h1>Satzbuch</h1>');

      // Angemeldet, damit der Auth-Guard durchlässt und erst das Routing 404 gibt:
      const { cookie } = await registerAndLogin(app);
      const api404 = await app.inject({
        method: 'GET',
        url: '/api/gibts-nicht',
        headers: { cookie: `satzbuch_session=${cookie}` },
      });
      expect(api404.statusCode).toBe(404);
      expect(api404.json().error.code).toBe('not_found');

      await app.close();
    });
  });
});