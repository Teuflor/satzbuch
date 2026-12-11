import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, registerAndLogin } from '../test-utils.js';
import type { Db } from '../db.js';

describe('Passkey-Routen', () => {
  let t: { app: FastifyInstance; db: Db; cleanup: () => Promise<void> };
  let cookie: string;

  beforeEach(async () => {
    t = await createTestApp();
    ({ cookie } = await registerAndLogin(t.app));
  });

  afterEach(async () => {
    await t.cleanup();
  });

  /** Wird in den Tests aufgerufen – das Cookie existiert erst nach beforeEach. */
  const authHeaders = (): { cookie: string } => ({ cookie: `satzbuch_session=${cookie}` });

  describe('POST /api/auth/passkey/register/begin', () => {
    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/auth/passkey/register/begin' });
      expect(res.statusCode).toBe(401);
    });

    it('liefert Options mit challenge und rp-id', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/auth/passkey/register/begin', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.challenge).toBeTruthy();
      expect(body.rp.id).toBe('localhost');
    });
  });

  describe('POST /api/auth/passkey/register/finish', () => {
    it('lehnt eine unbekannte Challenge mit 400 challenge_invalid ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/passkey/register/finish',
        headers: authHeaders(),
        payload: { challenge: 'fremd', response: {} },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('challenge_invalid');
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/passkey/register/finish',
        payload: { challenge: 'fremd', response: {} },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /api/auth/passkey/login/begin', () => {
    it('ist öffentlich und liefert Options mit challenge', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/auth/passkey/login/begin' });
      expect(res.statusCode).toBe(200);
      expect(res.json().challenge).toBeTruthy();
      expect(res.json().allowCredentials).toEqual([]);
    });
  });

  describe('POST /api/auth/passkey/login/finish', () => {
    it('lehnt unbekannte Challenge mit 401 passkey_failed ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/passkey/login/finish',
        payload: { challenge: 'fremd', response: { id: 'x' } },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('passkey_failed');
    });
  });

  describe('GET /api/auth/passkeys', () => {
    it('listet zunächst leer', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/passkeys', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([]);
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/passkeys' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('DELETE /api/auth/passkeys/:id', () => {
    it('antwortet bei unbekannter id mit 404', async () => {
      const res = await t.app.inject({
        method: 'DELETE',
        url: '/api/auth/passkeys/unbekannt',
        headers: authHeaders(),
      });
      expect(res.statusCode).toBe(404);
    });
  });
});