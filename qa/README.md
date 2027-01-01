# Entwicklungstests für 1.17.0

RA-061 · Die 271 Pflichtfälle behalten ihre IDs. B003 und B004 prüfen in WebApp und HTML nach einem abgebrochenen Lesevorgang die erhaltene Auswahl. A, B und „Alle Mediatheken“ jeweils auswählen und neu laden. Beschriftung, Karten, Verbindungshinweis und die Rückkehr nach PIN-Entsperrung prüfen. Bei gleichnamigen Quellen die zweite wählen, anschließend entfernen und auch mit einer veralteten Kennung „Alle Mediatheken“ erwarten. Nach vollständiger Löschung muss der leere Start erscheinen.

Nur die vorhandene lokale Quellenkennung steht in `mediathek.lastSource`. Für „Alle Mediatheken“ entfällt der Schlüssel. Er gehört zum Löschinventar. Die Simulationen zu Demo und Update prüfen die Trennung bzw. den Erhalt der Kennung. Für die Upgradeprüfung wie unten die Stände 1.16.2 und 1.17.0 vorbereiten. 1.16.2 hat noch keine gespeicherte Auswahl. Der simulierte Folgeupdate-Stand ist 1.17.1.

Für den gezielten Browserlauf im vorbereiteten Verzeichnis mit gesetztem CHROME `node --test --test-name-pattern=RA-061 <Checkout>/qa/browser.cjs` ausführen. Auf dem iPad in Safari, installierter WebApp und lokaler HTML getrennt schließen und neu öffnen. Mit und ohne Sperre, nach Update und mit vorübergehend fehlendem Ordnerzugriff prüfen. Nur die Auswahl im jeweiligen Speicherbereich darf wiederkehren.

# Entwicklungstests für 1.16.2

Die 271 Pflichtfälle behalten ihre IDs. Die vorhandenen Fälle zu Unterordnern und Favoriten prüfen zusätzlich Schreibabbruch, erneuten Versuch, konkurrierende Vorschaubilder, fehlerhaften Sicherungsimport und Wiederherstellung. Dazu nutzt die Node-Simulation synthetische Eingaben. Für die Upgradeprüfung wie unten 1.16.1 und 1.16.2 in getrennten Verzeichnissen vorbereiten. Der simulierte nächste Stand ist 1.16.3.

## Separate Mediendiagnose

Im Checkout mit derselben Playwright-, Chromium- und FFmpeg-Umgebung wie für die Pflichtprüfung ausführen. Bei extern bereitgestelltem Chromium den Pfad zur ausführbaren Datei über CHROME setzen. Das Skript arbeitet im frisch vorbereiteten Verzeichnis. Es startet keine Veröffentlichung.

```sh
repo=$(pwd)
out=$(mktemp -d)
python3 qa/prepare.py "$out/media" &&
  (cd "$out/media" && node "$repo/qa/media-diagnostics.cjs") >"$out/media.jsonl"
```

Der Zusatzlauf prüft die WebApp und HTML je zehnmal in getrennten Prozessen und Browserprofilen mit je 20 Wechseln. Jeder Lauf erhält 45 Sekunden. Ein gescheiterter Browserstart vor dem ersten Lauf ergibt BLOCKED mit null Versuchen. Die JSONL-Ausgabe nennt je Ausgabe Versuch, ersten nicht bestandenen Versuch, Status und Messpunkte. Bei einem Abbruch die bis dahin vorhandenen Ereignisse, einen gemeldeten Tab-Absturz und ein Zeitlimit getrennt auswerten. Ein Folgelauf ersetzt kein früheres Ergebnis.

Die Messpunkte erfassen offene Blob-URLs, Vorschauen, Player, DOM- und Videoelemente sowie den verfügbaren JavaScript-Heap. Ein fehlender Heapwert bleibt null. Die Messung erfasst weder Decoder- noch vollständigen Prozess- oder Gerätespeicher. Sie ergänzt B013 und B014 und ersetzt weder das Pflichtinventar noch die Geräteprüfung. Auf dem iPad die Wechsel in Safari, installierter WebApp und lokaler HTML getrennt prüfen.

# Entwicklungstests für 1.16.1

RA-030 · AK7 zur Fokusführung beim Import. Die vier neuen Fälle B025–B028 prüfen in WebApp und HTML das Schließen der Einstellungen vor dem Schreiben, den Fokus der Ersetzen-Bestätigung und die Rückkehr zur Mediathek. B019/B020 prüfen zusätzlich Speicherfehler, erneuten Versuch und Ersetzen. Das Verzeichnis umfasst jetzt 271 Pflichtfälle. Der simulierte Folgeupdate-Stand ist 1.16.2.

Für den Upgrade-Test die beiden Stände 1.16.0 und 1.16.1 getrennt mit `python3 qa/prepare.py <Ausgabeordner>` vorbereiten. Im Checkout 1.16.1 mit gesetztem CHROME `node qa/upgrade.cjs <Ordner-1.16.0> <Ordner-1.16.1>` ausführen. Für den gezielten Nachtest im vorbereiteten Ordner 1.16.1 mit `node --test --test-name-pattern='RA-030' <Pfad-zum-Checkout>/qa/browser.cjs` starten. Gesamtprüfung und Abdeckungsmessung wie unten nacheinander durchführen. Ergebnisse und offene Gerätetests in qa/evidence/1.16.1/DEV.md.

# Entwicklungstests für 1.16.0

Die Befehle und die Umgebung unten gelten weiter. 267 Pflichtfälle einschließlich B017–B018 für die Suche und B019–B024 für lokale Favoritensicherungen. RA-019 erweitert die bestehende Symbolprüfung. Der simulierte Folgeupdate-Stand ist 1.16.1.

Für die zusätzliche Upgradeprüfung zuerst 1.15.1 und danach 1.16.0 jeweils aus ihrem eigenen Checkout per `python3 qa/prepare.py <Ausgabeordner>` in zwei getrennten Verzeichnissen vorbereiten. Im Checkout 1.16.0 mit gesetztem CHROME anschließend `node qa/upgrade.cjs <Ordner-1.15.1> <Ordner-1.16.0>` ausführen. Die Prüfung umfasst das Dekodieren der Tab-Symbole nach Offline-Neustart. Testläufe und Abdeckungsmessung nacheinander starten. Ergebnisse und offene Gerätetests in qa/evidence/1.16.0/DEV.md.

# Entwicklungstests für 1.15.1

Ergänzung zur Anleitung für 1.15.0. Die Befehle und die Testumgebung gelten weiterhin. Die Freigabeprüfung erwartet 259 Testfälle einschließlich B015 und B016. Die beiden neuen Fälle starten die gebauten Dateien ohne den App-Adapter. Sie halten eine unabhängige IndexedDB-Transaktion offen, wählen B aus und versuchen erneut, Hinzufügen zu öffnen. Nach dem Abschluss testen sie Dialogabbruch, einen erzwungenen Schreibabbruch bei C, erneute Auswahl und Neustart. Das Verfahren prüft den zuletzt gemeldeten Fehler RA-024 in beiden Varianten. Die simulierte nächste Updateversion ist 1.15.2. Die erneute Upgradeprüfung zielt auf 1.15.1.

Die Ergebnisse für 1.15.1 stehen unter qa/evidence/1.15.1. Die Dateien unmittelbar in qa/evidence dokumentieren weiterhin den Stand 1.15.0.

# Entwicklungstests für 1.15.0

## Frischer Projektstand

Prüfumgebung Linux x86_64, Python 3.12.16, Node 24.24.0 mit integriertem Acorn 8.19.0, FFmpeg 7.1.6 mit libx264, Playwright 1.62.1 und Headless Chromium 158.0.8127.0. Playwright und Chromium sind ausschließlich Testwerkzeuge außerhalb der Auslieferung. Bei extern bereitgestelltem Playwright den Modulpfad per NODE_PATH setzen. CHROME ist der Pfad zur ausführbaren Chromium-Datei. Ohne CHROME verwendet Playwright seine installierte Standardversion. Alle Tests nutzen synthetische Eingaben, eigene Browserprofile, eigene IndexedDB und Ressourcen auf 127.0.0.1. Kein Zugriff auf Nutzermedien.

Im Stamm eines frischen Checkouts mit installiertem Werkzeug starten. Einmalig im Git-Checkout den lokalen Hook aktivieren.

```sh
git config core.hooksPath .githooks
node -p "require('playwright/package.json').version"
ffmpeg -version
out=$(mktemp -d)
python3 tools/release.py "$out/check" &&
python3 qa/measure.py . "$out/current.json" --browser > "$out/coverage.tap"
```

Der erste Befehl für den Release erstellt nur bei vollständiger Testliste und korrekten Versionshashes ein candidate.zip mit web/, local.html und results.json. Kein Deployment. Der absichtlich fehlschlagende Kontrollfall steht im separaten controls.json. Die fünf Kontrollen decken vollständig, fehlgeschlagen, fehlend, blockiert und übersprungen ab. Exitcode ungleich null sperrt die Ausgabe. Die Testliste ist über ihren Hash in gate.py fixiert. Bei einer Änderung IDs, Gruppenzuordnung und erwartete Anzahl vor der Anpassung des Hashs prüfen. Keine alte ZIP als Ergebnis eines neuen Laufs verwenden. Der Hook kontrolliert main, gh-pages und Versions-Tags auf dem eingerichteten Git-Client. Er stellt keine serverseitige Branch Protection dar. Die technische Schranke ersetzt weder Q01 bis Q10 noch die Freigabe durch den Eigentümer.

## Inventar

Die Position in jeder Gruppe von required.json bestimmt die ID ab 001. results.json hält die IDs und Sollnamen mit PASS, FAIL, BLOCKED oder NOT RUN fest. Zusätzliche Fälle, doppelte Ergebnisse, fehlende Programme und Prozessfehler schließen das Gate. Fälle aus identischen Funktionsbereichen werden als Testläufe gezählt. Sie sind keine Aussage zur Anzahl unabhängiger Produkteigenschaften.

| Bereich | Ziel und Daten |
|---|---|
| L001–008 | Katalogmodell beider Ausgaben, Pfade, Zeitangaben und Metadaten |
| L009–128 | Regressionen in findings, Node-DOM und Datenbankmodell. Benannte Varianten verwenden die im Titel angegebene Ausgabe. boot ohne explizites Skript nutzt die HTML-Ausgabe, packaged die zusammengefügten Webmodule. |
| L129–132 | Lokale HTML und Navigation |
| L133–135 | WebApp, Offline-Verhalten am Ursprung / |
| L136–140 | Speichermodell beider Ausgaben |
| L141–173 | Player der Einzeldatei und gemeinsames Modell |
| L174–175 | Webcode und Datenschutz |
| L176–181 | Releaseprüfung, UI-Texte und FFmpeg-Testbilder |
| L182–209 | Browser-Simulation mit Webmodulen sowie HTML- und CSS-Abgleich |
| L210–212 | Version, Aktualisierung und Offline-Cache der WebApp |
| L213–218 | Darstellung und Zugänglichkeit beider Varianten |
| P001–003 | Wiederholung der drei Offline-Prüfungen im Unterpfad /reelattic/. P001 testet explizit den anderen Abrufpfad. Die übrigen Prüfungen überlappen mit L134–135. |
| C001–010, I001–002 | Modell bzw. Icons beider Ausgaben |
| D001–005, E001–005 | Datenschutz und Medienintegrität, Demo aus bzw. nur in Testkopie ein |
| B001–014 | Jeweils Web und lokale Datei in Chromium. Blockierter Start, Leseabbruch, Transaktionsfehler, konkurrierende Aktualisierung, Ansicht, Favoriten, 20 Medienzyklen. Temporäre Kopien enthalten ausschließlich zur Beobachtung einen Testzugang. |

Die 218 Titel und ihre Reihenfolge stimmen mit dem ursprünglichen 1.14.1-Lauf überein. Testanpassungen betreffen isolierte Pfade, generierte MOV-Größe, geprüfte Icon-Referenz, simulierte Folgeversion, Versionsfeld, Wartezeit bis zur Transaktionsbestätigung und Ausführung des Leseabschlusses nach getAll. Der isolierte Zurück-Test erhält die neue Navigationsgeneration. Die drei Pfadtests werden zusätzlich ausgewiesen. Fehlende frühere Buildverzeichnisse werden nicht benötigt.

## Vergleich und Abdeckung

Die Referenz ist der Commit 7f136b0779ea82e85d5f24e29d6a41078d1f8f01. In einem Checkout mit Historie ausführen. Für einen exportierten Projektstand kann das Archiv dieses Commits in das Verzeichnis base entpackt werden.

```sh
mkdir "$out/base"
git archive 7f136b0779ea82e85d5f24e29d6a41078d1f8f01 | tar -xf - -C "$out/base"
python3 qa/measure.py "$out/base" "$out/base.json" > "$out/base.tap"
python3 qa/prepare.py "$out/after"
python3 qa/prepare.py "$out/before" "$out/base"
node qa/upgrade.cjs "$out/before" "$out/after"
node qa/compare.cjs "$out/before" "$out/ref" 3
node qa/compare.cjs "$out/after" "$out/next" 3
```

inspect.cjs misst statisch die sechs gelieferten Skripte und instrumentiert für Q04 nur Wegwerfkopien von Modell und App. Die Anker folgen den zehn Auditbereichen. Ein Treffer verlangt einen tatsächlich betretenen Funktionskörper im erfolgreichen Sollprüfungs-Lauf. probe.cjs sammelt IDs in Node- und VM-Kontexten, lab.cjs zusätzlich die Browserkontexte vor einem Reload. measure.py vereinigt die Mengen und bricht bei Fehlern ab. Zeile und nullbasierte Spalte gelten innerhalb der jeweiligen Version. Die Vollinventare einschließlich nicht erreichter Funktionen liegen unter qa/evidence. Abdeckung bezieht sich auf Funktionen, nicht auf Zeilen, Zweige oder vollständiges Produktverhalten.

# Datenschutzprüfung vor jedem Release

Im Repository mit Node.js 24 ausführen. Für die zusätzliche Prüfung der Einzeldatei ihren aktuellen Pfad angeben.

    node --test qa/catalog.mjs
    node qa/icons.mjs /pfad/zur/ReelAttic.html
    node qa/privacy.mjs
    node qa/privacy.mjs /pfad/zur/ReelAttic.html

Der Test verwendet nur Node-Bordmittel. Er liefert keine juristische Bewertung. Prüfwerte nur nach inhaltlicher Freigabe ändern. Das Manifest der neun ursprünglichen Clips bleibt unverändert.

## Inventar ab 1.11.0

| Bereich | Zweck und Umfang | Prüfkriterium |
|---|---|---|
| IndexedDB | mediathek-lokal-katalog-v1, Store videos mit Metadaten, Bildern, Fortschritt, Favoriten, erstem Hinzufügen und letztem Wiedergabestart, Ausschlüssen und optionalen Ordnerverweisen | Keine Videokopien, keine Demo-Einträge. Datenbank nach Rücksetzen entfernt. |
| Lokaler Speicher | mediathek. mit den im Test erfassten Schlüsseln für Darstellung, Wiederverbindung, PIN-Prüfdaten und Passkey-Zuordnung. reelattic.available: je App-Pfad | Keine Klartext-PIN. Eigene Schlüssel beim Rücksetzen löschen. Passkey im Passwortmanager separat behandeln. |
| Sitzung | mediathek.ready.180 und frühere Fassungen für den Offline-Hinweis | Bei Rücksetzen Einträge der eigenen Sitzung entfernen. |
| App-Cache | mediathek-ipad-shell-180 und Vorgänger, reelattic-bundle: und reelattic-demo-v1: jeweils für den eigenen Pfad | Nur App-Ressourcen und Demofilme. Fremde Einträge bewahren. Registrierung des eigenen Service Workers entfernen. |
| Netzwerk | Aktuelle App unter eigenem Pfad, Versionsprüfung und Installation, neun optionale Demofilme | Keine privaten Dateinamen, Videos, Vorschaubilder, PINs oder Suchbegriffe übermitteln. Keine Telemetrie, Werbung, Analyse, externen Schriften oder Bibliotheken. |
| Nutzergeste | Systemfreigabe, Zwischenablage, Links zu weiteren Informationen | Nur nach bewusster Aktion. Externe Links ohne Referrer. Handlungen von Browser, Hosting und Speicheranbieter gesondert beurteilen. |
| Einzeldatei | Lokale Medien und Code im Dokument, keine Serverfunktionen | Keine automatischen Netzaufrufe der App oder Service-Worker-Installation. |

## Manueller Nachtest

1. In einem frischen Testprofil Netzwerk und Speicher vor und nach jedem Schritt vergleichen. Nur synthetische Dateien, Suchbegriffe und Test-PIN verwenden. Keine sensiblen Mitschnitte ins Repository einchecken.
2. Erststart, Online- und Offline-Aufruf, PIN-Sperre, Rechteinformationen, Geräteanmeldung, App-Wechsel, Demo, Suche, Wiedergabe, Teilen, Update und erneuten Start abdecken. Empfänger, Cookies, neue Speicherschlüssel und Löschpfade mit dem Inventar abgleichen.
3. Rücksetzen abbrechen, anschließend im isolierten Testprofil bestätigen. Vor dem Neustart Speicher prüfen. Fremde Einträge und Originalmedien müssen bestehen bleiben. Auch Sperre bei blockierter Datenbank und Neuinstallation nach Online-Start prüfen.
4. Texte, Rechtsgrundlagen und Erforderlichkeit je Speicherzugriff, neue Anbieter sowie Rechte an Medien neu bewerten. Änderungen, Testumgebung, erfolgreiche und fehlgeschlagene Prüfungen, iPad-Resttests und Grenzen je Release protokollieren.


## Katalog ab 1.13.0

- Für ein Bestandsvideo ohne Importzeit darf das Update kein fiktives Datum erzeugen. Vorschaubild, langes Drücken und reines Laden dürfen den letzten Wiedergabestart nicht setzen.
- Zwei gleichnamige Dateien in verschiedenen Ordnern getrennt markieren. Konto, Cloud, Upload oder Kopie sind dafür nicht erforderlich. Erst nach erfolgreichem Schreiben eine Bestätigung anzeigen. Bei gesperrtem Speicher den bisherigen Stand behalten.
- Unterordner ausschließen und Quelle entfernen. Prüfen, dass nur zugehörige Favoriten verschwinden. Danach Testprofil zurücksetzen und die Löschung der Datenbank prüfen.
- Bei aktivierter Testdemo Favoriten ändern und die Demo beenden. Im realen Katalog dürfen keine neuen Demo-Einträge oder Änderungen an bestehenden Favoriten auftauchen.

## Nachtests ab 1.13.1

Beide Ausgaben mit synthetischen Testfilmen prüfen. Umgebung, Berechtigung und tatsächliche Abspielbarkeit getrennt erfassen.

- RA-006 · Bei 320 × 220, 240, 270 und 320 CSS-Pixeln Höhe jede der acht Optionen durch Scrollen erreichen. Die letzte mehrzeilige Zeile muss vollständig sichtbar sein. Höhe ab 44 px und Treffer oben, mittig und unten prüfen. Jeweils auswählen und Häkchen nach erneutem Öffnen prüfen.
- RA-010 · Dateiauswahl laden, neu starten, Suche fokussieren und zur Verbindungsaktion scrollen. Deren Oberkante muss unter der Chipleiste und die Unterkante im sichtbaren Bereich liegen. Aktion auslösen und abbrechen. Bei vollständigem Zugriff verschwindet die Statuszeile. Alle Designs sowie Tastatur und Rotation am iPad prüfen.
- RA-008 · Zwei Ordner mit Unterordnern hinzufügen, offline neu starten und per PIN entsperren. Bei zwei lesbaren gespeicherten Ordnerverweisen beide Filme ohne Auswahl abspielen. Eine langsame Quelle darf den zweiten Ordner nicht aufhalten. Während der Verbindung einen verfügbaren Film starten und wieder schließen. Danach den zweiten abspielen.
- Bei erforderlicher Freigabe erst nach gezielter Nutzeraktion nachfragen. Ablehnung darf keine Schleife auslösen. Teilzugriff, deaktivierte Automatik, unveränderte Favoriten und Fortschritt prüfen. Ohne wiederverwendbaren Verweis den Originalordner gezielt erneut wählen. Nur bei einer eindeutig adressierten, vollständig passenden Auswahl entfällt die zweite Bestätigung. Bei gleichnamigen Quellen oder Abweichungen die Zuordnung prüfen. Ein wiederhergestellter Katalog allein ist kein Nachweis für Dateizugriff.

## Nachtests ab 1.14.0

- RA-019 · Quelle ist die am 27.12.2026 freigegebene quadratische Vorlage „Vergrößertes schwarzes Filmstreifen-Logo.png“ (SHA-256 7ec7cd2c13a75193bbf1a9d40a4ab96273362be361bf1c7083960802e6470af2). Für die spätere native App dasselbe Original verwenden. Im Web 180, 192 und 512 px ohne Beschnitt mit Lanczos abgeleitet. Favicon und Apple-Touch-Icon in der HTML-Datei eingebettet. Nach Update und Offline-Neustart auch bei bestehender Homescreen-Installation prüfen. Keinen Speicher löschen.
- RA-020 · Suche und Aktionsgruppe im geschlossenen Zustand oben und unten ausrichten. Lupe antippen, live suchen, Enter drücken, Treffer und Suchtext kontrollieren. Fokus muss enden. Erneut tippen, löschen, leere Suche absenden und ohne Zwischentipp eine Aktion auslösen. Schmale Fenster ab 320 px sowie beide Ausrichtungen, alle Designs und VoiceOver prüfen.
- RA-021 · Zwei Mediatheken mit Unterordnern und einem echten Ordner „Favoriten“ verwenden. Die zusätzliche Reihe in Alle zeigt die markierten Videos der aktuellen Auswahl, zusätzlich zu den bisherigen Ordnern. Menü, Liste, Player, letzte Entfernung, Sortierung, Vorschau, Ordnerwechsel, Rückkehr und horizontales Scrollen prüfen. Nach Neuverbindung, Aktualisierung und Offline-Neustart genau ein Katalogeintrag je Original. Gesperrte App und Demo bleiben getrennt.

## Nachtests ab 1.14.1

- RA-019 · Mit dem vorherigen Stand einen Tab, eine Home-Bildschirm-WebApp und eine Verknüpfung vorbereiten. In jedem Kontext aktualisieren und neu öffnen. Mit neuem Tab und separat angelegtem Testeintrag vergleichen. Manifest und PNG-Adressen müssen den jeweiligen kurzen Inhalts-Hash enthalten. Auch offline laden. Bestehende Einträge und Website-Daten nicht löschen. Die Anzeige eines bereits gespeicherten Systemsymbols getrennt von den ausgelieferten Bildern protokollieren.
- RA-020/022 · Die Lupe steht vor der unveränderten Aktionsgruppe. Antippen erlaubt sofortige Eingabe ohne zusätzlichen blauen Rahmen. Bei Tab-Navigation ist der Fokus sichtbar. Rahmenhöhe vergleichen. Enter, erneute Eingabe, Leeren, Sortieren und Update-Punkt prüfen. Wenn die Breite nicht ausreicht, hat das geöffnete Feld eine eigene Zeile.
- RA-023 · Bei 375, 390, 402, 430, 600 und 601 CSS-Pixeln mit und ohne Zurück prüfen. Bei geschlossener Suche nur eine Zeile, mindestens 44 × 44 px je Ziel und kein horizontales Scrollen. Wenn der verfügbare Platz bei 320 px nicht reicht, bleiben Lupe und Aktionen gemeinsam in der zweiten Zeile. Mit langen Ordnernamen, Drehung und VoiceOver nachtesten.
- RA-021 · Zwei Testmediatheken mit je sechs abspielbaren lokalen Videos verwenden. In Alle zur Liste wechseln. Zwei und dann in einem frischen Durchlauf zwölf verschiedene Herzen unmittelbar markieren. Im automatisierten Browser dieselben Klicks im selben JavaScript-Durchlauf und in getrennten Durchläufen mit 50, 75 und 100 ms Abstand auslösen. Bedienbarkeit, aktive Herzen, Reihenfolge, Datenbank und Originalkarten abgleichen. Nur die Favoritenreihe darf sich ändern. Quelle wechseln, abspielen und neu laden. In umgekehrter Reihenfolge alle Markierungen entfernen und erneut laden. Keine verwaiste Reihe, weiterhin zwölf Originaleinträge.
