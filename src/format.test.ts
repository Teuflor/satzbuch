import { describe, it, expect } from 'vitest';
import {
  formatKg,
  formatDateLabel,
  formatWeekday,
  formatRelativeDays,
  formatTodayLabel,
  formatFullDateLabel,
  formatTrend,
} from './format.js';

describe('formatKg', () => {
  it('nutzt Dezimalkomma ohne überflüssige Nullen', () => {
    expect(formatKg(52.5)).toBe('52,5');
    expect(formatKg(60)).toBe('60');
    expect(formatKg(52.25)).toBe('52,25');
    expect(formatKg(0)).toBe('0');
  });
});

describe('formatDateLabel', () => {
  it('formatiert „2026-12-04" als „4.12."', () => {
    expect(formatDateLabel('2026-12-04')).toBe('4.12.');
  });
  it('lässt führende Nullen weg', () => {
    expect(formatDateLabel('2026-01-09')).toBe('9.1.');
  });
});

describe('formatWeekday', () => {
  it('kennt den echten Wochentag (4.12.2026 ist ein Freitag)', () => {
    expect(new Date(2026, 11, 4).getDay()).toBe(5);
    expect(formatWeekday('2026-12-04')).toBe('Fr');
  });
  it('kennt Montag', () => {
    expect(formatWeekday('2026-12-07')).toBe('Mo');
  });
});

describe('formatRelativeDays', () => {
  const now = new Date(2026, 11, 11, 12, 0);

  it('„heute" für das heutige Datum', () => {
    expect(formatRelativeDays('2026-12-11', now)).toBe('heute');
  });
  it('„gestern" für gestern', () => {
    expect(formatRelativeDays('2026-12-10', now)).toBe('gestern');
  });
  it('„vor n Tagen" für ältere Daten', () => {
    expect(formatRelativeDays('2026-12-08', now)).toBe('vor 3 Tagen');
    expect(formatRelativeDays('2026-11-11', now)).toBe('vor 30 Tagen');
  });
  it('zukünftige Daten → „heute"', () => {
    expect(formatRelativeDays('2026-12-20', now)).toBe('heute');
  });
});

describe('formatTodayLabel', () => {
  it('„Heute, 11. Dez"', () => {
    expect(formatTodayLabel(new Date(2026, 11, 11))).toBe('Heute, 11. Dez');
  });
});

describe('formatFullDateLabel', () => {
  it('„Freitag, 11. Dezember" (echter Wochentag, langer Monatsname)', () => {
    expect(formatFullDateLabel(new Date(2026, 11, 11))).toBe('Freitag, 11. Dezember');
  });
});

describe('formatTrend', () => {
  it('positiv: „+2,5 kg"', () => {
    expect(formatTrend(2.5)).toBe('+2,5 kg');
  });
  it('negativ: Minuszeichen U+2212 wie im Mockup', () => {
    expect(formatTrend(-2.5)).toBe('\u22122,5 kg');
  });
  it('null: „–"', () => {
    expect(formatTrend(null)).toBe('–');
  });
  it('0: „± 0"', () => {
    expect(formatTrend(0)).toBe('± 0');
  });
});