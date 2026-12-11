import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Person } from '../../shared/types.js';
import { registerSchema, loginSchema } from '../../shared/schemas.js';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { ApiError } from '../lib/errors.js';
import { hashPassword, verifyPassword } from '../lib/passwords.js';
import { SESSION_TTL_MS, createToken, hashToken, setSessionCookie, clearSessionCookie } from '../lib/session.js';
import { isLocked, registerFailure, clearFailures } from '../lib/lockout.js';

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

  app.get('/api/auth/setup', () => {
    return { required: personCount(db) === 0 };
  });

  app.post('/api/auth/register', async (request, reply) => {
    if (personCount(db) > 0) {
      throw new ApiError(409, 'exists', 'Es existiert bereits ein Konto.');
    }
    const input = registerSchema.parse(request.body);
    const id = randomUUID();
    const now = new Date();
    const { hash, salt } = await hashPassword(input.password);
    db.transaction(() => {
      db.prepare('INSERT INTO persons (id, name, created_at) VALUES (?, ?, ?)').run(id, input.name, now.toISOString());
      db.prepare('INSERT INTO password_credentials (person_id, hash, salt) VALUES (?, ?, ?)').run(id, hash, salt);
    })();
    const token = createSession(db, id, now);
    setSessionCookie(reply, token, config.cookieSecure);
    reply.code(201);
    return { person: mapPerson({ id, name: input.name, created_at: now.toISOString() }) };
  });

  app.post('/api/auth/login', async (request, reply) => {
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

    if (!personRow || !cred || !(await verifyPassword(input.password, cred.hash, cred.salt))) {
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