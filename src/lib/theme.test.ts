import { describe, expect, it } from 'vitest';
import { THEME_KEY, loadThemePref, resolveTheme, saveThemePref, type ThemeStorage } from './theme.js';

function memoryStorage(initial: Record<string, string> = {}): ThemeStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

describe('theme', () => {
  it('liefert ohne gespeicherte Wahl „system“', () => {
    expect(loadThemePref(memoryStorage())).toBe('system');
  });

  it('ignoriert unbekannte Werte', () => {
    expect(loadThemePref(memoryStorage({ [THEME_KEY]: 'lila' }))).toBe('system');
  });

  it('speichert hell/dunkel und entfernt den Eintrag bei „system“', () => {
    const storage = memoryStorage();
    saveThemePref(storage, 'dark');
    expect(storage.data[THEME_KEY]).toBe('dark');
    expect(loadThemePref(storage)).toBe('dark');
    saveThemePref(storage, 'system');
    expect(THEME_KEY in storage.data).toBe(false);
  });

  it('übersteht gesperrten Speicher', () => {
    const broken: ThemeStorage = {
      getItem: () => {
        throw new Error('gesperrt');
      },
      setItem: () => {
        throw new Error('gesperrt');
      },
      removeItem: () => {
        throw new Error('gesperrt');
      },
    };
    expect(loadThemePref(broken)).toBe('system');
    expect(() => saveThemePref(broken, 'dark')).not.toThrow();
  });

  it('löst „system“ nach der iOS-Einstellung auf', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
