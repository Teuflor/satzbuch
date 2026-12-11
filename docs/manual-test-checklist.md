# Manuelle Test-Checkliste (nach Deployment)

Alle Punkte auf dem **iPhone (Safari)** prüfen. App-URL: `https://$SATZBUCH_DOMAIN`.

## 1. Installation (PWA)

- [ ] Safari → Teilen → „Zum Home-Bildschirm" → Icon „Satzbuch" erscheint.
- [ ] App vom Home-Bildschirm starten → steht eigenständig (keine Safari-UI),
      dark-mode-fähig, Icon im Task-Switcher korrekt.

## 2. Registrierung & Login

- [ ] Ersten Besuch der App: Registrierungs-Formular (nur solange keine Person
      existiert). Name + Passwort setzen.
- [ ] Nach Reload: Login-Screen. Mit **Passkey** registrieren (Face ID/Touch ID
      prompted) und danach damit anmelden.
- [ ] Abmelden → mit **Passwort** anmelden → funktioniert.
- [ ] 5× falsches Passwort → Kontosperrung (~15 min) mit deutscher Meldung.

## 3. Erfassen & Verlauf

- [ ] „Satz eintragen" auf einer Übung: „Letztes Mal"-Hinweis vorhanden (zweite
      Einheit) bzw. Fallback 20 kg × 10 (erste Einheit).
- [ ] +/−-Buttons: Gewicht in 2,5-kg-Schritten, Wiederholungen 1er-Schritte;
      Clamp (0 kg bzw. 1 Wdh. Untergrenze) hält.
- [ ] „+ Satz hinzufügen" kopiert den letzten Satz; „Letzten Satz entfernen"
      lässt mindestens 1 Satz.
- [ ] Speichern → Button wird grün „Gespeichert" + Zeitstempel.
- [ ] Neuer Höchstwert (schwerer als alles bisher) → goldenes Banner
      „Neuer Bestwert: … kg. Bisher … kg."

## 4. Offline-Verhalten (die Kern-Anforderung)

- [ ] iPhone in den Flugmodus (oder WLAN+Mobilfunk aus).
- [ ] Übung öffnen, Satz eintragen, speichern → UI nimmt ihn sofort an
      (optimistisch), App bleibt bedienbar.
- [ ] App komplett schließen, wieder öffnen → Eintrag ist noch da (IndexedDB).
- [ ] Flugmodus aus → nach ≤ 60 s (oder sofort bei „online"-Event) ist der
      Eintrag auf dem Server (andere Gerät/prickeln: CSV-Export zeigt ihn).

## 5. Daten & Verwaltung

- [ ] Einstellungen → „CSV-Export" lädt eine `.csv` mit Semikolon und
      Dezimalkomma (Öffnet in Excel/Numbers mit deutschen Zehntelkomma).
- [ ] Übung bearbeiten (Name/Schrittweite/Notiz) → Änderung im Verlauf sichtbar.
- [ ] Übung löschen → bestätigt („Der Verlauf bleibt erhalten.") → Übung verschwindet
      aus der Übersicht, Verlauf bleibt in der Datenbank (Restore per SQL oder
      API `deleted:false` – MVP-Verhalten).
- [ ] Einstellungen → Passkey löschen → danach Login nur noch per Passwort.

## 6. Technik-Smoke (optional, per CLI)

- [ ] `curl -s https://$SATZBUCH_DOMAIN/api/healthz` → `{"ok":true}`.
- [ ] `docker compose exec app node -e "fetch('http://127.0.0.1:8080/api/healthz').then(r=>console.log(r.status))"` → 200.
- [ ] Server-Log beim Start: Migration v1, lauscht auf 8080.