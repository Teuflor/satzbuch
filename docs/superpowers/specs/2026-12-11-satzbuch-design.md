# Satzbuch – Technisches Design

Stand: 11. Dezember 2026

Setzt um: **KONZEPT.md** (Produktkonzept, dort Unter Abschnitten „Entschieden" bereits festgelegt) und die visuellen Mockups in **„Gewichts-Tracker – Konzept.html"** (Screens 1–3, Design-Tokens). Dieses Dokument legt das „Wie" fest: Architektur, Schnittstellen, Entscheidungen, die das Konzept offen lässt.

## Intent & Warum

Persönliche Trainings-App fürs iPhone: jede Übung hat ihr eigenes „Trainingsbuch". In 5 Sekunden eintragbar (Sätze vom letzten Mal vorausgefüllt), Fortschritt auf einen Blick (Diagramm, Bestwert, Plus seit Start), fühlt sich an wie eine native App (Home-Bildschirm, Vollbild, funktioniert ohne Empfang). Daten liegen auf dem eigenen Oracle-VPS, nicht bei Dritten.

## Goals

- **G1 – Die drei Screens aus den Mockups**, auf Deutsch, mit den Mockup-Design-Tokens (Farben, Fonts, Layout, 390×844-Maßgeblichkeit).
- **G2 – Schnell erfassen:** Bottom Sheet, letzter Einheit vorausgefüllt, große +/−-Tasten, Datum automatisch.
- **G3 – Fortschritt:** Verlauf mit Kennzahlen (zuletzt max., Bestwert, Plus seit Start), Liniendiagramm (1 M/3 M/1 J/Alle), Einheiten-Liste mit Sätzen (`50×12 · 55×10 · 60×8`).
- **G4 – Wie eine App:** installierbare PWA (Manifest, Icon, Vollbild), Offline-fähig: Daten liegen lokal, Einträge werden synchronisiert, sobald Netz da ist.
- **G5 – Eigener Server:** ein Docker-Container (App + API + SQLite), Caddy als Reverse Proxy für HTTPS mit automatischem Zertifikat, Daten-Volume = Sicherungskopie.
- **G6 – Anmeldung:** Passkey (WebAuthn) als Hauptweg, Passwort als Reserve, Gerät 1 Jahr angemeldet, Login-Bremse.
- **G7 – CSV-Export** jederzeit, damit Daten nie in der App gefangen sind.
- **G8 – Startliste:** 20 Übungen in Muskelgruppen, frei anpassbar (umbenennen, löschen, eigene anlegen).

## Non-Goals (dieser Build)

- **Garmin-Import** – im Konzept ausdrücklich „Später · Nice to have". Schema hält `person.garmin_*`-Platz frei, Implementierung entfällt.
- **Zweite Person im UI** – Datenmodell ist vorbereitet (`person_id` überall), aber UI/Onboarding bleibt auf eine Person zugeschnitten.
- Native iOS-App, Push-Benachrichtigungen, Social-Features, Import alter Werte (Konzept: „die App startet frisch").
- Multi-Tenant, Organization, Rollen/Rechte.

## Anti-Goals

- Keine schweren Frameworks/Dependencies ohne Mehrwert (drei Screens, ein Nutzer).
- Kein externer Dienst-Zwang (kein Firebase & Co.), keine Telemetrie.
- Keine Konflikt-Auflösungs-Engine für Multigebrauch like CRDTs – Single-User-App, einfache Policy reicht (siehe „Sync").

## Constraints

- **iOS Safari ≥ 16** (Passkeys in Home-Bildschirm-Apps), PWA-Installation über „Zum Home-Bildschirm".
- **Ein Docker-Container** für App+API+DB; Caddy läuft als zweiter Service derselben Compose (im Konzept unter „Server: eigener Oracle-VPS" + „Alles in einem Docker-Container" für die Daten-App).
- Auf dem VPS sind nur **Ports 80 und 443** offen; nur HTTPS (Caddy erzwingt Redirect).
- SQLite-Datei liegt im Docker-Volume (`/data`).
- **Deutsch** als einzige UI-Sprache. Im UI Dezimalkomma („52,5"), in API/JSON Punkt („52.5").
- Node 22 (LTS) als Runtime im Container.

## Ansätze (erwogen)

| Ansatz | Kurzzifikation | Bewertung |
|---|---|---|
| **A – TypeScript durchgehend (gewählt)** | Node 22 + Fastify + better-sqlite3 (Server), Vanilla-TS + Vite (Client), geteilte Typen + Zod-Schemas in `shared/` | Eine Sprache, Typen zwischen Client/Server geteilt, ein Runtime im Container, kleine Dependencies. Gewählt. |
| B – Go-Backend + TS-Frontend | Kompakter Single-Binary-Server | Würde funktionieren, heißt aber zwei Sprachen und doppelte DTO-Pflege. Für eine Personen-App nicht wert. |
| C – React/Vue-Frontend | Framework-Komponenten | Mehr Build-Komplexität und Dependencies für drei Screens; die Mockups sind schlichtes HTML. Vanilla-TS reicht, Diagramm ist handgebautes SVG wie in den Mockups. |
| D – Offline-Vollsync (CRDT/mehrfach-Geräte-Konflikte) | Operationen konfliktfrei zusammenführen | Übertrieben für eine Person. Outbox + Snapshot + last-write-wins deckt „zischen offline, später syncen" ab. |
| E – Native App (Swift) | — | Vom Konzept ausgeschlossen (PWA). |

## Architektur

```
iPhone (installierte PWA)
┌────────────────────────────────────────────────┐
│ Vanilla-TS-SPA (Vite-Build)                    │
│  Screens: Übersicht · Übung/Verlauf · Eintragen│
│  Store ── IndexedDB-Spiegel (Daten + Outbox)   │
│  Service Worker: App-Shell-Cache               │
└──────────────┬─────────────────────────────────┘
               │ REST/JSON, Cookie-Session, HTTPS
┌──────────────▼─────────────┐      ┌───────────┐
│ Caddy (TLS, Redirect 80→443)│     │ Docker-    │
│        │                    │     │ Volume /data
│ ┌──────▼─────────────────┐  │     └─────┬─────┘
│ │ Fastify (Node 22)      │  │           │
│ │  /api/auth/*           │  │     ┌─────▼─────┐
│ │  /api/exercises        │  │     │ SQLite    │
│ │  /api/sessions         │  │     │ satzbuch.db│
│ │  /api/sync/*           │  │     └───────────┘
│ │  /api/export.csv       │  │
│ │  statisch: dist/       │  │
│ └────────────────────────┘  │
└─────────────────────────────┘
```

Ein Container (`satzbuch-app`) bedient SPA-Statik **und** API auf Port 8080; `caddy` proxyt 80/443 dorthin. Datenbank: `/data/satzbuch.db` im Volume.

### Frontend (Verzeichnisstruktur)

```
src/
  main.ts               Boot: Store laden, Router starten
  router.ts             Hash-Routing: #/ , #/uebung/<id> ; Sheets als Overlay-State
  api.ts                fetch-Wrapper: JSON, Cookie, Fehler als ApiError
  store.ts              Zentraler State (Subscription), abgeleitet aus Spiegel
  sync/
    mirror.ts           IndexedDB-Kapsel (exercises, sessions, meta)
    outbox.ts           Warteschlange lokaler Operationen (persistiert)
    engine.ts           Online-Erkennung, Snapshot-Holen, Outbox-Flush, Merge
  screens/
    auth.ts             Setup (bei 0 Personen) + Login (Passkey/Passwort)
    uebersicht.ts       Screen 1
    uebung.ts           Screen 2 (Übung & Verlauf)
    eintragen.ts        Screen 3 (Bottom Sheet)
    uebung-editor.ts    Neue/bearbeiten Übung (Name, Gruppe, Schrittweite, Notiz)
    einstellungen.ts    Passkeys, CSV-Export, Abmelden, Info
  components/
    chart.ts            SVG-Punkte berechnen (pure, getestet) + Render-Helfer
    sheet.ts            Bottom-Sheet-Basis (Drag-Handle, Backdrop, Schließen)
    stepper.ts          +/−-Zeile (Gewicht/Wdh.) wie in Mockup
  format.ts             Dezimalkomma, Datum „Do 4.12.", „vor 7 Tagen" (pure)
  styles.css            Design-Tokens als CSS-Variablen (aus Mockups)
public/
  icons/                icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png
scripts/
  generate-icons.mjs    erzeugt PNG-Icons aus icon.svg (@resvg/resvg-js, Dev-Dependency)
```

**Design-Tokens (aus den Mockups, wörtlich):**
Hintergrund `#F4F5F7`, Karten `#FFFFFF` mit Rand `#E3E5EA`, Text `#16181D`, Sekundär `#5E6470`, Akzent `#5747D6`, Hellakzent `#ECE9FC`/Text `#4536B8`, Erfolg `#1F7A50`, Dunkle Karte `#16181D` (Text `#FFFFFF`, Sekundär `#C9CCD4`), Bestwert-Gold `#9A6A00`/Banner `#FFF6DC`/Trophäe `#F2C14E`. Fonts: **Inter** (UI), **Space Grotesk** (Überschriften & Zahlen) – gebundelt über `@fontsource/inter` + `@fontsource/space-grotesk` (funktioniert offline, keine externen Requests).

**Fonts/PWA:** `vite-plugin-pwa` (generateSW) precached die App-Shell, `navigateFallback: index.html`. API-Antworten werden **nicht** gecached (Daten liegen im IndexedDB-Spiegel).

### Backend (Verzeichnisstruktur)

```
server/
  index.ts        Bootstrap: Fastify-Instanz, statisch, Listen, Graceful Shutdown
  app.ts          buildApp(): Routen+Plugins registrieren (für Tests via inject)
  config.ts       Env: PORT (8080), DATA_DIR (/data), COOKIE_SECURE (Prod true, Dev false), TRUST_PROXY, RP_ID (WebAuthn Relying-Party, aus Domain abgeleitet; Dev: localhost)
  db.ts           SQLite öffnen (better-sqlite3), Migrationen, Transaktionen
  migrations.ts   Geordnete SQL-Schritte, Tabelle schema_meta(version)
  seed.ts         Grundliste: 20 Übungen (nur beim ersten Start, leere exercises-Tabelle)
  routes/
    auth.ts       /api/auth/*
    exercises.ts  /api/exercises*
    sessions.ts   /api/sessions*
    sync.ts       /api/sync/*
    export.ts     /api/export.csv
  lib/
    passwords.ts  scrypt-Hash/Verify (node:crypto)
    session.ts    Session-Tokens erzeugen/prüfen (Tabelle auth_sessions)
    passkeys.ts   WebAuthn-Beginn-/Finish-Logik (@simplewebauthn/server)
    lockout.ts    Fehlversuchs-Zähler (Tabelle login_attempts)
    errors.ts     ApiError + Error-Handler → {"error":{"code","message"}}
shared/
  types.ts        DTOs (Exercise, SessionWithSets, Person, Snapshot, Operation, …)
  schemas.ts      Zod-Schemas für alle Inputs (Client + Server nutzen dieselben)
```

**Validierung:** Zod (`shared/schemas.ts`) – Server prüft jeden Input; Client nutzt dieselben Schemas für Formular-Feedback.

### Datenmodell (SQLite)

```sql
persons(id TEXT PK, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)
exercises(id TEXT PK, person_id TEXT NOT NULL REFERENCES persons(id),
  name TEXT NOT NULL, muscle_group TEXT NOT NULL,
  increment_kg REAL NOT NULL, note TEXT,
  deleted INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)
training_sessions(id TEXT PK, exercise_id TEXT NOT NULL REFERENCES exercises(id),
  person_id TEXT NOT NULL REFERENCES persons(id),
  session_date TEXT NOT NULL,            -- 'YYYY-MM-DD' (lokales Datum des Clients)
  note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0)
sets(id TEXT PK, session_id TEXT NOT NULL REFERENCES training_sessions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, weight_kg REAL NOT NULL, reps INTEGER NOT NULL)
-- Auth
password_credentials(person_id TEXT PK REFERENCES persons(id), hash TEXT NOT NULL, salt TEXT NOT NULL)
passkeys(id TEXT PK, person_id TEXT NOT NULL REFERENCES persons(id),
  credential_id TEXT UNIQUE NOT NULL, public_key TEXT NOT NULL,
  counter INTEGER NOT NULL, nickname TEXT, created_at TEXT NOT NULL)
auth_sessions(token_hash TEXT PK, person_id TEXT NOT NULL REFERENCES persons(id),
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL)
login_attempts(key TEXT PK,                  -- 'login:<name>' oder '<ip>'
  fails INTEGER NOT NULL, locked_until TEXT)
-- Sync
applied_ops(op_id TEXT PK, applied_at TEXT NOT NULL)
schema_meta(version INTEGER PK)
```

Felder/Bereiche:
- `weight_kg`: ≥ 0, max. 2 Nachkommastellen (Speicher: REAL). UI tastet in `increment_kg`-Schritten (Default der Übungen: 2,5).
- `reps`: Ganzzahl 1–999.
- `muscle_group`: fixer Wertekatalog `Beine | Po | Rücken | Brust | Schultern | Arme` (Mockup-Chips + Arme aus Grundliste). Filter-Chips werden aus den vorkommenden Gruppen abgeleitet.
- IDs: **UUID v4, clientseitig erzeugt** (ermöglicht Offline-Anlegen ohne Server-Roundtrip).
- Löschen von Übungen/Einheiten: **soft delete** (`deleted=1`) – Verlauf bleibt erhalten, Listen filtern.

### Grundliste (20 Übungen, exakt aus dem Konzept)

| Muskelgruppe | Übungen (increment_kg = 2,5 für alle) |
|---|---|
| Beine (8) | Kniebeuge, Beinpresse, Rumänisches Kreuzheben, Ausfallschritte, Bulgarian Split Squat, Abduktoren-Maschine, Adduktoren-Maschine, Wadenheben |
| Po (3) | Hip Thrust, Beinstrecker, Beinbeuger |
| Rücken (3) | Latzug, Rudern am Kabel, Kreuzheben |
| Brust (2) | Brustpresse, Bankdrücken |
| Schultern (2) | Schulterdrücken, Seitheben |
| Arme (2) | Bizepscurls, Trizepsdrücken am Kabel |

Summe: 20. Das Konzept fasst die ersten elf als „Beine & Po" zusammen; der Split folgt den Mockup-Chips (Beine/Po getrennt) – Builder-Entscheidung, beim Start beliebig umziehbar.

### API (REST/JSON, Cookie-Session)

**Zugriff:** Alle Endpunkte unter `/api/*` erfordern eine gültige Session, außer: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/passkey/login/begin|finish` und `GET /api/healthz`. (Builder-Entscheidung: Private App, alles andere ist privat.)

Fehlerformat überall: `4xx/5xx` mit `{"error":{"code":"…","message":"…"}}`.

- `GET /api/healthz` → `200 {"ok":true}` (öffentlich; Docker-Healthcheck).

**Auth**
- `POST /api/auth/register` `{name, password}` → `201 {person}`. **Nur erlaubt, solange 0 Personen existieren** (Bootstrap).
- `POST /api/auth/login` `{name, password}` → `200 {person}` + Session-Cookie. Bei 0 Personen: `409 setup_required`.
- `POST /api/auth/passkey/login/begin` → `{challenge…}`; `POST /api/auth/passkey/login/finish` `{…}` → `200 {person}` + Cookie (discoverable credentials, kein Name nötig).
- `POST /api/auth/passkey/register/begin` (auth) `{nickname?}` → Options; `POST /api/auth/passkey/register/finish` (auth) `{…}` → `200 {passkey}`.
- `GET /api/auth/passkeys` (auth) → Liste; `DELETE /api/auth/passkeys/:id` (auth).
- `GET /api/auth/me` → `200 {person}` oder `401`.
- `POST /api/auth/logout` (auth) → `204`, Cookie löschen.
- **Lockout:** 5 Fehlversuche pro Konto → 15 Minuten Sperre (`423 locked`).

**Übungen**
- `GET /api/exercises` → aktive Übungen (nicht gelöscht), sortiert nach Name.
- `POST /api/exercises` `{id?, name, muscleGroup, incrementKg, note?}` → `201 {exercise}`.
- `PATCH /api/exercises/:id` `{name?, muscleGroup?, incrementKg?, note?, deleted?}` → `200 {exercise}`.

**Einheiten**
- `GET /api/sessions?exerciseId=&from=&to=` → `SessionWithSets[]`, neuestes zuerst (`session_date` absteigend, dann `created_at`).
- `POST /api/sessions` `{id?, exerciseId, sessionDate, note?, sets:[{weightKg, reps}…]}` (1–30 Sätze) → `201 {session}`.
- `PATCH /api/sessions/:id` `{sessionDate?, note?}` → `200 {session}`.
- `DELETE /api/sessions/:id` → `204` (soft).

**Sync**
- `GET /api/sync/snapshot` (auth) → `{serverTime, exercises, sessions}` – kompletter Stand (nicht gelöschte + gelöschte IDs zum Bereinigen: `deletedIds`).
- `POST /api/sync/operations` (auth) `{operations:[{opId, type, payload}]}` → `200 {results:[{opId, ok, error?}]}`. `type ∈ {exercise.upsert, exercise.delete, session.upsert, session.delete}`. Payloads denselben Zod-Schemas wie die REST-Endpunkte. **Idempotent** über `opId` (Tabelle `applied_ops`); bereits bekannte `opId` werden ohne Effekt bestätigt. Reihenfolge = Eingabereihenfolge.

**Export**
- `GET /api/export.csv` (auth) → `text/csv; charset=utf-8` mit BOM, **Semikolon-getrennt, Dezimalkomma** (deutsches Excel): Spalten `Datum;Übung;Muskelgruppe;Satz;Gewicht (kg);Wiederholungen;Notiz`, eine Zeile pro Satz; die Notiz der Einheit steht nur in der ersten Satz-Zeile der Einheit.

### Anmeldung & Sicherheit (Umsetzung des Konzepts)

- **Passkey (WebAuthn, Platform Authenticator, discoverable):** `@simplewebauthn/server`; Registration nur im angemeldeten Zustand (Einstellungen). Challenge-Store: kurzlebige serverseitige Map (Prozess-speicher, TTL 5 min) – reicht für Single-Instance.
- **Passwort-Reserve:** scrypt (node:crypto, `N=16384, r=8, p=1`, 32-Byte-Salt, 64-Byte-Hash, Timing-sicher vergleichen).
- **Sessions:** 256-Bit-Zufalls-Token, nur SHA-256-Hash in DB, `expires_at = +365 Tage` (Konzept: „Gerät bleibt ein Jahr angemeldet"). Cookie `satzbuch_session`: `HttpOnly, SameSite=Strict, Secure (hinter Caddy), Max-Age=1y, Path=/`.
- **Login-Bremse:** s.o. (5/15 min).
- **Caddy:** `auto_https` (Let's Encrypt), Redirect HTTP→HTTPS, nur Ports 80/443 am Host.
- **CSRF:** SameSite=Strict-Cookie + Content-Type-Pflicht (`application/json`) bei Mutationen reicht für diese App.
- **Bootstrap-Risiko (bewusste Entscheidung):** Die erste Registrierung ist offen, solange keine Person existiert. Das README empfiehlt: direkt nach dem Deploy einrichten. Alternative (CLI-User-Anlage) wurde verworfen, weil sie Deployments-Friction bringt. **Builder-Entscheidung, im README deutlich vermerkt.**

### Sync & Offline (Umsetzung „offline eintragen, bei Netz synchronisieren")

1. **Spiegel:** App legt alle aktiven Übungen + Einheiten (mit Sätzen) in IndexedDB ab (`mirror`). Alle Screens lesen **nur** aus dem Spiegel → sofortige, offline-fähige UI.
2. **Schreiben:** Jede Mutation (neue Übung, Eintrag, Änderung, Löschung) landet in der **Outbox** (persistiert in IndexedDB) **und** wird optimistisch im Spiegel angewandt.
3. **Flush (bei `online` + nach jedem Fehlschlag mit Backoff 2 s/10 s/30 s):** Outbox der Reihe nach als `sync/operations` senden; bestätigte Ops entfernen; bei 401 → Login-Screen.
4. **Reihenfolge beim Start/Login (Builder-Entscheidung, verhindert Datenverlust):** Erst Outbox leeren, **dann** Snapshot holen. Ein Snapshot direkt nach App-Start würde sonst noch nicht geflossene Optimistic-Changes überschreiben.
5. **Snapshot:** Bei erfolgreichem Login und periodisch (bei App-Start + nach Flush) `sync/snapshot` laden und Spiegel ersetzen (Server ist Wahrheit).
6. **Konflikt-Policy:** Last-write-wins in Outbox-Reihenfolge; für eine Person realistisch nie knifflig (Hauptoperation: neue Einheit anlegen). Dokumentiert, nicht optimiert.
7. **Online-Erkennung:** `navigator.onLine` + Fehler-Classification (fetch-Netzwerkfehler → offline-Modus, kein UI-Block).

### Deployment

- **Dockerfile (multi-stage):** Stage 1 `node:22-alpine`: `npm ci && npm run build` (Client-Dist + Server-TS→JS via tsc/esbuild). Stage 2 `node:22-alpine`: nur `dist/`, `server-dist/`, prod-`node_modules`, `USER node`, `EXPOSE 8080`, Healthcheck `GET /api/healthz`.
- **docker-compose.yml:** Services `app` (Volume `satzbuch-data:/data`) + `caddy` (Ports 80/443, Volume `caddy_data`, `Caddyfile`-Mount). Env: `SATZBUCH_DOMAIN` im Caddyfile-Template.
- **Backup:** `docker run --rm -v satzbuch-data:/data -v $(pwd):/backup alpine tar czf /backup/satzbuch-data.tgz /data` (im README).
- **Ersteinrichtung:** Container starten → App öffnen → Registrierung (Name+Passwort) → fertig. Seed der 20 Übungen läuft automatisch bei leerer `exercises`-Tabelle.

## Aus dem Konzept Entschieden (Verweis, nicht wiederholen)

Jeder Satz einzeln · eine Person zum Start (Schema vorbereitet) · Startliste 20 Übungen · Face ID/Passkey + Passwort-Reserve, kein VPN · Docker-Container, Volume-Backup · Garmin später ohne Gewichte · kein Import alter Werte · nur HTTPS, Ports 80/443 · Login-Bremse · getrennter App-Speicher (PWA-Cookie-Jar).

## Builder-Entscheidungen (offen gelassen im Konzept – hier festgelegt)

1. **Stack:** TS durchgehend, Fastify 5, better-sqlite3, Vanilla-TS+Vite, Zod, UUID v4 clientseitig.
2. **Gewichte:** API akzeptiert 0–9999 kg mit ≤ 2 Nachkommastellen (keine 0,25-Erzwingung); UI tastet in Übungsschritten (Default 2,5 kg).
3. **Soft Delete** für Übungen und Einheiten (Verlauf bleibt).
4. **Login-Identifikator:** Name (unique, case-insensitive) – das Konzept hat kein E-Mail-Feld; eine zweite Person könnte später eine E-Mail als Login-Identifikator brauchen.
5. **Session-Datum:** lokales Datum als `YYYY-MM-DD` vom Client (Mockup: „Heute, 11. Dez"); nachträglich änderbar ( PATCH).
6. **Trend-Definitionen** (aus Mockup-Werten abgeleitet): Übersichtstrend = schwerster Satz letzter Einheit − schwerster Satz der davorgehenden Einheit; Sparkline = schwerster Satz pro der letzten ≤ 6 Einheiten; „Seit Start" = Allzeitschwerster − schwerster Satz der ersten Einheit; Meta „3 Sätze · vor 7 Tagen" = Satzanzahl letzter Einheit + Tage seit letzter Einheit.
7. **Verlauf-Tags:** Einheit mit Allzeitschwerster bekommt Gold-Tag „Bestwert"; sonst Delta zur davorgehenden Einheit (grün `+`, grau `± 0`, rot `−` in `#B3261E`).
8. **Sätze:** API-Cap 30 pro Einheit; UI ohne künstliche Obergrenze (Konzept: „beliebig viele"; Mockup-Cap 8 war Prototyp-Logik).
9. **Icons:** `icon.svg` (violettes Rundquadrat mit Hantel-Glyph) → PNG via `@resvg/resvg-js`-Script, eingecheckt. Fallback falls resvg nicht verfügbar: `pngjs`-Zeichenscript.
10. **Test-Strategie:** Vitest. Server: `app.inject()` + temporäre SQLite-Datei. Client: pure Logik (format, chart, outbox, Ableitungen) + `fake-indexeddb` für Spiegel/Engine. WebAuthn-Ceremonies: unit-getestete Teillogik (Challenge-Store, Credential-Mapping) + manuelle Browser-Checkliste. Kein Browser-Automation-Framework in diesem Build.
11. **Lockout-Zahlen:** 5 Fehlversuche / 15 Minuten.
12. **CSV:** Semikolon, Dezimalkomma, UTF-8 BOM, Spalten wie oben.

## Test-Strategie (Überblick)

- **Server:** pro Route Happy Path + Validierungsfehler + Auth-Edge (401/403/423); Sync-Idempotenz (doppelte opId); Seed (20 Übungen, Gruppen); Migration (frische DB, erneut öffnen).
- **Client:** format.ts (Komma, „vor X Tagen", Datumslabel), chart.ts (Punkte für Kennzahlenfilter), outbox (Reihenfolge, Persistenz, Flush-Erfolg/Fehlschlag), Ableitungen für Übersicht/Verlauf (Trend, Bestwert, Seit-Start) an Mockup-Zahlen (Hip Thrust: 60 kg, +2,5, Bestwert 4.12., +20 kg seit 8.9.).
- **Manuell (Checkliste im README):** iPhone-Installation, Passkey-Registrierung+Login, Offline-Eintrag → Sync, CSV-Download, Diagramm-Filter.

## Außen vor (später)

Garmin-Import (Dauer/Puls/Kalorien via inoffizielle API), zweite Person im UI, E-Mail als Login-Identifikator, Push, Widget, Apple-Watch, Mehrgeräte-Echtheit über LWW hinaus.