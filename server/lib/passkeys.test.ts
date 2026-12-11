import { describe, it, expect } from 'vitest';
import { createChallengeStore } from './passkeys.js';

describe('createChallengeStore', () => {
  it('liefert gespeicherte Daten und entfernt den Eintrag beim Take', () => {
    const store = createChallengeStore();
    store.put('c1', { personId: 'p1' });
    expect(store.take('c1')).toEqual({ personId: 'p1' });
    expect(store.take('c1')).toBeNull();
  });

  it('gibt für unbekannte Challenges null zurück', () => {
    const store = createChallengeStore();
    expect(store.take('fremd')).toBeNull();
  });

  it('lässt abgelaufene Challenges nicht mehr zu', async () => {
    const store = createChallengeStore(10);
    store.put('c2', { personId: 'p1' });
    await new Promise((r) => setTimeout(r, 20));
    expect(store.take('c2')).toBeNull();
  });
});