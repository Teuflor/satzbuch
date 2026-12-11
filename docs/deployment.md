# Deployment-Anleitung (Oracle VPS)

Schritt-für-Schritt von null zur laufenden Satzbuch-Instanz. Dauer: ca. 15–20 Minuten
(viel davon Wartezeit auf DNS und den Docker-Build).

## 0. Voraussetzungen

- Ein Oracle-VPS (Always Free oder Paid), erreichbar per SSH (du hast Root/Zugriff).
- Eine Domain, die du kontrollieren darfst (z. B. `deine-domain.de`) – Satzbuch läuft
  später unter `https://satzbuch.deine-domain.de` (oder einer Subdomain deiner Wahl).
- Ca. 1 GB freier Speicher auf dem VPS.

**ARM-Hinweis:** Auf Ampere-A1-Instanzen (ARM) läuft alles automatisch – der Docker-Build
geschieht auf dem Server selbst und wählt die richtige Architektur.

## 1. DNS-Eintrag setzen

Bei deinem Domain-Registrar (oder Cloudflare & Co.):

- **A-Record:** `satzbuch` (oder `@`) → **öffentliche IP deines VPS**
- Falls der VPS nur IPv6 hat, zusätzlich AAAA-Record.
- propagation abwarten und prüfen:

```bash
dig +short satzbuch.deine-domain.de
# muss die VPS-IP liefern, z. B. 129.213.xx.xx
```

> **Wichtig:** Caddy bekommt erst ein TLS-Zertifikat, wenn der DNS-Record gesetzt ist
> *und* Port 80/443 von außen erreichbar sind. Erst DNS, dann Container starten.

## 2. Ports in Oracle Cloud öffnen

Im OCI-Console (oft übersehener Grund „Seite erreichbar nicht"):

1. Instance → **Subnet** → **Security List** (oder NSG) bearbeiten.
2. **Ingress Rules** ergänzen:
   - TCP **80** von `0.0.0.0/0` (und `::/0` bei IPv6)
   - TCP **443** von `0.0.0.0/0` (und `::/0`)
   - TCP **22** (SSH) ist vermutlich schon da.

Auf dem VPS selbst: Oracle-Linux-Images haben oft `firewalld` aktiv, Ubuntu-Images
normalerweise nicht. Prüfen und ggf. öffnen:

```bash
sudo firewall-cmd --state          # läuft?
sudo firewall-cmd --permanent --add-service=http --add-service=https
sudo firewall-cmd --reload
```

## 3. Docker auf dem VPS installieren

Per SSH auf den VPS. **Ubuntu/Debian:**

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources-list.d/docker.list
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
```

**Oracle Linux:**

```bash
sudo dnf install -y docker git
sudo systemctl enable --now docker
sudo dnf install -y docker-compose-plugin   # falls nicht enthalten
```

Beide Varianten:

```bash
docker --version && docker compose version   # beide müssen Antworten liefern
```

> **Kleiner VPS (1–2 GB RAM)?** Falls der Build mit „out of memory" endet, einmal Swap
> anlegen:
> ```bash
> sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
> sudo mkswap /swapfile && sudo swapon /swapfile
> echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
> ```

## 4. Repo holen + Domain konfigurieren

```bash
git clone https://github.com/Teuflor/satzbuch.git
cd satzbuch

# Domain in eine .env schreiben (steckt in .gitignore, wird nicht committet):
echo 'SATZBUCH_DOMAIN=satzbuch.deine-domain.de' > .env
```

Kontrolle: `cat .env` muss deine echte Domain zeigen.

## 5. Starten (Build dauert ein paar Minuten)

```bash
docker compose up -d --build
```

Was passiert: Build-Stage (npm ci, Vite-Build, Server-Bundle) → Runtime-Image →
Container `app` (API + statische App auf Port 8080 intern) + Container `caddy`
(HTTPS-Terminierung, automatisch Let's-Encrypt-Zertifikat, HTTP→HTTPS-Redirect).

Fortschritt beobachten:

```bash
docker compose logs -f          # Strg+C beendet die Ansicht, nichts sonst
```

Erwartet: Nach ein paar Minuten siehst du in den caddy-Logs Zeilen wie
`certificate obtained successfully` – dann ist HTTPS scharf.

## 6. Verifikation

```bash
# API lebt:
curl -s https://satzbuch.deine-domain.de/api/healthz        # → {"ok":true}

# Security-Header sitzen:
curl -sI https://satzbuch.deine-domain.de/ | grep -iE 'strict-transport|content-security|x-frame'

# Container gesund:
docker compose ps                    # app + caddy: Up / Healthy
docker inspect --format '{{.State.Health.Status}}' satzbuch-app-1   # → healthy
```

## 7. ⚠️ Sofort registrieren (Bootstrap-Fenster)

Die App erlaubt die Registrierung **nur bis zur ersten Person**. Öffne also jetzt:

1. `https://satzbuch.deine-domain.de` im Browser.
2. **Name + Passwort** vergeben und registrieren.
3. Danach (angemeldet): **Einstellungen → Passkey hinzufügen** → Face ID/Touch ID
   einrichten. Ab dann geht Login per Passkey (Passwort bleibt Fallback).

Zum Installieren aufs iPhone: Safari → Teilen-Button → **„Zum Home-Bildschirm"**.
Die App läuft danach auch offline in der Turnhalle (Wieder-online-Sync automatisch).

## 8. Backup

Das komplette Daten-Volume (SQLite + WAL):

```bash
# Snapshot-Datei in das heimische Verzeichnis holen:
docker compose exec app tar czf /tmp/satzbuch-backup.tgz /data
docker compose cp app:/tmp/satzbuch-backup.tgz ./satzbuch-backup.tgz
```

> Safety-Variante (100 % konsistent, App kurz stoppen):
> ```bash
> docker volume ls | grep satzbuch          # Namen des Volumes merken, z. B. satzbuch_satzbuch-data
> docker compose stop app
> docker run --rm -v <volume-name>:/data -v "$PWD:/backup" alpine tar czf /backup/satzbuch-backup.tgz -C / data
> docker compose start app
> ```

Wiederherstellen:

```bash
docker compose cp ./satzbuch-backup.tgz app:/tmp/restore.tgz
docker compose exec app tar xzf /tmp/restore.tgz -C /
docker compose restart app
```

Backup-Datei regelmäßig an einen anderen Rechner/Cloud kopieren – das Volume
lebt nur auf dem VPS.

## 9. Updates einspielen

```bash
git pull
docker compose up -d --build
```

DB-Migrationen laufen beim Serverstart automatisch (aktuell Schema v1).
Backups vorher sind ratsam.

## 10. Troubleshooting

| Symptom | Ursache / Fix |
|---|---|
| `docker compose up` hängt beim Zertifikat | DNS-Record nicht gesetzt/falsch, oder Port 80/443 blockiert (OCI Security List!). `docker compose logs caddy` zeigt den ACME-Fehler. Nach Fix: `docker compose restart caddy`. |
| `certificate obtained` fehlt lange | Wie oben; Let's-Encrypt-Rate-Limits: nicht dauernd mit falscher DNS neu starten. |
| Seite lädt nicht, `curl` hängt | Ports 80/443 in OCI Security List + firewalld prüfen (Schritt 2). |
| Build bricht mit „out of memory" | Swap anlegen (Schritt 3) und erneut `docker compose up -d --build`. |
| Login gesperrt | 5 Fehlversuche → 15 min Sperre (pro Konto). Warten oder Volume-Zugriff für `login_attempts`-Tabelle löschen. |
| Logs ansehen | `docker compose logs -f app` (Requests werden gelogt, Passwörter/Cookies geschwärzt). |
| Alles zurücksetzen | `docker compose down` (Container weg, **Volume bleibt**) - `docker volume rm satzbuch_satzbuch-data` löscht Daten endgültig. |

## Sicherheitshinweise

- Alles gehärtet: CSP/HSTS-Header, IP-Rate-Limit, Timing-gleicher Login,
  Logging mit Redaction, Non-Root-Container mit `cap_drop: ALL`.
  Details + Restrisiken: `docs/security.md`.
- Domain **nicht** ändern, nachdem Passkeys registriert sind – WebAuthn bindet
  an die Domain (RP-ID). Bei Domainwechsel: neue Registrierung + alte Daten migrieren.