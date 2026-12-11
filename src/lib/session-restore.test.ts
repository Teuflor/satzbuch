import { describe, it, expect } from 'vitest';
import { ApiError } from '../api.js';
import { restoreSession, loadPerson, savePerson, PERSON_CACHE_KEY, type PersonCache } from './session-restore.js';
import type { Person } from '../../shared/types.js';

const person: Person = { id: 'p-1', name: 'Testperson', createdAt: '2026-12-11T10:00:00.000Z' };

function memoryCache(initial: Record<string, string> = {}): PersonCache & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('restoreSession', () => {
  it('gültige Sitzung → Person, wird gecacht', async () => {
    const cache = memoryCache();
    const result = await restoreSession({ me: async () => ({ person }) }, cache);
    expect(result).toEqual(person);
    expect(loadPerson(cache)).toEqual(person);
  });

  it('401 → null und Cache wird geleert', async () => {
    const cache = memoryCache();
    savePerson(cache, person);
    const result = await restoreSession(
      {
        me: async () => {
          throw new ApiError(401, 'unauthorized', 'Nicht angemeldet');
        },
      },
      cache,
    );
    expect(result).toBeNull();
    expect(cache.data[PERSON_CACHE_KEY]).toBeUndefined();
  });

  it('offline (Netzwerkfehler) → zuletzt bekannte Person', async () => {
    const cache = memoryCache();
    savePerson(cache, person);
    const result = await restoreSession(
      {
        me: async () => {
          throw new TypeError('Failed to fetch');
        },
      },
      cache,
    );
    expect(result).toEqual(person);
  });

  it('offline ohne Cache → null', async () => {
    const result = await restoreSession(
      {
        me: async () => {
          throw new TypeError('Failed to fetch');
        },
      },
      memoryCache(),
    );
    expect(result).toBeNull();
  });

  it('kaputter Cache-Eintrag → null', () => {
    expect(loadPerson(memoryCache({ [PERSON_CACHE_KEY]: '{kaputt' }))).toBeNull();
  });
});
