import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { createOutbox } from './outbox.js';
import type { Operation } from '../../shared/types.js';

let n = 0;
const nextDb = (): string => `satzbuch-outbox-test-${++n}`;

const op = (opId: string): Operation => ({ opId, type: 'exercise.delete', payload: { id: opId } });

describe('outbox', () => {
  it('add/all/count in Einfüge-Reihenfolge', async () => {
    const outbox = createOutbox(nextDb());
    await outbox.add(op('o1'));
    await outbox.add(op('o2'));
    await outbox.add(op('o3'));
    expect((await outbox.all()).map((o) => o.opId)).toEqual(['o1', 'o2', 'o3']);
    expect(await outbox.count()).toBe(3);
  });

  it('remove entfernt die angegebene op', async () => {
    const outbox = createOutbox(nextDb());
    await outbox.add(op('o1'));
    await outbox.add(op('o2'));
    await outbox.add(op('o3'));
    await outbox.remove('o2');
    expect((await outbox.all()).map((o) => o.opId)).toEqual(['o1', 'o3']);
    expect(await outbox.count()).toBe(2);
  });

  it('remove von unbekannter opId ist kein Fehler', async () => {
    const outbox = createOutbox(nextDb());
    await outbox.add(op('o1'));
    await outbox.remove('fremd');
    expect(await outbox.count()).toBe(1);
  });

  it('add nach remove hängt ans Ende', async () => {
    const outbox = createOutbox(nextDb());
    await outbox.add(op('o1'));
    await outbox.add(op('o2'));
    await outbox.remove('o1');
    await outbox.add(op('o3'));
    expect((await outbox.all()).map((o) => o.opId)).toEqual(['o2', 'o3']);
  });

  it('clear leert die Warteschlange', async () => {
    const outbox = createOutbox(nextDb());
    await outbox.add(op('o1'));
    await outbox.add(op('o2'));
    await outbox.clear();
    expect(await outbox.count()).toBe(0);
    expect(await outbox.all()).toEqual([]);
  });

  it('Persistenz: eine zweite Instanz mit gleichem Namen sieht dieselben Ops', async () => {
    const name = nextDb();
    const a = createOutbox(name);
    await a.add(op('o1'));
    await a.add(op('o2'));
    const b = createOutbox(name);
    expect((await b.all()).map((o) => o.opId)).toEqual(['o1', 'o2']);
  });

  it('Payload bleibt erhalten', async () => {
    const outbox = createOutbox(nextDb());
    const payload = { name: 'Bankdrücken', muscleGroup: 'Brust', incrementKg: 2.5 };
    await outbox.add({ opId: 'o1', type: 'exercise.upsert', payload });
    const [first] = await outbox.all();
    expect(first).toEqual({ opId: 'o1', type: 'exercise.upsert', payload });
  });
});