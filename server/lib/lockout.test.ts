import { describe, it, expect } from 'vitest';
import { isLocked, registerFailure, clearFailures, MAX_FAILS, LOCK_MINUTES } from './lockout.js';
import { withTempDb } from '../test-utils.js';

describe('lockout', () => {
  it('kennt einen frischen Schlüssel nicht als gesperrt', async () => {
    await withTempDb((db) => {
      expect(isLocked(db, 'login:theri', new Date())).toBe(false);
    });
  });

  it('sperrt erst ab MAX_FAILS Fehlversuchen', async () => {
    await withTempDb((db) => {
      const now = new Date();
      for (let i = 1; i < MAX_FAILS; i++) {
        const r = registerFailure(db, 'login:theri', now);
        expect(r.locked).toBe(false);
        expect(r.lockedUntil).toBeNull();
      }
      const letzter = registerFailure(db, 'login:theri', now);
      expect(letzter.locked).toBe(true);
      expect(letzter.lockedUntil).toBeTruthy();
      expect(isLocked(db, 'login:theri', now)).toBe(true);
    });
  });

  it('lässt die Sperre nach LOCK_MINUTES ab', async () => {
    await withTempDb((db) => {
      const now = new Date();
      for (let i = 0; i < MAX_FAILS; i++) registerFailure(db, 'login:theri', now);
      const danach = new Date(now.getTime() + (LOCK_MINUTES + 1) * 60 * 1000);
      expect(isLocked(db, 'login:theri', danach)).toBe(false);
    });
  });

  it('clearFailures hebt die Sperre auf', async () => {
    await withTempDb((db) => {
      const now = new Date();
      for (let i = 0; i < MAX_FAILS; i++) registerFailure(db, 'login:theri', now);
      expect(isLocked(db, 'login:theri', now)).toBe(true);
      clearFailures(db, 'login:theri');
      expect(isLocked(db, 'login:theri', now)).toBe(false);
    });
  });
});