import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.js';

describe('passwords', () => {
  it('hashnt und verifiziert ein Passwort', async () => {
    const { hash, salt } = await hashPassword('geheim123');
    expect(hash).not.toBe('geheim123');
    expect(await verifyPassword('geheim123', hash, salt)).toBe(true);
  });

  it('verwirft ein falsches Passwort', async () => {
    const { hash, salt } = await hashPassword('geheim123');
    expect(await verifyPassword('falsch123', hash, salt)).toBe(false);
  });

  it('erzeugt für gleiches Passwort unterschiedliche Salzen', async () => {
    const a = await hashPassword('geheim123');
    const b = await hashPassword('geheim123');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
});