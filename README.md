# Nspire Datei-Manager

Dieser eigenständige Fork basiert auf dem [Originalprojekt von HaserAi](https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS). Danke an HaserAi für das Original.

Eigene App für **macOS und Windows**, mit der du TI-Nspire-Dateien (`.tns` usw.) verwaltest:
auf dem Computer **und direkt auf dem Rechner** über USB.
Gedacht für den **TI-Nspire CX II-T CAS** (funktioniert mit allen CX-II-Modellen).
Die Oberfläche passt sich dem System an: auf dem Mac mit durchscheinender Seitenleiste, Glasflächen und den Menüs
oben am Bildschirm, in Hell oder Dunkel (automatisch, oder fest unter *Darstellung → Erscheinungsbild*; unter
Windows im Menü *Ansicht*). Die App verwendet in beiden Darstellungen einen blauen Akzent.

## Installieren

Die Installer findest du unter **[Releases](../../releases)**:

| System | Datei |
|---|---|
| Mac mit Apple-Chip (M1–M4) | `Nspire-Datei-Manager-<version>-mac-arm64.dmg` |
| Mac mit Intel-Chip | `Nspire-Datei-Manager-<version>-mac-x64.dmg` |
| Windows 10/11 | `Nspire-Datei-Manager-<version>-win-x64.exe` |

**Mac:** DMG öffnen und die App in den Ordner „Programme“ ziehen. Die App ist nicht bei Apple registriert,
deshalb blockiert macOS sie beim ersten Start: *Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“*.

**Windows:** Installer starten. Erscheint „Der Computer wurde durch Windows geschützt“, auf
*„Weitere Informationen“ → „Trotzdem ausführen“* klicken. Danach gibt es eine Verknüpfung im Startmenü und auf dem Desktop.

Unter **Hilfe → Nach Updates suchen** kannst du die neueste stabile Version prüfen und den passenden Installer aus den
offiziellen [GitHub-Releases von HaserAi](https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS/releases) herunterladen.
Schließe den Dateimanager vor der Installation.

## Rechner verbinden

1. Rechner per USB anschließen und einschalten – auch während die App schon läuft.
2. Er erscheint nach etwa einer Sekunde links im Ordnerbaum unter **„Rechner“** – mit Name, OS-Version und freiem Speicher in der Statusleiste.
3. Abziehen geht jederzeit. Läuft gerade eine Übertragung, bricht sie mit einer Meldung ab; nichts bleibt hängen.

Die App gibt den USB-Anschluss nach kurzer Inaktivität wieder frei. Solange die **TI-Nspire-Software** läuft,
pausiert der Dateimanager den Rechnerzugriff und zeigt einen Hinweis. Beende die TI-Nspire-Software vollständig,
damit der Dateimanager die Verbindung automatisch erneut versucht. Falls der Rechner unter Windows nicht antwortet,
prüfe, ob er eingeschaltet ist, und stecke das USB-Kabel neu ein.

Danach funktioniert alles wie auf dem Computer: Ordner öffnen, Dateien zwischen Computer und Rechner hin- und herziehen
(dabei wird immer kopiert), umbenennen, neue Ordner anlegen, löschen. **Achtung:** Der Rechner hat keinen Papierkorb –
Löschen auf dem Rechner ist endgültig.

### Windows

Unter Windows 10 und 11 ist **kein zusätzlicher Treiber nötig**. Der CX II meldet sich bei Windows selbst als
*WinUSB*-Gerät, und Windows richtet ihn beim ersten Anstecken automatisch ein (das dauert beim allerersten Mal ein paar
Sekunden). Die TI-Nspire-Software muss dafür nicht installiert sein; ist sie installiert, funktioniert sie weiterhin.

Falls die App „Windows hat den Rechner noch nicht eingerichtet“ meldet:
1. Kabel abziehen, ein paar Sekunden warten, neu einstecken (Rechner eingeschaltet).
2. Im *Geräte-Manager* nachsehen: Der Rechner sollte als **TI-Nspire(tm) CX II Handheld** unter
   *Universal Serial Bus-Geräte* stehen. Steht er mit gelbem Warnzeichen unter *Andere Geräte*: Rechtsklick →
   *Gerät deinstallieren*, dann Kabel neu einstecken.
3. Nur wenn früher mit [Zadig](https://zadig.akeo.ie) ein anderer Treiber (z. B. *libusb-win32*) eingerichtet wurde und
   es trotzdem nicht klappt: In Zadig den Rechner wählen und **WinUSB** einrichten.

## Rechner steuern

Knopf **Rechner steuern** (oder Menü *Rechner → Rechner steuern*, ⌘T bzw. Strg+T):

- **Live-Bildschirm** des Rechners, in der Anzeige immer geglättet vergrößert.
  „Bild kopieren“ und „Bild speichern“ liefern 1280 × 960 Pixel. Der Rechner selbst zeigt unverändert 320 × 240.
- **Aufnehmen:** Video des Bildschirms (MP4, 1280 × 960, ohne Ton); beim Stoppen wählst du, wohin es gespeichert wird.
- **Maus und Trackpad:** Klick auf einen Menüpunkt oder eine Listenzeile wählt ihn aus, Ziehen und Scrollen wirken
  wie die Pfeiltasten, Rechtsklick öffnet das Kontextmenü. Sonst ist ein Klick der Touchpad-Klick.
- **Tastenfeld** nach der Anordnung des CX II-T CAS, mit den roten ctrl-Funktionen. trig, π, ?! und ∞β° öffnen
  eine Auswahl in der App. Die Vorlagentaste öffnet die mathematische Vorlagenauswahl auf dem Rechner.
  **ctrl/shift der Computertastatur** gelten dafür mit: halten und klicken. Ein kurzer Druck auf ctrl schaltet das
  Tastenfeld für den nächsten Tastendruck auf die Zweitfunktionen um (z. B. von x² auf √).
- **Tippen mit der Computertastatur:** auf den Bildschirm klicken. Enter, Escape, Tab, Pfeile und Löschtaste
  entsprechen den Tasten des Rechners; ⌘C/⌘X/⌘Z (Windows: Strg) wirken wie ctrl auf dem Rechner.
- **Formel schreiben:** Text eingeben und mit ⌘↩ an den Rechner senden. Im Modus *Rechnung* werden Potenzen und
  Vorzeichen richtig gesetzt (z. B. `x=(-b+√(b^2-4ac))/(2a)`), im Modus *Text* wird genau so getippt (für Notes).
  Häufige Formeln lassen sich mit „Merken“ speichern.

Gut zu wissen:

- Getippt wird dort, wo der Rechner gerade steht – vorher also das passende Feld öffnen (z. B. Scratchpad oder Notes,
  in Notes mit „Mathe-Feld“ ein Rechenfeld einfügen). Auf dem Startbildschirm würden Ziffern Menüpunkte auslösen.
- Der Rechner nimmt über das Kabel nur Tasten an, keinen Mauszeiger. Klicken auf Symbole, in Graphen oder auf
  Dialogknöpfe geht deshalb nicht direkt – dort mit tab, Pfeilen und Enter.
- Nicht über das Kabel möglich sind die roten Funktionen „?“ (über trig) und „capture“.
- Wird das Kabel gezogen, bricht das Tippen ab. Nichts wird später nachgeholt oder doppelt gesendet.

## Seiten sortieren

Ein `.tns`-Dokument auswählen und **Seiten sortieren** wählen (Knopf in der Leiste, Rechtsklick, Menü *Datei*,
⌘P bzw. Strg+P). Das geht für Dateien auf dem Computer und direkt auf dem Rechner.

- Jedes Problem erscheint als Gruppe, jede Seite als Kachel mit ihrer App (Notes, Graphs, Calculator …),
  dem Anfang ihres Textes und ihrer Nummer (1.1, 1.2 …). Blaue Nummern zeigen verschobene Seiten.
- **Seiten verschieben:** ziehen und ablegen, auch in ein anderes Problem. Mehrere Seiten mit ⌘/Strg- oder
  ⇧-Klick auswählen. ⌥← / ⌥→ (Windows: Alt) verschiebt die Auswahl um eine Stelle.
- **Probleme:** am Kopf ziehen zum Umordnen, auf den Namen klicken zum Umbenennen, „Problem entfernen“.
  Seiten auf „+ Neues Problem“ ziehen legt ein neues Problem damit an.
- **Entfernen** (oder ⌫/Entf) nimmt die ausgewählten Seiten heraus. ⌘Z / ⇧⌘Z (Strg+Z / Strg+Y) widerruft und wiederholt.
- **Sichern** (⌘S) ersetzt die Datei, **Als Kopie sichern** (⇧⌘S) legt „… (sortiert).tns“ daneben ab.

Gut zu wissen:

- Vor jedem Sichern legt die App das Original unter **Sicherungen** ab (Knopf im Seitensortierer, die letzten 40).
  Die Datei wird erst ersetzt, wenn die neue Fassung vollständig geschrieben und geprüft ist.
- Variablen gehören auf dem TI-Nspire zu einem Problem. Wandert eine Seite in ein anderes Problem, nimmt sie ihre
  Variablen nicht mit; solche Seiten sind mit „⚠ Variablen“ markiert. Rechnungen darauf eventuell neu ausführen.
- Ein Dokument, das auf dem Rechner gerade geöffnet ist, dort vorher schließen. Sonst schreibt der Rechner beim
  nächsten Speichern seine alte Fassung zurück. Nach dem Sichern zeigt der Rechner „Document Received“ an.
- Wurde die Datei inzwischen anderswo geändert, sichert die App nicht, sondern bittet, sie neu zu öffnen.
- Ein Problem hat höchstens 50 Seiten, ein Dokument höchstens 50 Probleme (wie auf dem Rechner).

## Funktionen

- Ordnerbaum mit **Computer** (Standard: `Dokumente/TI-Nspire CX`) und **Rechner**; geöffnete Ordner zeigen auch ihre Dateien
- Feste Leiste oben mit allen Dateifunktionen; beim Darüberfahren erscheinen Erklärung und Tastenkürzel
- Dateiliste mit Name, Typ, Größe, Datum; Sortieren und Suchen
- Verschieben per Ziehen und Ablegen (Mac: ⌥, Windows: Strg gedrückt = kopieren)
- Ausschneiden/Kopieren/Einfügen, Duplizieren, Neuer Ordner, Umbenennen (F2), Löschen
- Importieren (auch Dateien und Ordner per Ziehen aus Finder/Explorer) und Exportieren
- Doppelklick öffnet `.tns`-Dateien in der TI-Nspire-Software (vom Rechner als Kopie)
- Seitensortierer für `.tns`-Dokumente (siehe oben)
- Menü *Rechner → Rechner-Informationen*: OS-Version, Speicher, Boot-Versionen

## Entwickeln

Benötigt [Node.js](https://nodejs.org) 20 oder neuer.

```bash
npm install
npm start            # App starten
npm test             # Selbsttest der Dateibefehle mit einem Wegwerf-Ordner
npm run test:calc    # Test mit angeschlossenem Rechner (legt kurz „zz_Test_Datei-Manager“ an und löscht ihn wieder)
npm run test:usb     # Prüft, dass der Rechner freigegeben wird und Abbrüche nichts blockieren
npm run dist:mac     # DMGs bauen (nur auf einem Mac)
npm run dist:win     # Windows-Installer bauen (am besten auf Windows)
```

| Datei | Inhalt |
|---|---|
| `src/index.html` | Komplette Oberfläche (HTML/CSS/JS). Im Browser geöffnet läuft sie im Demo-Modus. |
| `src/steuern.js` | Ansicht „Rechner steuern“ |
| `src/tasten.js` · `src/maus.js` · `src/bild.js` | Tastenfeld · Maus/Trackpad · Vergrößern und Aufnahme |
| `electron/main.js` | Dateibefehle auf dem Computer, Fenster, Weiterleitung an den Rechner |
| `electron/host.js` | Startet und überwacht den USB-Hintergrundprozess |
| `electron/usb-host.js`, `electron/calcops.js` | USB-Hintergrundprozess und seine Befehle |
| `electron/keys.js` | Tasten des Rechners, Text → Tastendrücke |
| `electron/calc.js` | Rechner-Verbindung verwalten, Übertragungen Computer ⇄ Rechner |
| `electron/nspire.js` | USB-Protokoll des TI-Nspire CX II (Portierung aus [libnspire](https://github.com/Vogtinator/libnspire)) |
| `electron/preload.js` | Sichere Verbindung zwischen Oberfläche und Dateibefehlen |
| `.github/workflows/build.yml` | Baut die Installer automatisch auf GitHub |

Hintergründe zur USB-Verbindung und bekannte Fallen: [docs/TECHNIK.md](docs/TECHNIK.md).
Was sich je Version geändert hat: [CHANGELOG.md](CHANGELOG.md).

## Neue Version veröffentlichen

Version in `package.json` erhöhen und `CHANGELOG.md` ergänzen, dann:

```bash
git tag v1.3.0
git push origin v1.3.0
```

GitHub baut dann die Installer für Mac und Windows und legt ein neues Release an.

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Das USB-Protokoll stammt aus libnspire von Fabian Vogt und Mitwirkenden.
