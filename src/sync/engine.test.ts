import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSyncEngine, type SyncEngine, type EngineStore } from './engine.js';
import { createMirror, type Mirror } from './mirror.js';
import { createOutbox, type Outbox } from './outbox.js';
import { ApiError, type ApiClient } from '../api.js';
import type { AppState } from '../store.js';
import type { Operation, SessionWithSets, Snapshot } from '../../shared/types.js';

let dbN = 0;
const nextDb = (): string => `satzbuch-engine-test-${++dbN}`;

interface FakeStore {
  getState(): Record<string, unknown>;
  setState(patch: Record<string, unknown>): void;
  subscribe(fn: () => void): () => void;
}

function fakeStore(): EngineStore {
  let state: AppState = {
    person: null,
    exercises: [],
    sessions: [],
    online: true,
    outboxCount: 0,
    route: { name: 'uebersicht' },
  };
  return {
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    subscribe: () => () => {},
  };
}

const emptySnapshot = (): Snapshot => ({
  serverTime: '2026-12-11T10:00:00.000Z',
  exercises: [],
  sessions: [],
  deletedExerciseIds: [],
  deletedSessionIds: [],
});

const sessionOp = (id: string, date = '2026-12-10'): Operation => ({
  opId: `op-${id}`,
  type: 'session.upsert',
  payload: { id, exerciseId: 'e1', sessionDate: date, sets: [{ weightKg: 50, reps: 10 }] },
});

/** Echtes setTimeout (vor fake timers gecapt), um echte Loop-Runden zu ermöglichen. */
const realSetTimeout = globalThis.setTimeout;

/** Pollt bis zum Timeout (echtzeitbasiert – unabhängig von IDB-Internas). */
async function waitFor(cond: () => boolean | Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (await cond()) return;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: Timeout');
    await new Promise((r) => setTimeout(r, 5));
  }
}

interface Harness {
  engine: SyncEngine;
  mirror: Mirror;
  outbox: Outbox;
  store: EngineStore;
  submitCalls: Operation[][];
  /** Gibt die ausstehende submitOperations-Antwort frei (null = sofort ok). */
  release: (() => void) | null;
  onUnauthorized: ReturnType<typeof vi.fn<() => void>>;
}

function harness(opts: { submitMode?: 'ok' | 'controlled' | 'network-error' | 'unauthorized' } = {}): Harness {
  const mode = opts.submitMode ?? 'ok';
  const submitCalls: Operation[][] = [];
  let release: (() => void) | null = null;
  const onUnauthorized = vi.fn((): void => {});

  const api = {
    async submitOperations(operations: Operation[]) {
      submitCalls.push(operations);
      if (mode === 'network-error') throw new TypeError('fetch failed');
      if (mode === 'unauthorized') throw new ApiError(401, 'unauthenticated', 'Nicht angemeldet.');
      if (mode === 'controlled') {
        return new Promise((resolve) => {
          release = () => resolve({ results: operations.map((op) => ({ opId: op.opId, ok: true })) });
        });
      }
      return { results: operations.map((op) => ({ opId: op.opId, ok: true })) };
    },
    async snapshot() {
      return emptySnapshot();
    },
  } as unknown as ApiClient;

  const mirror = createMirror(nextDb());
  const outbox = createOutbox(nextDb());
  const store = fakeStore();
  const engine = createSyncEngine({ api, mirror, outbox, store, onUnauthorized });
  liveEngines.push(engine);
  return { engine, mirror, outbox, store, submitCalls, get release() { return release; }, set release(v) { release = v; }, onUnauthorized };
}

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', new EventTarget());
});

const liveEngines: SyncEngine[] = [];

afterEach(() => {
  for (const e of liveEngines.splice(0)) e.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sync-engine', () => {
  it('enqueue wirkt optimistisch auf den Mirror; flush leert die Outbox', async () => {
    const h = harness({ submitMode: 'controlled' });
    await h.engine.enqueue(sessionOp('s1'));

    // Optimistisch: Mirror + Store haben die Einheit sofort, Flush hängt an der offenen Antwort.
    expect(await h.mirror.getSessions()).toHaveLength(1);
    expect(h.store.getState().outboxCount).toBe(1);
    await waitFor(() => h.submitCalls.length === 1);

    h.release?.();
    await waitFor(async () => (await h.outbox.count()) === 0);
    expect(await h.mirror.getSessions()).toHaveLength(1); // unverändert
  });

  it('start() flusht VOR dem Snapshot (Review Focus 2+4)', async () => {
    const h = harness();
    const order: string[] = [];
    const serverSessions: SessionWithSets[] = [];
    const api = {
      async submitOperations(operations: Operation[]) {
        order.push('submit');
        for (const op of operations) {
          if (op.type === 'session.upsert') {
            const p = op.payload as { id: string; exerciseId: string; sessionDate: string; sets: { weightKg: number; reps: number }[] };
            serverSessions.push({
              id: p.id,
              exerciseId: p.exerciseId,
              sessionDate: p.sessionDate,
              note: null,
              deleted: false,
              createdAt: '2026-12-10T10:00:00.000Z',
              updatedAt: '2026-12-10T10:00:00.000Z',
              sets: p.sets.map((s, i) => ({ id: `set-${p.id}-${i}`, position: i + 1, weightKg: s.weightKg, reps: s.reps })),
            });
          }
        }
        return { results: operations.map((op) => ({ opId: op.opId, ok: true })) };
      },
      async snapshot() {
        order.push('snapshot');
        // Der Snapshot spiegelt den Server-Zustand zum Zeitpunkt des Abrufs.
        return { ...emptySnapshot(), sessions: [...serverSessions] };
      },
    } as unknown as ApiClient;

    // Engine mit diesem api neu bauen (Harness-Api ersetzen).
    const engine = createSyncEngine({
      api,
      mirror: h.mirror,
      outbox: h.outbox,
      store: h.store,
      onUnauthorized: h.onUnauthorized,
    });
    await h.outbox.add(sessionOp('s-local'));
    await engine.start();

    expect(order).toEqual(['submit', 'snapshot']);
    const sessions = await h.mirror.getSessions();
    expect(sessions.map((s) => s.id)).toContain('s-local');
    engine.stop();
  });

  it('offline: flush sendet nichts; online-Event sendet nachträglich', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const h = harness();
    const win = window as unknown as EventTarget;
    await h.engine.start(); // registriert den online-Listener

    await h.engine.enqueue(sessionOp('s1'));
    await h.engine.flush();
    expect(h.submitCalls).toHaveLength(0);
    expect(await h.outbox.count()).toBe(1);

    vi.stubGlobal('navigator', { onLine: true });
    win.dispatchEvent(new Event('online'));
    await waitFor(() => h.submitCalls.length === 1);
    await waitFor(async () => (await h.outbox.count()) === 0);
  });

  it('401 beim flush → onUnauthorized, Ops bleiben in der Queue (Review Focus 4)', async () => {
    const h = harness({ submitMode: 'unauthorized' });
    await h.outbox.add(sessionOp('s1'));
    await h.outbox.add(sessionOp('s2'));
    await h.engine.flush();

    expect(h.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(h.submitCalls).toHaveLength(1); // Abbruch nach dem ersten Fehler
    expect(await h.outbox.count()).toBe(2); // bleiben drin
  });

  it('Netzwerkfehler → Backoff: zweiter Versuch erst nach Timer', async () => {
    // Nur setTimeout fake – fake-indexeddb scheduling läuft über setImmediate.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const h = harness({ submitMode: 'network-error' });
    await h.outbox.add(sessionOp('s1'));

    await h.engine.flush();
    expect(h.submitCalls).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(h.submitCalls).toHaveLength(1); // 2s-Backoff läuft noch

    await vi.advanceTimersByTimeAsync(1500);
    // Echte Loop-Runde lassen: Der Backoff-timer-Callback stößt IDB-Lesungen über setImmediate an.
    await new Promise((r) => realSetTimeout(r, 10));
    expect(h.submitCalls).toHaveLength(2); // nach 2s: zweiter Versuch
  });

  it('doppelte opId wird clientseitig NICHT deduplt; Server ist idempotent', async () => {
    const h = harness({ submitMode: 'controlled' });
    const op = sessionOp('s1');
    await h.engine.enqueue(op); // optimistisch → Mirror 1
    await waitFor(() => h.submitCalls.length === 1);
    h.release?.();
    await waitFor(async () => (await h.outbox.count()) === 0);

    // „Doppeltes Speichern": gleiche opId erneut in die Queue.
    await h.outbox.add(op);
    expect(await h.outbox.count()).toBe(1);
    const flushPromise = h.engine.flush(); // controlled: hängt an der offenen Antwort
    await waitFor(() => h.submitCalls.length === 2); // keine Dedupe
    h.release?.();
    await flushPromise;
    expect(await h.outbox.count()).toBe(0); // server-idempotent: weg
    expect(await h.mirror.getSessions()).toHaveLength(1);
  });
});