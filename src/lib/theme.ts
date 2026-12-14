/**
 * Darstellung: Automatisch (folgt iOS), Hell oder Dunkel.
 *
 * Die Wahl liegt nur im Browser (localStorage) – sie ist eine Geräte-
 * Einstellung, keine Kontodaten. `public/theme-init.js` setzt das
 * `data-theme`-Attribut schon vor dem ersten Zeichnen (kein heller Blitz);
 * hier läuft der Rest: Umschalten, theme-color, Reaktion auf iOS-Wechsel.
 */

export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'satzbuch.theme';
export const THEME_PREFS: readonly ThemePref[] = ['system', 'light', 'dark'];
export const THEME_LABELS: Record<ThemePref, string> = {
  system: 'Automatisch',
  light: 'Hell',
  dark: 'Dunkel',
};

/** Statusleisten-/Hintergrundfarbe je Modus (= --bg in styles.css). */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#f4f5f7',
  dark: '#0f1115',
};

export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadThemePref(storage: ThemeStorage): ThemePref {
  try {
    const value = storage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePref(storage: ThemeStorage, pref: ThemePref): void {
  try {
    if (pref === 'system') storage.removeItem(THEME_KEY);
    else storage.setItem(THEME_KEY, pref);
  } catch {
    // Speicher gesperrt – Wahl gilt dann nur bis zum Neustart.
  }
}

export function resolveTheme(pref: ThemePref, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
}

/** data-theme setzen (nur bei fester Wahl) und theme-color anpassen. */
export function applyTheme(pref: ThemePref): void {
  const html = document.documentElement;
  if (pref === 'system') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', pref);

  const resolved = resolveTheme(pref, systemPrefersDark());
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = THEME_COLORS[resolved];
}

/** Beim App-Start: gespeicherte Wahl anwenden und iOS-Wechsel verfolgen. */
export function initTheme(storage: ThemeStorage): void {
  applyTheme(loadThemePref(storage));
  if (typeof window.matchMedia !== 'function') return;
  window.matchMedia(DARK_QUERY).addEventListener('change', () => {
    applyTheme(loadThemePref(storage));
  });
}

export function setTheme(storage: ThemeStorage, pref: ThemePref): void {
  saveThemePref(storage, pref);
  applyTheme(pref);
}
