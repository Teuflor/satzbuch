import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply } from 'fastify';

export const SESSION_COOKIE = 'satzbuch_session';
/** Konzept: „Danach bleibt das Gerät ein Jahr lang angemeldet." */
export const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;

/** 48 Zufallsbytes, base64url (cookie-sicher: keine Kommas/Semikola). */
export function createToken(): string {
  return randomBytes(48).toString('base64url');
}

/** In der DB liegt nur der SHA-256-Hash, nie das Token selbst. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function parseSessionCookie(header?: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE) return part.slice(idx + 1).trim();
  }
  return null;
}

export function setSessionCookie(reply: FastifyReply, token: string, secure: boolean): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.setCookie(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
}