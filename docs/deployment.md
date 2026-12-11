# Deployment-Anleitung (Oracle VPS)

Satzbuch läuft als **ein Docker-Container** (API + statische App, intern Port 8080).
Die TLS-Terminierung übernimmt ein Reverse-Proxy:

- **Pangolin (empfohlen):** Pangolin proxyt auf einen internen Host-Port der App.
  ports 80/443 bleiben Pangolin vorbehalten.
- **Alternativ: Caddy-Profil** – eigenständiger TLS-Terminator mit automatischem
  Let's-Encrypt-Zertifikat, falls kein Reverse-Proxy vorhanden ist.

Dauer: ca. 15–20 Minuten (viel davon Wartezeit auf DNS und den Docker-Build).

**ARM-Hinweis:** Auf Ampere-A1-Instanzen (ARM) läuft alles automatisch – der Docker-Build
geschieht auf dem Server selbst und wählt die richtige Architektur.

## 1. DNS-Eintrag setzen

Bei deinem Domain-Registrar (oder Cloudflare & Co.):

- **A-Record:** `satzbuch` (oder `@`) → **öffentliche IP deines VPS**
  (bei Pangolin: die Domain, die Pangolin für diese App ausspielt).
- Falls der VPS nur IPv6 hat, zusätzlich AAAA-Record.
- Propagation abwarten und prüfen:

```bash
dig +short satzbuch.teuflor.de
# muss die VPS-IP liefern, z. B. 129.213.xx.xx
```

## 2. Ports in Oracle Cloud öffnen

Im OCI-Console (oft übersehener Grund „Seite nicht erreichbar"):

1. Instance → **Subnet** → **Security List** (oder NSG) bearbeiten.
2. **Ingress Rules:**
   - **Pangolin-Pfad:** 80/443 zeigen vermutlich schon auf Pangolin – für Satzbuch
     selbst musst du **keine** weiteren Ports öffnen (die App lauscht nur auf
     `127.0.0.1` bzw. einen internen Port).
   - **Caddy-Alternative (unten):** TCP **80** + **443** von `0.0.0.0/0` (und `::/0`).

Auf dem VPS selbst (Oracle-Linux-Images haben oft `firewalld` aktiv, Ubuntu-Images
normalerweise nicht):

```bash
sudo firewall-cmd --state          # läuft?
# nur für die Caddy-Alternative nötig:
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
  | sudo tee /etc/apt/sources.list.d/docker.list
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

## 4. Repo holen + Konfiguration

```bash
git clone https://github.com/Teuflor/satzbuch.git
cd satzbuch
# Optional – die Domain satzbuch.teuflor.de ist als Default in der Compose
# hinterlegt, ohne .env startet alles direkt. .env nur für Abweichungen:
cp .env.example .env
nano .env
```

Inhalts der `.env` (alle Werte erklären sich dort selbst):

```bash
SATZBUCH_DOMAIN=satzbuch.teuflor.de        # öffentliche Domain (WebAuthn)
SATZBUCH_PORT=8081                         # Host-Port für den Reverse-Proxy
SATZBUCH_BIND=127.0.0.1                    # siehe Pangolin-Netzwerk-Hinweis unten
SATZBUCH_COOKIE_SECURE=true                # false nur für lokale http-Tests
```

> **Wichtig – Pangolin verbietet Loopback-Targets:** Die Meldung
> „local site targets cannot point at loopback addresses” kommt, weil
> `127.0.0.1`/`localhost` als Target unzulässig ist. Stattdessen eine real
> erreichbare Adresse wählen – drei Varianten:
>
> 1. **Pangolin/Newt als Container (Bridge-Netzwerk, der Normalfall):**
>    `SATZBUCH_BIND=0.0.0.0` in `.env` setzen, Target in Pangolin:
>    `http://172.17.0.1:8081` (Docker-Gateway = der Host aus Container-Sicht).
> 2. **Newt/Proxy läuft auf dem Host selbst (host-network/bare):**
>    Private IP des VPS ermitteln mit `hostname -I` (z. B. `10.0.1.44`), dann
>    `SATZBUCH_BIND=<private IP>` und Target `http://<private IP>:8081`.
> 3. **Gemeinsames Docker-Netzwerk:** Satzbuch-Container in Pangolins Netz
>    hängen (`docker network connect <pangolin-netz> satzbuch-app-1`),
>    Target `http://satzbuch-app-1:8080`.
>
> Zu 1/2: Port 8081 darf in der OCI Security List **nicht** offen sein
> (Standard: zu) – dann ist er nur intern/lokal erreichbar.

## 5. Starten (Build dauert ein paar Minuten)

**Pangolin-Pfad (Standard – nur app-Container):**

```bash
docker compose up -d --build
```

**Caddy-Alternative (nur falls kein Reverse-Proxy vorhanden):**

```bash
docker compose --profile caddy up -d --build
```

Was passiert: Build-Stage (npm ci, Vite-Build, Server-Bundle) → Runtime-Image →
Container `app` lauscht intern auf 8080 und ist via `SATZBUCH_BIND:SATZBUCH_PORT`
erreichbar. `TRUST_PROXY=true` sorgt dafür, dass Rate-Limiting und Logs die echte
Client-IP aus `X-Forwarded-For` von Pangolin sehen.

Fortschritt/Logs:

```bash
docker compose logs -f app    # Strg+C beendet nur die Ansicht
```

## 6. Pangolin konfigurieren (nur Pangolin-Pfad)

In Pangolin eine Resource/den Upstream für die App anlegen:

- **Domain:** `satzbuch.teuflor.de` (muss zum DNS-Record aus Schritt 1 passen)
- **Target/Upstream:** **kein** Loopback – `127.0.0.1`/`localhost` lehnt Pangolin
  ab („local site targets cannot point at loopback addresses“). Stattdessen
  `http://172.17.0.1:8081` (Container-Proxy) oder `http://<private VPS-IP>:8081`
  (host-eigener Proxy) – Details in Schritt 4. Port = dein `SATZBUCH_PORT`.
- **TLS:** Zertifikat über Pangolin/Let's Encrypt erstellen lassen
  (Voraussetzung: DNS zeigen korrekt + 80/443 für Pangolin offen).

WebAuthn-Folge: `RP_ID`/`RP_ORIGIN` leiten sich aus `SATZBUCH_DOMAIN` ab – die
Domain in Pangolin muss **exakt** der `.env` entsprechen (Passkeys binden daran).

## 7. Verifikation

```bash
# Auf dem VPS direkt (Host-Port; Adresse = SATZBUCH_BIND bzw. 127.0.0.1):
curl -s http://127.0.0.1:8081/api/healthz          # → {"ok":true}

# Durch den Proxy von außen:
curl -s https://satzbuch.teuflor.de/api/healthz

# Security-Header sitzen:
curl -sI https://satzbuch.teuflor.de/ | grep -iE 'strict-transport|content-security|x-frame'

# Container gesund:
docker compose ps                                   # app: Up (bei Caddy zusätzlich caddy)
```

## 8. ⚠️ Sofort registrieren (Bootstrap-Fenster)

Die App erlaubt die Registrierung **nur bis zur ersten Person**. Öffne also jetzt:

1. `https://satzbuch.teuflor.de` im Browser.
2. **Name + Passwort** vergeben und registrieren.
3. Danach (angemeldet): **Einstellungen → Passkey hinzufügen** → Face ID/Touch ID
   einrichten. Ab dann geht Login per Passkey (Passwort bleibt Fallback).

Zum Installieren aufs iPhone: Safari → Teilen-Button → **„Zum Home-Bildschirm"**.
Die App läuft danach auch offline in der Turnhalle (Wieder-online-Sync automatisch).

## 9. Backup

Das komplette Daten-Volume (SQLite + WAL):

```bash
# Snapshot-Datei ins lokale Verzeichnis holen:
docker compose exec app tar czf /tmp/satzbuch-backup.tgz /data
docker compose cp app:/tmp/satzbuch-backup.tgz ./satzbuch-backup.tgz
```

> Safety-Variante (100 % konsistent, App kurz stoppen):
> ```bash
> docker volume ls | grep satzbuch          # Volume-Name merken, z. B. satzbuch_satzbuch-data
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

## 10. Updates einspielen

```bash
git pull
docker compose up -d --build
```

DB-Migrationen laufen beim Serverstart automatisch (aktuell Schema v1).
Backups vorher sind ratsam.

## 11. Troubleshooting

| Symptom | Ursache / Fix |
|---|---|
| Pangolin: „local site targets cannot point at loopback addresses“ | Loopback als Target ist unzulässig → `http://172.17.0.1:8081` + `SATZBUCH_BIND=0.0.0.0` oder `http://<private IP>:8081` + `SATZBUCH_BIND=<private IP>` (Schritt 4), danach `docker compose up -d` zum Anwenden |
| Pangolin liefert 502/Bad Gateway | Target falsch: Port prüfen (`SATZBUCH_PORT`), Bind-Adresse (Schritt 4), Container läuft? `docker compose ps` |
| Zertifikat bleibt aus (Caddy-Alternative) | DNS-Record nicht gesetzt/falsch oder 80/443 blockiert (OCI Security List!). `docker compose logs caddy` zeigt den ACME-Fehler; nach Fix `docker compose restart caddy` |
| Cookie wird nicht gesetzt / Login kaputt | `SATZBUCH_COOKIE_SECURE=true` + Zugang über http? Im Browser nur https nutzen; für lokale http-Tests `false` in `.env` + `docker compose up -d` neu erstellen |
| Rate-Limit/sperrt alle IP gleich | `X-Forwarded-For` kommt nicht durch den Proxy → `TRUST_PROXY` ist in der Compose bereits `true`; Proxy muss XFF setzen (Pangolin tut das) |
| Build bricht mit „out of memory" | Swap anlegen (Schritt 3) und erneut `docker compose up -d --build` |
| Login gesperrt | 5 Fehlversuche → 15 min Sperre (pro Konto). Warten. |
| Logs ansehen | `docker compose logs -f app` (Requests werden gelogt, Passwörter/Cookies geschwärzt) |
| Alles zurücksetzen | `docker compose down` (Container weg, **Volume bleibt**) – `docker volume rm satzbuch_satzbuch-data` löscht Daten endgültig |

## Sicherheitshinweise

- Alles gehärtet: CSP/HSTS-Header, IP-Rate-Limit, Timing-gleicher Login,
  Logging mit Redaction, Non-Root-Container mit `cap_drop: ALL`.
  Details + Restrisiken: `docs/security.md`.
- Die App lauscht standardmäßig **nur auf localhost**. Für Pangolin-Targeting
  siehe Schritt 4 (private IP oder `0.0.0.0` mit geschlossenem Port in der
  OCI Security List).
- Domain **nicht** ändern, nachdem Passkeys registriert sind – WebAuthn bindet
  an die Domain (RP-ID). Bei Domainwechsel: neue Registrierung + alte Daten migrieren.