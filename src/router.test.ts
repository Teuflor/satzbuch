import { describe, it, expect } from 'vitest';
import { parseHash } from './router.js';

describe('parseHash', () => {
  it('leerer Hash → Übersicht', () => {
    expect(parseHash('')).toEqual({ name: 'uebersicht' });
  });

  it('„/" → Übersicht', () => {
    expect(parseHash('/')).toEqual({ name: 'uebersicht' });
  });

  it('„#/uebung/<id>" → Übung mit id', () => {
    expect(parseHash('#/uebung/abc-123')).toEqual({ name: 'uebung', exerciseId: 'abc-123' });
  });

  it('uuid-Pfad → Übung', () => {
    const id = '40e196ba-881b-495b-bb87-fd46c3f9a79a';
    expect(parseHash(`#/uebung/${id}`)).toEqual({ name: 'uebung', exerciseId: id });
  });

  it('„#/einstellungen" → Einstellungen', () => {
    expect(parseHash('#/einstellungen')).toEqual({ name: 'einstellungen' });
  });

  it('unbekanntes Routes → Übersicht', () => {
    expect(parseHash('#/unbekannt')).toEqual({ name: 'uebersicht' });
    expect(parseHash('#/uebung/')).toEqual({ name: 'uebersicht' });
    expect(parseHash('#/uebung/a/b')).toEqual({ name: 'uebersicht' });
  });
});