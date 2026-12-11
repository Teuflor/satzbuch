import { ApiError, type ApiClient } from '../api.js';
import type { AppState } from '../store.js';
import type { Exercise, Operation, SessionWithSets } from '../../shared/types.js';
import type { Mirror } from './mirror.js';
import type { Outbox } from './outbox.js';

/** Der Store wird als Objekt übergeben (in main.ts: Modul-Import) – testbar mit Fake. */
export interface EngineStore {
  getState(): AppState;
  setState(patch: Partial<AppState>): void;
  subscribe(fn: () => void): () => void;
}

export interface SyncEngineDeps {
  api: ApiClient;
  mirror: Mirror;
  outbox: Outbox;
  store: EngineStore;
  onUnauthorized: () => void;
}

export interface SyncEngine {
  enqueue(op: Operation): Promise<void>;
  flush(): Promise<void>;
  pullSnapshot(): Promise<void>;
  start(): Promise<void>;
  stop(): void;
}

/** Backoff-Stufen bei Netzwerkfehlern; danach nur noch per online-Event. */
const BACKOFF_MS = [2000, 10000, 30000];
const POLL_INTERVAL_MS = 60000;

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  const { api, mirror, outbox, store, onUnauthorized } = deps;

  let flushing = false;
  let backoffStage = 0;
  let backoffTimer: ReturnType<typeof setTimeout> | null = null;
  let intervalTimer: ReturnType<typeof setInterval> | null = null;
  let onlineListener: (() => void) | null = null;
  let offlineListener: (() => void) | null = null;

  async function refreshStore(): Promise<void> {
    const [exercises, sessions, outboxCount] = await Promise.all([
      mirror.getAllExercises(),
      mirror.getSessions(),
      outbox.count(),
    ]);
    store.setState({ exercises, sessions, outboxCount });
  }

  /**
   * Wendet die Op sofort auf den Mirror an (optimistic UI). Für Upserts wird
   * eine id im Payload garantiert, damit Mirror und Server dieselbe id sehen.
   */
  async function applyOptimistic(op: Operation): Promise<Operation> {
    if ((op.type === 'exercise.upsert' || op.type === 'session.upsert') && typeof op.payload.id !== 'string') {
      op = { ...op, payload: { ...op.payload, id: crypto.randomUUID() } };
    }
    const now = new Date().toISOString();

    switch (op.type) {
      case 'exercise.upsert': {
        const p = op.payload as unknown as {
          id: string;
          name: string;
          muscleGroup: Exercise['muscleGroup'];
          incrementKg: number;
          note?: string | null;
        };
        const existing = (await mirror.getAllExercises()).find((e) => e.id === p.id);
        await mirror.putExercise({
          id: p.id,
          name: p.name,
          muscleGroup: p.muscleGroup,
          incrementKg: p.incrementKg,
          note: p.note ?? null,
          deleted: false,
          createdAt: existing?.createdAt ?? now,
        });
        break;
      }
      case 'exercise.delete': {
        const id = (op.payload as { id: string }).id;
        const existing = (await mirror.getAllExercises()).find((e) => e.id === id);
        if (existing) await mirror.putExercise({ ...existing, deleted: true });
        break;
      }
      case 'session.upsert': {
        const p = op.payload as unknown as {
          id: string;
          exerciseId: string;
          sessionDate: string;
          note?: string | null;
          sets: { weightKg: number; reps: number }[];
        };
        const existing = (await mirror.getSessions()).find((s) => s.id === p.id);
        await mirror.putSession({
          id: p.id,
          exerciseId: p.exerciseId,
          sessionDate: p.sessionDate,
          note: p.note ?? null,
          deleted: false,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          sets: p.sets.map((s, i) => ({
            id: existing?.sets[i]?.id ?? crypto.randomUUID(),
            position: i + 1,
            weightKg: s.weightKg,
            reps: s.reps,
          })),
        });
        break;
      }
      case 'session.update': {
        const p = op.payload as { id: string; sessionDate?: string; note?: string | null };
        const existing = (await mirror.getSessions()).find((s) => s.id === p.id);
        if (existing) {
          await mirror.putSession({
            ...existing,
            sessionDate: p.sessionDate ?? existing.sessionDate,
            note: 'note' in op.payload ? (p.note ?? null) : existing.note,
            updatedAt: now,
          });
        }
        break;
      }
      case 'session.delete': {
        const id = (op.payload as { id: string }).id;
        const existing = (await mirror.getSessions()).find((s) => s.id === id);
        if (existing) await mirror.putSession({ ...existing, deleted: true });
        break;
      }
    }
    return op;
  }

  async function flush(): Promise<void> {
    if (!isOnline()) return;
    if (flushing) return;
    flushing = true;
    try {
      const ops = await outbox.all();
      let failed = false;
      for (const op of ops) {
        try {
          const { results } = await api.submitOperations([op]);
          const r = results[0];
          if (r && r.ok) {
            await outbox.remove(op.opId);
          } else {
            // Der Server lehnt die Op ab (z. B. Validation) – sie wird nie erfolgreich;
            // aus der Queue entfernen, sonst blockiert sie alle folgenden Ops.
            console.warn('Sync-Op abgelehnt und aus der Queue entfernt:', op.opId, r?.error);
            await outbox.remove(op.opId);
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) {
            onUnauthorized();
            return; // Ops bleiben in der Queue (nächste Chance nach erneutem Login)
          }
          failed = true;
          break; // Netzwerkfehler: Rest bleibt in der Queue
        }
      }
      await refreshStore();
      if (failed) scheduleBackoff();
      else backoffStage = 0;
    } finally {
      flushing = false;
    }
  }

  function scheduleBackoff(): void {
    if (backoffTimer !== null) return;
    if (backoffStage >= BACKOFF_MS.length) return; // nur noch online-Event
    const delay = BACKOFF_MS[backoffStage];
    backoffStage += 1;
    backoffTimer = setTimeout(() => {
      backoffTimer = null;
      void flush().catch(() => {});
    }, delay);
  }

  async function enqueue(op: Operation): Promise<void> {
    const withId = await applyOptimistic(op);
    await outbox.add(withId);
    await refreshStore();
    void flush().catch(() => {}); // fire-and-forget; Fehler überwacht der Backoff
  }

  async function pullSnapshot(): Promise<void> {
    // Noch nicht hochgeladene Änderungen nicht vom Server-Stand überschreiben
    // lassen – erst nach erfolgreichem Flush ersetzen.
    if ((await outbox.count()) > 0) return;
    const snapshot = await api.snapshot();
    await mirror.replaceAll(snapshot);
    await refreshStore();
  }

  async function start(): Promise<void> {
    store.setState({ online: isOnline() });
    // Review Focus 2+4: erst die eigene Outbox flusht, dann den Snapshot holen –
    // sonst würde der (alte) Server-Stand lokale, noch ungeflushte Änderungen überschreiben.
    await flush();
    try {
      await pullSnapshot();
    } catch {
      // offline oder Serverfehler – nächster Versuch im Intervall bzw. per online-Event
    }
    if (typeof window !== 'undefined') {
      onlineListener = () => {
        store.setState({ online: true });
        void flush().catch(() => {});
      };
      offlineListener = () => {
        store.setState({ online: false });
      };
      window.addEventListener('online', onlineListener);
      window.addEventListener('offline', offlineListener);
    }
    intervalTimer = setInterval(() => {
      if (!isOnline()) return;
      void outbox
        .count()
        .then((c) => {
          if (c === 0) void pullSnapshot().catch(() => {});
        })
        .catch(() => {});
    }, POLL_INTERVAL_MS);
  }

  function stop(): void {
    if (backoffTimer !== null) {
      clearTimeout(backoffTimer);
      backoffTimer = null;
    }
    if (intervalTimer !== null) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
    if (typeof window !== 'undefined') {
      if (onlineListener) window.removeEventListener('online', onlineListener);
      if (offlineListener) window.removeEventListener('offline', offlineListener);
    }
    onlineListener = null;
    offlineListener = null;
  }

  return { enqueue, flush, pullSnapshot, start, stop };
}