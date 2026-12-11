import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import cookie from '@fastify/cookie';
import staticPlugin from '@fastify/static';
import { ZodError } from 'zod';
import type { Person } from '../shared/types.js';
import { ApiError } from './lib/errors.js';
import { parseSessionCookie, hashToken } from './lib/session.js';
import type { Db } from './db.js';
import { authRoutes, mapPerson } from './routes/auth.js';
import { passkeyRoutes } from './routes/passkeys.js';
import { createChallengeStore } from './lib/passkeys.js';
import { exercisesRoutes } from './routes/exercises.js';
import { sessionsRoutes } from './routes/sessions.js';
import { syncRoutes } from './routes/sync.js';
import { exportRoutes } from './routes/export.js';
import { resolveConfig, type Config } from './config.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Von Auth-Guard gesetzte Person (nur bei authentifizierten Requests). */
    person?: Person;
    /** Der rohe Session-Cookie-Wert des aktuellen Requests (für Logout). */
    sessionToken?: string;
  }
}

export interface BuildAppOptions {
  config?: Partial<Config>;
  db?: Db;
  static?: { distDir: string };
  /** true → Standard-Logging; Objekt → eigene Pino-Optionen (z. B. Test-Stream). */
  logging?: FastifyServerOptions['logger'];
}

/** Im Log niemals Passwörter oder Session-Cookies erscheinen lassen. */
const DEFAULT_REDACT = ['req.headers.cookie', 'req.body.password', 'res.headers.set-cookie'];

/** Endpunkte ohne Anmeldung (s. Design-Dokument „API – Zugriff"). */
const PUBLIC_PATHS = new Set([
  '/api/healthz',
  '/api/auth/setup',
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/passkey/login/begin',
  '/api/auth/passkey/login/finish',
]);

/** Content-Security-Policy: nur Same-Origin-Assets (Fonts/SW sind gebundelt). */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), publickey-credentials-create=(self), publickey-credentials-get=(self)',
  // HSTS wird von Browsern über Klartext-Verbindungen ohnehin ignoriert.
  'strict-transport-security': 'max-age=15552000; includeSubDomains',
};

export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const config = resolveConfig(opts.config);
  const app = Fastify({
    logger:
      opts.logging && typeof opts.logging === 'object'
        ? { level: 'info', redact: DEFAULT_REDACT, ...opts.logging }
        : (opts.logging ?? false),
    trustProxy: config.trustProxy,
  });

  void app.register(cookie);

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message } });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: { code: 'validation', message: 'Eingabe ungültig' } });
    }
    app.log.error(err);
    return reply.code(500).send({ error: { code: 'internal', message: 'Interner Fehler' } });
  });

  app.get('/api/healthz', () => ({ ok: true }));

  // Security-Header auf JEER Antwort (onSend deckt auch Static + 404-Fallback ab).
  app.addHook('onSend', async (request, reply) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      reply.header(name, value);
    }
    if (request.url.split('?')[0].startsWith('/api/')) {
      reply.header('cache-control', 'no-store');
    }
  });

  if (opts.db) {
    const db = opts.db;

    app.addHook('onRequest', async (request) => {
      const urlPath = request.url.split('?')[0];
      if (!urlPath.startsWith('/api/')) return;

      // State-Changing-Requests mit Bodyrequirement: nur JSON (CSRF-Hürde, s. Design)
      const contentType = request.headers['content-type'];
      if (
        request.method !== 'GET' &&
        request.method !== 'HEAD' &&
        contentType !== undefined &&
        !contentType.includes('application/json')
      ) {
        throw new ApiError(415, 'content_type', 'Content-Type muss application/json sein.');
      }

      if (PUBLIC_PATHS.has(urlPath)) return;

      const token = parseSessionCookie(request.headers.cookie);
      if (!token) {
        throw new ApiError(401, 'unauthenticated', 'Nicht angemeldet.');
      }
      const row = db
        .prepare(
          `SELECT s.token_hash, s.expires_at, p.id, p.name, p.created_at
           FROM auth_sessions s JOIN persons p ON p.id = s.person_id
           WHERE s.token_hash = ?`,
        )
        .get(hashToken(token)) as
        | { token_hash: string; expires_at: string; id: string; name: string; created_at: string }
        | undefined;
      if (!row) {
        throw new ApiError(401, 'unauthenticated', 'Nicht angemeldet.');
      }
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(row.token_hash);
        throw new ApiError(401, 'unauthenticated', 'Sitzung abgelaufen. Bitte neu anmelden.');
      }
      request.person = mapPerson(row);
      request.sessionToken = token;
    });

    authRoutes(app, { db, config });
    passkeyRoutes(app, { db, config, challenges: createChallengeStore() });
    exercisesRoutes(app, { db });
    sessionsRoutes(app, { db });
    syncRoutes(app, { db });
    exportRoutes(app, { db });
  }

  if (opts.static) {
    const { distDir } = opts.static;
    void app.register(staticPlugin, { root: path.resolve(distDir), index: ['index.html'] });
    // SPA-Fallback: Nicht-API-GETs bekommen die App-Shell; API bleibt JSON.
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith('/api')) {
        return reply.code(404).send({ error: { code: 'not_found', message: 'Nicht gefunden' } });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}