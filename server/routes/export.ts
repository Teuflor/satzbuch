import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';

/** CSV-Zelle: Anführungszeichen nur wenn nötig (Semikolon, Quote, Zeilenumbruch); `"` wird verdoppelt. */
export function csvCell(s: string): string {
  if (/[;"\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 52.5 → „52,5", 60 → „60" (Dezimalkomma für Excel, ohne Nachkomma-Reste). */
function formatWeight(w: number): string {
  return String(w).replace('.', ',');
}

interface ExportRow {
  session_id: string;
  session_date: string;
  name: string;
  muscle_group: string;
  position: number;
  weight_kg: number;
  reps: number;
  note: string | null;
}

export function exportRoutes(app: FastifyInstance, deps: { db: Db }): void {
  const { db } = deps;

  app.get('/api/export.csv', async (_request, reply) => {
    const rows = db
      .prepare(
        `SELECT s.id AS session_id, s.session_date, e.name, e.muscle_group, st.position, st.weight_kg, st.reps, s.note
         FROM training_sessions s
         JOIN exercises e ON e.id = s.exercise_id
         JOIN sets st ON st.session_id = s.id
         WHERE s.deleted = 0 AND e.deleted = 0
         ORDER BY s.session_date DESC, e.name COLLATE NOCASE ASC, st.position ASC`,
      )
      .all() as ExportRow[];

    const lines: string[] = ['Datum;Übung;Muskelgruppe;Satz;Gewicht (kg);Wiederholungen;Notiz'.split(';').map(csvCell).join(';')];
    let lastSessionId: string | null = null;
    for (const r of rows) {
      const note = r.session_id === lastSessionId ? '' : (r.note ?? '');
      lastSessionId = r.session_id;
      lines.push(
        [r.session_date, r.name, r.muscle_group, String(r.position), formatWeight(r.weight_kg), String(r.reps), note]
          .map(csvCell)
          .join(';'),
      );
    }

    reply
      .type('text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="satzbuch-export.csv"');
    return `\uFEFF${lines.join('\n')}`;
  });
}