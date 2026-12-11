export interface ChallengeEntry {
  personId: string | null;
}

export interface ChallengeStore {
  put(challenge: string, data: ChallengeEntry): void;
  take(challenge: string): ChallengeEntry | null;
}

/**
 * Kurzlebiger Challenge-Speicher (WebAuthn): put/take; take entfernt den
 * Eintrag, abgelaufene Einträge gelten als nicht vorhanden (TTL, Default 5 min).
 */
export function createChallengeStore(ttlMs = 5 * 60 * 1000): ChallengeStore {
  const entries = new Map<string, { data: ChallengeEntry; expires: number }>();

  const sweep = (): void => {
    const now = Date.now();
    for (const [key, entry] of entries) {
      if (entry.expires <= now) entries.delete(key);
    }
  };

  return {
    put(challenge, data) {
      sweep();
      entries.set(challenge, { data, expires: Date.now() + ttlMs });
    },
    take(challenge) {
      sweep();
      const entry = entries.get(challenge);
      if (!entry) return null;
      entries.delete(challenge);
      return entry.data;
    },
  };
}