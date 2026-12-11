import { describe, it, expect } from 'vitest';
import { Writable } from 'node:stream';
import { buildApp } from './app.js';
import { withTempDb } from './test-utils.js';

describe('Request-Logging (härtung nach Audit: A09)', () => {
  it('protokolliert Anfragen und schwärzt Passwörter + Cookies', async () => {
    const zeilen: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        zeilen.push(String(chunk));
        callback();
      },
    });

    await withTempDb(async (db) => {
      const app = buildApp({ db, logging: { stream } });
      await app.ready();

      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(reg.statusCode).toBe(201);

      const cookie = reg.headers['set-cookie'] as unknown as string;
      expect(cookie).toBeTruthy();

      await app.close();
    });

    const alles = zeilen.join('');
    expect(alles).toContain('/api/auth/register');
    // Password und Session-Cookie-Wert dürfen nirgends im Log auftauchen
    expect(alles).not.toContain('geheim123');
    expect(alles).not.toMatch(/satzbuch_session=[A-Za-z0-9_-]{10,}/);
  });

  it('logging:false (Default) hält Tests leise und funktioniert', async () => {
    await withTempDb(async (db) => {
      const app = buildApp({ db });
      await app.ready();
      const res = await app.inject({ method: 'GET', url: '/api/healthz' });
      expect(res.statusCode).toBe(200);
      await app.close();
    });
  });
});