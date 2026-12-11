import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

type ScryptAsync = (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

const scryptAsync = promisify(scrypt) as ScryptAsync;

const PARAMS = { N: 16384, r: 8, p: 1 };

/** scrypt-Hash (N=16384, r=8, p=1) mit frischem 32-Byte-Salt; beides als Hex. */
export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(32);
  const derived = await scryptAsync(password, salt, 64, PARAMS);
  return { hash: derived.toString('hex'), salt: salt.toString('hex') };
}

/** Timing-sicherer Vergleich gegen den gespeicherten Hash. */
export async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const hashBuf = Buffer.from(hash, 'hex');
  const derived = await scryptAsync(password, Buffer.from(salt, 'hex'), hashBuf.length, PARAMS);
  if (derived.length !== hashBuf.length) return false;
  return timingSafeEqual(derived, hashBuf);
}