import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Person } from '../../shared/types.js';
import { registerSchema, loginSchema } from '../../shared/schemas.js';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { ApiError } from '../lib/errors.js';
import { hashPassword, verifyPassword } from '../lib/passwords.js';
import { insertPerson } from '../lib/persons.js';
import { SESSION_TTL_MS, createToken, hashToken, setSessionCookie, clearSessionCookie } from '../lib/session.js';
import { isLocked, registerFailure, clearFailures } from '../lib/lockout.js';
import { createRateLimiter, type RateLimitResult } from '../lib/rate-limit.js';

/** IP-Rate-Limit für Auth-Endpunkte (ergänzt das Konto-Lockout). */
export const AUTH_RATE_LIMIT = { windowMs: 5 * 60 * 1000, max: 10 };

interface PersonRow {
  id: string;
  name: string;
  created_at: string;
}

export type { PersonRow };

export function mapPerson(row: PersonRow): Person {
  return { id: row.id, name: row.name, createdAt: row.created_at };
}

function personCount(db: Db): number {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM persons').get() as { c: number };
  return c;
}

export function createSession(db: Db, personId: string, now: Date): string {
  const token = createToken();
  const expires = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO auth_sessions (token_hash, person_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    hashToken(token),
    personId,
    expires,
    now.toISOString(),
  );
  return token;
}

export function authRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  const { db, config } = deps;
  const limiter = createRateLimiter(AUTH_RATE_LIMIT);

  function enforceRateLimit(reply: FastifyReply, result: RateLimitResult, scope: string): void {
    if (!result.allowed) {
      reply.header('retry-after', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      throw new ApiError(429, 'rate_limited', `Zu viele ${scope}versuche aus dieser Adresse. Bitte später erneut versuchen.`);
    }
  }

  // Dummy-Credentials für zeitgleiche Prüfung unbekannter Konten
  // (verhindert Nutzer-Enumeration über Antwortzeiten).
  let dummyCred: { hash: string; salt: string } | null = null;

  app.get('/api/auth/setup', () => {
    return { required: personCount(db) === 0 };
  });

  app.post('/api/auth/register', async (request, reply) => {
    enforceRateLimit(reply, limiter.check(`register:${request.ip ?? 'unbekannt'}`), 'Registrierungs');
    if (personCount(db) > 0) {
      throw new ApiError(409, 'exists', 'Es existiert bereits ein Konto.');
    }
    const input = registerSchema.parse(request.body);
    const person = await insertPerson(db, input.name, input.password);
    const token = createSession(db, person.id, new Date());
    setSessionCookie(reply, token, config.cookieSecure);
    reply.code(201);
    return { person };
  });

  app.post('/api/auth/login', async (request, reply) => {
    enforceRateLimit(reply, limiter.check(`login:${request.ip ?? 'unbekannt'}`), 'Anmelde');
    const input = loginSchema.parse(request.body);
    const key = `login:${input.name.toLowerCase()}`;
    const now = new Date();

    if (isLocked(db, key, now)) {
      const row = db.prepare('SELECT locked_until FROM login_attempts WHERE key = ?').get(key) as {
        locked_until: string;
      };
      const bis = new Date(row.locked_until).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
      throw new ApiError(423, 'locked', `Konto wegen zu vieler Fehlversuche bis ${bis} gesperrt.`);
    }

    const personRow = db
      .prepare('SELECT id, name, created_at FROM persons WHERE LOWER(name) = LOWER(?)')
      .get(input.name) as PersonRow | undefined;
    const cred = personRow
      ? (db.prepare('SELECT hash, salt FROM password_credentials WHERE person_id = ?').get(personRow.id) as
          | { hash: string; salt: string }
          | undefined)
      : undefined;

    let ok = false;
    if (personRow && cred) {
      ok = await verifyPassword(input.password, cred.hash, cred.salt);
    } else {
      // Zeitgleich zur echten Prüfung: scrypt mit Dummy-Credentials durchlaufen
      // (verhindert Nutzer-Enumeration über Antwortzeiten).
      dummyCred ??= await hashPassword('zeitgleicher-fallback');
      await verifyPassword(input.password, dummyCred.hash, dummyCred.salt);
    }
    if (!ok || !personRow || !cred) {
      registerFailure(db, key, now);
      throw new ApiError(401, 'invalid_credentials', 'Name oder Passwort ist falsch.');
    }

    clearFailures(db, key);
    const token = createSession(db, personRow.id, now);
    setSessionCookie(reply, token, config.cookieSecure);
    return { person: mapPerson(personRow) };
  });

  app.get('/api/auth/me', async (request) => {
    return { person: request.person };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(hashToken(request.sessionToken as string));
    clearSessionCookie(reply);
    reply.code(204);
  });
}