# Sicherheit – Satzbuch

Härtungs-Dokumentation zum Cyber-Security-Audit (Dez 2026, Framework: OWASP Top 10
angelehnt an die Skills aus `Masriyan/Claude-Code-CyberSecurity-Skill`).

## Umgesetzte Maßnahmen

### Transport & Header (A02, A05)
- **TLS-Terminierung:** Reverse-Proxy (empfohlen: Pangolin) oder optional das
  Caddy-Profil – be mit automatischem Let's-Encrypt-Zertifikat + Redirect.
  Die App lauscht standardmäßig nur auf `127.0.0.1` (Host-Port), erreichbar
  ausschließlich über den Proxy. `TRUST_PROXY=true` wertet `X-Forwarded-For`
  für echte Client-IPs aus (Rate-Limiting/Logs).
- **HSTS:** `max-age=15552000; includeSubDomains` (über Klartext von Browsern ignoriert).
- **CSP:** `default-src 'self'` – keine Inline-Scripts/Styles, keine externen
  Origins (Fonts und Service Worker sind gebundelt).
- **Weitere Header:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`
  (+ `frame-ancestors 'none'`), `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` (Kamera/Mikrofon/Geolocation deaktiviert,
  WebAuthn nur für `(self)`).
- **`Cache-Control: no-store`** auf allen `/api`-Antworten.

### Authentifizierung & Sessions (A07)
- **Passkeys (WebAuthn)** primär; Origin- und RP-ID-Prüfung serverseitig,
  Challenges einmalig mit TTL.
- **Passwörter:** scrypt (N=16384, r=8, p=1), 32-Byte-Salt, `timingSafeEqual`.
- **Sessions:** 48-Byte-Token (base64url), serverseitig nur SHA-256-Hash;
  Cookie `httpOnly`, `SameSite=Strict`, `Secure` (per Config), TTL 1 Jahr.
- **Konto-Lockout:** 5 Fehlversuche → 15 Minuten Sperre (pro Konto).
- **IP-Rate-Limit:** 10 Versuche/5 min pro IP für Login und Registrierung
  (getrennte Zähler), `Retry-After`-Header bei 429.
- **Timing-Gleichheit:** Login mit unbekanntem Namen durchläuft trotzdem
  scrypt-Verifikation (Dummy-Credentials) → keine Nutzer-Enumeration über
  Antwortzeiten.
- **Registrierung nur einmalig** (Bootstrap-Fenster bis zur ersten Person).

### Injection & Daten (A03, A01)
- **SQL:** ausschließlich Prepared Statements; dynamische SET-Klauseln nur aus
  fest codierten Spaltennamen (Whitelist), Werte immer über `?`.
- **XSS:** Client rendert ausschließlich über DOM-API (`textContent`/`createElement`),
  kein `innerHTML`/`eval`/inline Events.
- **Zugriffskontrolle:** Auth-Guard für alle `/api`-Routen außer
  `PUBLIC_PATHS`; Datenmodel person-gebunden (Single-User-Modell, s. u.).
- **CSRF:** `SameSite=Strict`-Cookie + Content-Type-Pflicht `application/json`
  für state-ändernde Requests (415 sonst).
- **SSRF (A10):** keine ausgehenden Netzwerkrequests der Anwendung.

### Logging & Betrieb (A09)
- **Pino-Request-Logging** in Produktion (`logging: true` in `server/index.ts`),
  mit Redaction: `req.headers.cookie`, `req.body.password`,
  `res.headers.set-cookie` erscheinen nie im Log.
- **Docker:** Non-Root-User (`node`), `cap_drop: ALL` + `no-new-privileges`
  (app-Service), Healthcheck auf `/api/healthz`, Runtime-Image ohne
  Dev-Dependencies (`npm prune --omit=dev` in Build-Stage).
- **Secrets:** keine in Repo/Image; `.env` gitignoret; Konfiguration per Env.

### Supply Chain (A06, A08)
- `package-lock.json` eingecheckt; Docker-Build nutzt `npm ci`.
- `.dockerignore` hält Build-Kontext klein und ausgeschlossen
  node_modules/.git/.worktrees/tests.
- Icons/Fonts werden zur Build-Zeit lokal erzeugt/gebundelt (keine
  Downloads zur Laufzeit).

## Akzeptierte Risiken (bewusst nicht umgesetzt)

1. **4 moderate Advisories in der Dev-Build-Chain** (`glob`/`minimatch` über
   `workbox-build` ← `vite-plugin-pwa@2.0.0`): DoS/Glob-Traversal ausschließlich
   in der Build-Time. Nicht im Runtime-Image (Dev-Deps werden gepruned),
   Glob-Muster sind eigenhandy codiert. Kein Fix innerhalb der Semver-Ranges
   vorhanden; Upstream fixt abwarten statt transitive Build-Dependencies
   per `overrides` zu force-updaten (Build-Integrität vor Audit-Schönheit).
2. **Single-User-Modell:** Sync/Export filtern nicht per `person_id`, weil
   nach der einmaligen Registrierung keine weiteren Konten existieren
   (409). Mehrbenutzer-fähig erst mit bewusstem Umbau.
3. **Daten ruhend auf dem Gerät:** Der IndexedDB-Mirror (Offline-Cache) ist
   nicht verschlüsselt; Schutz erfolgt über das iOS-Gerät (Passcode/
   Device-Encryption). Bewusste Abwägung: Offline-Fähigkeit in der
   Turnhalle ist Kernanforderung.
4. **SQLite-Datei unverschlüsselt** im Volume; Serverseitiger Schutz über
   VPS-Zugriffskontrolle + Backups.

## Operative Empfehlungen

- Regelmäßige Backups des `satzbuch-data`-Volumes (siehe README).
- Updates einspielen: `git pull && docker compose up -d --build`
  (Migrationen laufen automatisch).
- `docker compose logs -f app` bei Auffälligkeiten (Requests werden
  geloggt, Secrets geschwärzt).
- `npm audit` nach jedem Dependency-Update prüfen; Dev-Advisories der
  Build-Chain mit Upstream-Fix aufräumen.