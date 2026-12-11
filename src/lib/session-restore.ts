import { ApiError, type ApiClient } from '../api.js';
import type { Person } from '../../shared/types.js';

/** Minimaler Speicher-Ausschnitt (localStorage-kompatibel, testbar). */
export interface PersonCache {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const PERSON_CACHE_KEY = 'satzbuch.person';

export function savePerson(cache: PersonCache, person: Person): void {
  try {
    cache.setItem(PERSON_CACHE_KEY, JSON.stringify(person));
  } catch {
    // Speicher voll/gesperrt – Anmeldung funktioniert trotzdem, nur nicht offline.
  }
}

export function clearPerson(cache: PersonCache): void {
  try {
    cache.removeItem(PERSON_CACHE_KEY);
  } catch {
    // ignorieren
  }
}

export function loadPerson(cache: PersonCache): Person | null {
  try {
    const raw = cache.getItem(PERSON_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Person>;
    return typeof parsed.id === 'string' && typeof parsed.name === 'string' ? (parsed as Person) : null;
  } catch {
    return null;
  }
}

/**
 * Beim App-Start die bestehende Sitzung (Cookie, 1 Jahr) wiederherstellen.
 * - Server bestätigt die Sitzung → Person (und Cache aktualisieren).
 * - Server sagt „nicht angemeldet" (401/403) → null (Cache leeren).
 * - Server nicht erreichbar (offline im Gym, 5xx) → zuletzt bekannte Person,
 *   damit die App offline weiter nutzbar ist; die Sync-Engine prüft später erneut.
 */
export async function restoreSession(api: Pick<ApiClient, 'me'>, cache: PersonCache): Promise<Person | null> {
  try {
    const { person } = await api.me();
    savePerson(cache, person);
    return person;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      clearPerson(cache);
      return null;
    }
    return loadPerson(cache);
  }
}
