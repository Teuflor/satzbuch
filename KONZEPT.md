# Satzbuch – Konzept

Stand: 11. Dezember 2026

Eine kleine App fürs iPhone, in der jede Übung ihr eigenes Trainingsbuch hat: Gewicht, Sätze und Wiederholungen eintragen und sehen, wie es über die Wochen nach oben geht.

![Übersicht](docs/konzept/screen-1-uebersicht.png) | ![Übung & Verlauf](docs/konzept/screen-2-uebung.png) | ![Eintragen](docs/konzept/screen-3-eintragen.png)
:---:|:---:|:---:
1 · Übersicht | 2 · Übung & Verlauf | 3 · Eintragen

Die komplette Konzeptseite als Bild: [docs/konzept/konzept-seite.png](docs/konzept/konzept-seite.png)

## Grundideen

- **In 5 Sekunden eingetragen.** Die Sätze vom letzten Mal stehen schon drin. Gewicht hochtippen, speichern. Das Datum setzt die App selbst.
- **Fortschritt auf einen Blick.** Pro Übung ein Verlauf mit Diagramm, Bestwert und dem Plus seit dem Start.
- **Fühlt sich an wie eine App.** Eigenes Icon auf dem Home-Bildschirm, Vollbild, funktioniert auch ohne Empfang im Gym.

## Screens

1. **Übersicht** – alle Übungen mit schwerstem Satz der letzten Einheit, Trend und Mini-Verlauf. Suche und Filter nach Muskelgruppe. Antippen öffnet den Verlauf.
2. **Übung & Verlauf** – Kennzahlen (zuletzt max., Bestwert, Plus seit Start), Diagramm des schwersten Satzes pro Einheit (1 M / 3 M / 1 J / Alle), Liste aller Einheiten mit ihren Sätzen (z. B. `50×12 · 55×10 · 60×8`).
3. **Eintragen** – Bottom Sheet. Datum wird automatisch gesetzt. Alle Sätze vom letzten Mal vorausgefüllt; pro Satz Gewicht (Schrittweite der Übung, z. B. 2,5 kg) und Wiederholungen mit großen +/−-Tasten. Satz hinzufügen (kopiert den letzten) oder entfernen. Hinweis bei neuem Bestwert.

## So läuft ein Eintrag

1. Übung antippen (Übersicht oder Suche).
2. „Satz eintragen“ – alle Sätze vom letzten Mal sind vorausgefüllt.
3. Pro Satz mit + und − anpassen, Satz dazu oder weg.
4. Speichern – Datum und Uhrzeit werden automatisch gesetzt. Neuer Bestwert? Die App sagt es.

## Technik

- **PWA** (Web-App), installiert über Safari → „Zum Home-Bildschirm“.
  - Speichert offline zwischen und synchronisiert, sobald wieder Netz da ist.
- **Server: eigener Oracle-VPS**
  - Caddy für HTTPS mit automatischem Zertifikat
  - kleine API: Übungen, Einheiten und Sätze lesen und speichern
  - SQLite als Datenbank
- **Alles in einem Docker-Container.** Die Daten liegen in einem Volume; Sichern heißt: dieses Volume kopieren. Braucht kaum Ressourcen, das Free Tier reicht.
- **Export als CSV** jederzeit.

## Anmeldung & Sicherheit

| | Entscheidung |
|---|---|
| **Face ID (Passkey)** | Hauptweg. Kein Passwort, das man vergessen oder abfischen kann. Funktioniert ab iOS 16 auch in Home-Bildschirm-Apps. |
| **Passwort** | Reserve, z. B. für ein neues Handy. Danach bleibt das Gerät ein Jahr lang angemeldet. |
| **VPN** | Nein. Zu umständlich im Alltag. |

Außerdem:

- Nur HTTPS, auf dem VPS sind nur die Ports 80 und 443 offen.
- Login-Bremse: nach einigen Fehlversuchen wird gesperrt.
- Die installierte App hat einen eigenen Speicher, getrennt von Safari: einmal in der installierten App anmelden.

## Datenmodell

Alles hängt an einer Person. Zum Start gibt es nur eine, eine zweite ist später nur ein weiterer Login, ohne Umbau.

**Person**
- Name
- Anmeldung: Passkey, Passwort als Reserve
- Garmin-Verknüpfung (optional, später)

**Übung**
- Name (z. B. Hip Thrust)
- Muskelgruppe (zum Filtern)
- Schrittweite für +/− (z. B. 2,5 kg)
- Notiz (optional, z. B. Sitzhöhe am Gerät)
- gehört zu einer Person, startet mit der Grundliste

**Einheit**
- Übung
- Datum (automatisch beim Speichern, nachträglich änderbar)
- Sätze (beliebig viele, in Reihenfolge)
- Notiz (optional)

**Satz**
- Nummer (1, 2, 3 …)
- Gewicht in kg (auf 0,25 genau)
- Wiederholungen

## Startliste: 20 Übungen

Jede Übung lässt sich umbenennen oder löschen, eigene kommen dazu.

- **Beine & Po (11):** Kniebeuge, Beinpresse, Hip Thrust, Rumänisches Kreuzheben, Ausfallschritte, Bulgarian Split Squat, Beinstrecker, Beinbeuger, Abduktoren-Maschine, Adduktoren-Maschine, Wadenheben
- **Rücken (3):** Latzug, Rudern am Kabel, Kreuzheben
- **Brust & Schultern (4):** Brustpresse, Bankdrücken, Schulterdrücken, Seitheben
- **Arme (2):** Bizepscurls, Trizepsdrücken am Kabel

## Später: Garmin-Import (nice to have)

Auf der Uhr werden keine Gewichte eingetragen, die Sätze bleiben also im Satzbuch. Garmin ergänzt jeden Trainingstag nach dem Training um **Dauer, Durchschnittspuls und Kalorien**.

1. Uhr: Krafttraining wie bisher aufzeichnen.
2. Garmin Connect: synchronisiert wie immer über die Garmin-App.
3. Server: holt stündlich neue Krafttrainings ab, erkennt doppelte.
4. Satzbuch: Trainingstag wird ergänzt.

Hinweise:

- Garmins offizielle Schnittstelle gibt es nur für Firmen. Der Import nutzt den inoffiziellen Zugang über die Garmin-Anmeldung (z. B. Python-Bibliothek `garminconnect`) und kann nach Änderungen bei Garmin ein Update brauchen.
- Zugangsdaten liegen verschlüsselt auf dem Server und sind nur für den Import da.
- Fällt der Import aus, funktioniert das Satzbuch ganz normal weiter.
- Später erweiterbar: Werden doch Gewichte auf der Uhr eingetragen, kann der Import auch Sätze übernehmen.

## Entschieden

- Jeder Satz einzeln: eigenes Gewicht und eigene Wiederholungen pro Satz.
- Eine Person zum Start, vorbereitet für eine zweite.
- Startliste mit 20 Übungen, frei anpassbar.
- Anmeldung per Face ID, Passwort als Reserve, kein VPN.
- Alles als Docker-Container, gesichert wird das Daten-Volume.
- Garmin ohne Gewichte: später als Ergänzung mit Dauer, Puls und Kalorien.
- Kein Import alter Werte, die App startet frisch.

## Noch offen

- Unter welcher Adresse die App auf dem VPS laufen soll (z. B. eine eigene Subdomain).
