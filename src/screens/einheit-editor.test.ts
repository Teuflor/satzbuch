import { describe, it, expect } from 'vitest';
import { buildEinheitUpdatePayload } from './einheit-editor.js';
import type { SessionWithSets } from '../../shared/types.js';

const SESSION_ID = '40e196ba-881b-495b-bb87-fd46c3f9a79a';

const session: SessionWithSets = {
  id: SESSION_ID,
  exerciseId: 'e-hip',
  sessionDate: '2026-12-04',
  note: 'Alt Notiz',
  deleted: false,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
  sets: [{ id: 'set-1', position: 1, weightKg: 60, reps: 8 }],
};

describe('buildEinheitUpdatePayload', () => {
  it('baut eine session.update-Operation mit der Session-id', () => {
    const op = buildEinheitUpdatePayload(session, { sessionDate: '2026-12-20', note: 'Neue Notiz' });
    expect(op.type).toBe('session.update');
    expect(op.opId).toBeTruthy();
    expect(op.payload.id).toBe(SESSION_ID);
    expect(op.payload.sessionDate).toBe('2026-12-20');
    expect(op.payload.note).toBe('Neue Notiz');
  });

  it('lehnt ein ungültiges Datum ab (Schema wirft)', () => {
    expect(() => buildEinheitUpdatePayload(session, { sessionDate: '13.12.2026', note: null })).toThrow();
  });

  it('leere Notiz → note:null', () => {
    const op = buildEinheitUpdatePayload(session, { sessionDate: '2026-12-20', note: null });
    expect(op.payload.note).toBeNull();
  });
});