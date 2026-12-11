# Satzbuch

Satzbuch ist eine kleine, selbst gehostete Web-App (PWA) fürs iPhone: Jede Übung hat ihr eigenes Trainingsbuch – Gewicht und Wiederholungen pro Satz eintragen, Verlauf und Bestwert sehen, offline in der Turnhalle nutzen und nach dem Wieder-online-Synchronisieren alles ist sicher auf dem eigenen Server.

- **Konzept:** [KONZEPT.md](KONZEPT.md)
- **Konzept-Bilder:** [docs/konzept/](docs/konzept/) (Konzeptseite + drei Screens)
- **Design-Dokument:** `docs/superpowers/specs/2026-12-11-satzbuch-design.md`
- **Umsetzungsplan:** `docs/superpowers/plans/2026-12-11-satzbuch.md`
- **Manuelle Test-Checkliste:** `docs/manual-test-checklist.md`
- **Deployment (VPS):** `docs/deployment.md`
- **Sicherheit/Härtung:** `docs/security.md`

## Funktionen

- Passkey-Login (Face ID/Touch ID) mit Passwort-Fallback, Login-Sperre nach 5 Fehlversuchen
- 20 vorinstallierte Übungen (Muskelgruppen, Schrittweite pro Übung)
- Eintragen-Sheet: „Letztes Mal“-Vorbefüllung, +/− je Satz, Bestwert-Banner
- Übersicht mit Verlaufs-Sparklines, Übungsverlauf mit Diagramm (90 Tage/1 Jahr/Alles)
- Offline-first: IndexedDB-Mirror + Outbox, synchronisiert automatisch
- CSV-Export (Semikolon, Dezimalkomma – öffnet sauber in Excel/Numbers)
- Installierbar über Safari „Zum Home-Bildschirm“, läuft in der Turnhalle offline

## Entwicklung

Voraussetzungen: Node 22+.

```bash
npm ci
npm run dev:server   # API + Statisch (http://localhost:8080, Daten unter ./data)
npm run dev:client   # Vite-Dev-Server (Proxy auf :8080)
```

Tests und Checks:

```bash
npm test             # Vitest (Server + Client + Shared)
npm run typecheck    # TypeScript ohne Emit
npm run build        # dist/ (Client) + server-dist/ (Server-Bundle)
```

Icons neu erzeugen (nach Änderungen an `public/icon.svg`):

```bash
node scripts/generate-icons.mjs
```

## Deployment (eigener Server, z. B. Oracle-VPS)

Alles läuft in **einem Docker-Container** (API + statischer Client). Die
TLS-Terminierung übernimmt ein Reverse-Proxy: **empfohlen Pangolin** (die App
lauscht nur auf einen internen Host-Port, 80/443 bleiben frei), alternativ ein
optionales **Caddy-Profil** mit automatischen Let's-Encrypt-Zertifikaten.
Komplette Schritt-für-Schritt-Anleitung: **`docs/deployment.md`**.
Daten liegen in einem Docker-Volume.

1. **Voraussetzungen:** Docker + Docker-Compose-Plugin auf dem Server, Domain mit
   DNS-A-Record auf die Server-IP (Warten, bis der Record auflösbar ist).
2. **Repo klonen**, `cp .env.example .env` und Domain + Port eintragen.
3. **Starten** (Pangolin-Pfad, Standard):

   ```bash
   docker compose up -d --build
   ```

   Ohne Reverse-Proxy stattdessen das Caddy-Profil nutzen:
   `docker compose --profile caddy up -d --build`

4. **⚠️ Wichtig – Bootstrap:** Direkt nach dem ersten Start (bevor fremde Zugriffe
   möglich sind) die App unter `https://$SATZBUCH_DOMAIN` öffnen und **sofort
   registrieren** (Name + Passwort und/oder Passkey). Die Registrierung ist nur
   solange möglich, bis es eine erste Person gibt.

### Backup

Das gesamte Daten-Volume sichern (SQLite inkl. WAL):

```bash
docker compose exec app tar czf /tmp/satzbuch-backup.tgz /data
docker compose cp app:/tmp/satzbuch-backup.tgz ./satzbuch-backup.tgz
```

Wiederherstellen: Datei in das Volume zurückkopieren (`docker compose cp` + `tar xzf`
im Container) und `app` neu starten.

### Update

```bash
git pull
docker compose up -d --build
```

Migrationen laufen beim Serverstart automatisch (Stand: Schema v1).

## Technik

- **Server:** Node 22, Fastify 5, better-sqlite3 (Single-File-SQLite), Zod-Validierung,
  scrypt-Passwörter, WebAuthn via @simplewebauthn/server, Session-Cookie (1 Jahr).
- **Client:** Vanilla TypeScript + Vite, handgebaute SVG-Charts, IndexedDB-Mirror
  (`src/sync/`) mit optimistischem UI und idempotenter Server-Sync (opId).
- **PWA:** Manifest + Service Worker (vite-plugin-pwa, Navigation-Fallback auf
  index.html), Icons aus `public/icon.svg` generiert.
- **Datenschutz:** keine externen Requests, Fonts gebundelt, keine Analytics.