import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, getCookie, registerAndLogin } from '../test-utils.js';
import type { Db } from '../db.js';

describe('Auth-Routen', () => {
  let t: { app: FastifyInstance; db: Db; cleanup: () => Promise<void> };

  beforeEach(async () => {
    t = await createTestApp();
  });

  afterEach(async () => {
    await t.cleanup();
  });

  describe('GET /api/auth/setup', () => {
    it('meldt required:true ohne Personen', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/setup' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ required: true });
    });

    it('meldt required:false nach der Registrierung', async () => {
      await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/setup' });
      expect(res.json()).toEqual({ required: false });
    });
  });

  describe('POST /api/auth/register', () => {
    it('legt die erste Person an und setzt ein Cookie', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().person.name).toBe('Theri');
      expect(getCookie(res)).toBeTruthy();
    });

    it('seedit die Grundliste bei der ersten Registrierung', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      const cookie = getCookie(res);
      const list = await t.app.inject({
        method: 'GET',
        url: '/api/exercises',
        headers: { cookie: `satzbuch_session=${cookie}` },
      });
      expect(list.statusCode).toBe(200);
      expect(list.json()).toHaveLength(20);
    });

    it('lehnt eine zweite Registrierung ab', async () => {
      await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Zweite', password: 'geheim123' },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('exists');
    });

    it('lehnt zu kurzes Passwort mit 400 ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'kort' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('validation');
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await t.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Theri', password: 'geheim123' },
      });
    });

    it('gibt bei richtiger Passwort 200 + Cookie', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().person.name).toBe('Theri');
      expect(getCookie(res)).toBeTruthy();
    });

    it('ist case-insensitive beim Namen', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'theri', password: 'geheim123' },
      });
      expect(res.statusCode).toBe(200);
    });

    it('lehnt falsches Passwort mit 401 invalid_credentials ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'Theri', password: 'falsch123' },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('invalid_credentials');
    });

    it('sperrt nach 5 Fehlversuchen und lässt nach abgelaufener Sperre wieder rein', async () => {
      for (let i = 0; i < 5; i++) {
        const res = await t.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { name: 'Theri', password: `falsch${i}` },
        });
        expect(res.statusCode).toBe(401);
      }
      const gesperrt = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(gesperrt.statusCode).toBe(423);
      expect(gesperrt.json().error.code).toBe('locked');

      // Sperre in die Vergangenheit legen → Login wieder möglich
      t.db.prepare("UPDATE login_attempts SET locked_until = '2000-01-01T00:00:00.000Z'").run();
      const wieder = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(wieder.statusCode).toBe(200);
    });

    it('Erfolgreicher Login setzt den Fehlzähler zurück', async () => {
      for (let i = 0; i < 4; i++) {
        await t.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { name: 'Theri', password: `falsch${i}` },
        });
      }
      const ok = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { name: 'Theri', password: 'geheim123' },
      });
      expect(ok.statusCode).toBe(200);
      const row = t.db.prepare("SELECT fails FROM login_attempts WHERE key = 'login:theri'").get() as
        | { fails: number }
        | undefined;
      expect(row).toBeUndefined();
    });
  });

  describe('GET /api/auth/me', () => {
    it('liefert die Person mit gültigem Cookie', async () => {
      const { cookie, person } = await registerAndLogin(t.app);
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: `satzbuch_session=${cookie}` } });
      expect(res.statusCode).toBe(200);
      expect(res.json().person.id).toBe(person.id);
    });

    it('antwortet ohne Cookie mit 401', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/auth/me' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('unauthenticated');
    });

    it('antwortet bei abgelaufener Session mit 401', async () => {
      const { cookie } = await registerAndLogin(t.app);
      t.db.prepare("UPDATE auth_sessions SET expires_at = '2000-01-01T00:00:00.000Z'").run();
      const res = await t.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: `satzbuch_session=${cookie}` },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('meldet ab: 204, danach me → 401', async () => {
      const { cookie } = await registerAndLogin(t.app);
      const headers = { cookie: `satzbuch_session=${cookie}` };
      const out = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers });
      expect(out.statusCode).toBe(204);
      const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
      expect(me.statusCode).toBe(401);
    });
  });

  describe('Content-Type-Pflicht', () => {
    it('lehnt State-Change mit fremdem Content-Type mit 415 ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'content-type': 'text/plain' },
        payload: 'name=Theri&password=geheim123',
      });
      expect(res.statusCode).toBe(415);
      expect(res.json().error.code).toBe('content_type');
    });
  });
});