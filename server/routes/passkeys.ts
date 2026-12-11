import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { ApiError } from '../lib/errors.js';
import type { ChallengeStore } from '../lib/passkeys.js';
import { createSession, mapPerson, type PersonRow } from './auth.js';
import { setSessionCookie } from '../lib/session.js';

const registerFinishSchema = z.object({
  challenge: z.string().min(1),
  response: z.record(z.string(), z.unknown()),
  nickname: z.string().max(60).optional(),
});

const loginFinishSchema = z.object({
  challenge: z.string().min(1),
  response: z.record(z.string(), z.unknown()),
});

interface PasskeyRow {
  id: string;
  person_id: string;
  credential_id: string;
  public_key: string;
  counter: number;
}

export function passkeyRoutes(app: FastifyInstance, deps: { db: Db; config: Config; challenges: ChallengeStore }): void {
  const { db, config, challenges } = deps;

  // ── Registrierung ──────────────────────────────────────────────

  app.post('/api/auth/passkey/register/begin', async (request) => {
    const person = request.person!;
    const existing = db
      .prepare('SELECT credential_id FROM passkeys WHERE person_id = ?')
      .all(person.id) as { credential_id: string }[];

    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpId,
      userName: person.name,
      userDisplayName: person.name,
      userID: new TextEncoder().encode(person.id),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      excludeCredentials: existing.map((e) => ({ id: e.credential_id })),
    });
    challenges.put(options.challenge, { personId: person.id });
    return options;
  });

  app.post('/api/auth/passkey/register/finish', async (request, reply) => {
    const person = request.person!;
    const body = registerFinishSchema.parse(request.body);

    const entry = challenges.take(body.challenge);
    if (!entry || entry.personId !== person.id) {
      throw new ApiError(400, 'challenge_invalid', 'Challenge ungültig oder abgelaufen.');
    }

    let result;
    try {
      result = await verifyRegistrationResponse({
        response: body.response as never,
        expectedChallenge: body.challenge,
        expectedOrigin: config.rpOrigin,
        expectedRPID: config.rpId,
        requireUserVerification: false,
      });
    } catch {
      throw new ApiError(400, 'challenge_invalid', 'Registrierung fehlgeschlagen.');
    }
    if (!result.verified) {
      throw new ApiError(400, 'challenge_invalid', 'Registrierung fehlgeschlagen.');
    }

    const cred = result.registrationInfo.credential;
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO passkeys (id, person_id, credential_id, public_key, counter, nickname, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, person.id, cred.id, Buffer.from(cred.publicKey).toString('base64url'), cred.counter, body.nickname ?? null, createdAt);

    return { passkey: { id, nickname: body.nickname ?? null, createdAt } };
  });

  // ── Anmeldung (discoverable, öffentlich) ────────────────────────

  app.post('/api/auth/passkey/login/begin', async () => {
    const options = await generateAuthenticationOptions({
      rpID: config.rpId,
      allowCredentials: [],
      userVerification: 'preferred',
    });
    challenges.put(options.challenge, { personId: null });
    return options;
  });

  app.post('/api/auth/passkey/login/finish', async (request, reply) => {
    const body = loginFinishSchema.parse(request.body);

    const entry = challenges.take(body.challenge);
    if (!entry) {
      throw new ApiError(401, 'passkey_failed', 'Anmeldung fehlgeschlagen.');
    }

    const credRow = db
      .prepare('SELECT id, person_id, credential_id, public_key, counter FROM passkeys WHERE credential_id = ?')
      .get(body.response.id as string) as PasskeyRow | undefined;
    if (!credRow) {
      throw new ApiError(401, 'passkey_failed', 'Anmeldung fehlgeschlagen.');
    }

    let result;
    try {
      result = await verifyAuthenticationResponse({
        response: body.response as never,
        expectedChallenge: body.challenge,
        expectedOrigin: config.rpOrigin,
        expectedRPID: config.rpId,
        credential: {
          id: credRow.credential_id,
          publicKey: new Uint8Array(Buffer.from(credRow.public_key, 'base64url')),
          counter: credRow.counter,
        },
        requireUserVerification: false,
      });
    } catch {
      throw new ApiError(401, 'passkey_failed', 'Anmeldung fehlgeschlagen.');
    }
    if (!result.verified) {
      throw new ApiError(401, 'passkey_failed', 'Anmeldung fehlgeschlagen.');
    }

    db.prepare('UPDATE passkeys SET counter = ? WHERE id = ?').run(result.authenticationInfo.newCounter, credRow.id);

    const personRow = db
      .prepare('SELECT id, name, created_at FROM persons WHERE id = ?')
      .get(credRow.person_id) as PersonRow | undefined;
    if (!personRow) {
      throw new ApiError(401, 'passkey_failed', 'Anmeldung fehlgeschlagen.');
    }

    const token = createSession(db, personRow.id, new Date());
    setSessionCookie(reply, token, config.cookieSecure);
    return { person: mapPerson(personRow) };
  });

  // ── Verwaltung ──────────────────────────────────────────────────

  app.get('/api/auth/passkeys', async (request) => {
    const rows = db
      .prepare('SELECT id, nickname, created_at FROM passkeys WHERE person_id = ? ORDER BY created_at')
      .all(request.person!.id) as { id: string; nickname: string | null; created_at: string }[];
    return rows.map((r) => ({ id: r.id, nickname: r.nickname, createdAt: r.created_at }));
  });

  app.delete('/api/auth/passkeys/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT id FROM passkeys WHERE id = ? AND person_id = ?').get(id, request.person!.id);
    if (!row) {
      throw new ApiError(404, 'not_found', 'Passkey nicht gefunden.');
    }
    db.prepare('DELETE FROM passkeys WHERE id = ?').run(id);
    reply.code(204);
  });
}