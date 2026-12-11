const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'] as const;
const MONTHS_LONG = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const;

/** „2026-12-04" → lokales Date (Mitternacht), ohne Zeitzonen-Falle. */
function parseIsoDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Gewicht mit Dezimalkomma, max. 2 Stellen, keine überflüssigen Nullen: 52.5 → „52,5", 60 → „60". */
export function formatKg(n: number): string {
  return String(n).replace('.', ',');
}

/** „2026-12-04" → „4.12." (wie im Mockup). */
export function formatDateLabel(iso: string): string {
  const d = parseIsoDate(iso);
  return `${d.getDate()}.${d.getMonth() + 1}.`;
}

/** Echter deutscher Wochentag (Mo Di Mi Do Fr Sa So) für ein ISO-Datum. */
export function formatWeekday(iso: string): string {
  return WEEKDAYS_SHORT[parseIsoDate(iso).getDay()];
}

/** „heute" / „gestern" / „vor n Tagen"; zukünftige Daten zählen als „heute". */
export function formatRelativeDays(iso: string, now: Date): string {
  const d = parseIsoDate(iso);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diffDays <= 0) return 'heute';
  if (diffDays === 1) return 'gestern';
  return `vor ${diffDays} Tagen`;
}

/** „Heute, 11. Dez" (Kopfzeile Übersicht). */
export function formatTodayLabel(now: Date): string {
  return `Heute, ${now.getDate()}. ${MONTHS_SHORT[now.getMonth()]}`;
}

/** „Freitag, 11. Dezember" (Kopfzeile Verlauf, echter Wochentag). */
export function formatFullDateLabel(now: Date): string {
  return `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()}. ${MONTHS_LONG[now.getMonth()]}`;
}

/** Trend-Anzeige: „+2,5 kg", „−2,5 kg" (U+2212 wie im Mockup), null → „–", 0 → „± 0". */
export function formatTrend(kg: number | null): string {
  if (kg === null) return '–';
  if (kg === 0) return '± 0';
  const sign = kg > 0 ? '+' : '\u2212';
  return `${sign}${formatKg(Math.abs(kg))} kg`;
}