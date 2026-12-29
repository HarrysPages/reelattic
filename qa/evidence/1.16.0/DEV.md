# ReelAttic 1.16.0 · Entwicklungsprüfung

29.12.2026 · Basis 1.15.1 (451d46b) · WebApp und lokale HTML · Demo aus

**Ergebnis.** Alle 267 Pflichtfälle bestanden. Bereit für unabhängige QA. Die Abnahme auf dem iPad und die persönliche Releasefreigabe stehen aus. Die Entwicklungsprüfung entscheidet weder über das tatsächliche Safari-Tab-Symbol noch über die iPad-Tastatur.

## Änderungen und Prüfergebnisse

### RA-019 · Tab-Symbol

Das freigegebene schwarz-weiße Motiv liegt zusätzlich mit eigenen Dateinamen in 16, 32, 48 und 64 Pixeln vor. Die lokalen Verweise und Versionsprüfsummen wurden aktualisiert. Die vorhandenen freigegebenen Größen 180, 192 und 512 bleiben erhalten. Die Einzeldatei bettet Tab-Symbole ein.

Die statische Prüfung vergleicht Größen, Hashes und Verweise. Beim verschärften Offline-Test zeigte sich zunächst ein Dekodierfehler. Der bisherige Updater übernimmt nur die elf bekannten Dateien. Der neue Service Worker ergänzt die Tab-Symbole, ohne beim Vorbereiten die installierte Startseite auszutauschen. Der erneute Chromium-Test von 1.15.1 auf 1.16.0 lud in beiden Ausgaben nach Offline-Neustart alle fünf verlinkten Tab-Bilder mit den erwarteten Breiten. Zwei Quellen, Favorit, Wiedergabestände und Sortierung blieben erhalten. Ein bereits vom System gespeichertes Symbol kann länger bestehen. Die App löscht dafür keine Nutzerdaten.

### RA-030 · Sicherung der Favoriten

Unter Einstellungen → Favoriten stehen Export und Import bereit. Die JSON-Datei enthält pro Zuordnung eine lokale Quellenkennung, den Ordnernamen, den relativen Dateipfad, die Größe und den Änderungszeitpunkt. Dateinamen und Pfade können vertraulich sein. Als Speicherort für rein lokale Sicherungen „Auf meinem iPad“ wählen. Keine Filme, Bilder, PINs oder Zugriffsrechte in der Datei. Das Zurücksetzen von ReelAttic löscht keine separat gespeicherte Sicherung. Dateien über 16 MiB werden abgewiesen.

Der Import prüft die gesamte Datei vor der Vorschau. Zusammenführen ergänzt Favoriten. Ersetzen erfordert vollständige Zuordnung und eine zweite Bestätigung. Nicht zuordenbare Einträge werden bei bestätigtem Zusammenführen lokal vorgemerkt. Eine eindeutige Verbindung kann die Zuordnung später auflösen. Das Backup stellt keine Ordnerberechtigung wieder her. Eine automatische Synchronisierung ist nicht enthalten.

Chromium B019–B024 mit synthetischen Medien und isolierten Profilen. Geprüft wurden Download und Offline-Import zwischen beiden Ausgaben, ungültige Daten, doppelte, mehrdeutige und fehlende Zuordnungen, Wiederverbinden, Abbruch, Neuversuch, Sperre und Reset. Gezielte Abbrüche der IndexedDB-Transaktion in beiden Modi ließen vorherige Favoriten und Vormerkungen auch nach Neustart unverändert. Ein verspätetes Schließereignis konnte zunächst einen neuen Import verwerfen. Nach der Korrektur bestanden die gezielten Nachtests und der vollständige Lauf.

### RA-031 · Suchtext löschen

Ein X erscheint bei Eingabe und löscht den Text im aktuellen Ordner. Das Feld bleibt beim Löschen geöffnet. Die App erhält den Eingabefokus bei aktiver Suche und aktiviert ihn nach Enter beim Antippen des X nicht erneut.

Chromium B017/B018 prüften je zehn Fensterbreiten von 320 bis 1180 CSS-Pixeln mit simulierten Berührungen. Die äußere Rahmenhöhe stimmte in allen gemessenen Zuständen mit der Aktionsgruppe überein. Das X hatte ein Ziel von 44 × 44 CSS-Pixeln und den Namen „Suchtext löschen“. Geprüft wurden auch lange Eingabe, Enter, Löschen davor und danach, Ordner, Sortierung und Trefferzahl. Sichtkontrolle der Suchleiste, Einstellungen und des Exports in heller und dunkler Darstellung anhand der Chromium-Bilder bei 1024 und 390 Pixeln.

## Umgebung und Grenzen

Linux x86_64, Chromium 158, Node 24.24.0, Python 3.12.16. Getrennte Testprofile, Loopback und lokale Datei. Die Pflichtfälle umfassen statische Prüfungen, Simulationen und Browserläufe. Ein erster paralleler Lauf endete mit 264/267, darunter ein Browserabsturz. Die abschließenden getrennten Läufe erreichten 267/267 und 195/195 im zusätzlichen Messlauf. Der Messlauf wiederholt Fälle und wird nicht auf die Pflichtfälle aufgeschlagen.

WebKitGTK 2.54.3 unter Linux mit virtuellem Bildschirm. In beiden Ausgaben fünf Tab-Verweise, gleiche Rahmenhöhen bei 375, 820 und 1180 Pixeln, Löschen und Import einer synthetischen Sicherung mit Erhalt des Favoriten nach Neuladen geprüft. Bei einem Wiederholungslauf der Einzeldatei erschien die erwartete Importvorschau nicht. In einem frischen, isolierten Speicherprofil bestand der Nachtest. Der erste Testablauf hatte die Rückfrage bei gleichnamiger Quelle nicht behandelt. Im gezielten Nachtest mit bestehendem Katalog wurde die Quelle ausdrücklich erneut verbunden. Die Vorschau zählte einen vorhandenen und null neue Favoriten. Zusammenführen und Neustart bestanden. Der genaue Zustand im ersten Fehlversuch wurde nicht protokolliert. Wiederholten Import mit vorhandenem Katalog in der Geräteprüfung berücksichtigen.

Die gelieferten Webdateien und die Einzeldatei wurden byteweise mit dem erfolgreichen Prüfpaket abgeglichen. Der SHA-256-Wert der Einzeldatei ist `1cddbb0fedc94e823781e8eeedabda65d6b9bea6c403d2e7dacb6a5096b5a376`.

## Auf dem iPad noch zu prüfen

1. RA-019 nach Bereitstellung des Web-Updates in altem und neuem Safari-Tab sowie nach Neustart prüfen. Vorhandene WebApp und Verknüpfung getrennt mit einem zusätzlichen frischen Testeintrag vergleichen. Bestehende Einträge und Website-Daten behalten.
2. RA-030 in Safari, Homescreen und lokalem HTML-Viewer mit Testfavoriten sichern, Abbrechen im Apple-Dialog prüfen, offline einlesen und mit vorhandenem Katalog wiederholen. Nicht zugeordnete Quelle verbinden. Ersetzen nur mit Testdaten. Favoriten in Karussell, Filter, Liste, Menü und Player kontrollieren. Unterstützung von Teilen, Download, Dateiauswahl und dauerhaftem Speicher hängt vom Viewer ab.
3. RA-031 mit sichtbarer iPad-Tastatur und nach „Suchen“ das X antippen. Text und Treffer, offene oder geschlossene Tastatur, erneutes Tippen, Verlassen, Navigation und Fokus prüfen. Für alle drei Tickets Hoch- und Querformat, Split View, Hell, Dunkel, System und VoiceOver berücksichtigen.

## Qualitätsziele

| Ziel | Befund |
|---|---|
| Q01 · P0 | Kein P0 im geprüften Backlog. |
| Q02 · P1 | Nicht erreicht. RA-008 bleibt blockiert. |
| Q03 · Pflichtfälle | 267/267. Keine Auslassung. Fünf Prüfungen der Freigabelogik in controls.json. |
| Q04 · Kernfunktionen | 306/336 erreicht, 91,1 % in zehn Bereichen. Funktionsabdeckung, keine Zweigabdeckung. |
| Q05 · Duplikate | 11 von 6324 tokenhaltigen JS-Zeilen, 0,17 %. |
| Q06 · Komplexität | 38 von 749 Funktionen über 10. Punktuelle Erhöhungen durch zusätzliche Schutzbedingungen bei Import, Wiedergabe, Entfernen und Wiederherstellung. |
| Q07 · JavaScript | Keine unbehandelten Fehler in den überwachten abschließenden Chromium-Fällen. |
| Q08 · Modulzyklen | Zwei statische Importe, kein Zyklus. |
| Q09 · Speicher | B013/B014 mit je 20 Medienzyklen bestanden. Kein vollständiger Heapnachweis. |
| Q10 · Abhängigkeiten | Keine neue externe Laufzeitabhängigkeit. Datenschutztests beider Ausgaben und Demokonfigurationen bestanden. Lokale Vormerkungen im bestehenden Speicher und Exporthinweis in den Datenschutztexten berücksichtigt. Die neun Demomedien blieben unverändert. |

## Q06 · Statische Einzelbewertung

Die folgenden Bewertungen führen die Begründungen der Vorversion mit aktuellen Fundstellen und Messwerten fort.

| Datei, Zeile, Spalte | Funktion | Wert | Entscheidung |
|---|---|---:|---|
| app.js:727:0 | fitPinViewport | 12 | Die Kombination von Tastatur, sichtbarer Fläche und Safe Area muss auch in kleinen Fenstern dieselbe Position ergeben. Geometrie separat prüfen. |
| app.js:826:0 | showConnection | 22 | Die vorhandenen Hinweise kombinieren Teilzugriff, Quelle, Suche und Wiederanmeldung. Textauswahl künftig tabellarisch testen. |
| app.js:1129:0 | showSources | 15 | Offene und ausgeschlossene Quellen haben unterschiedliche Bedienelemente. Zeilenaufbau später extrahieren. |
| app.js:1180:0 | removeAssignment | 30 | Löschgrenzen, Markierungen und Verlauf sind gekoppelt. Eine eigene atomare Entfernungsplanung braucht separate Abnahme. |
| app.js:1347:0 | syncFavoriteCard | 16 | Binäre Einfügeposition, Fokus und Entfernen der letzten Karte sind zeitkritisch. Vor weiterer Teilung Fokus auf dem Gerät nachtesten. |
| app.js:1525:23 | callback | 11 | Die verzögerte Laufzeitsortierung muss Player, Menüs und Vorschau respektieren. Sperrbedingungen gemeinsam testen. |
| app.js:1597:0 | runPosterQueue | 13 | Die Warteschlange priorisiert sichtbare Karten, begrenzt Decoder und steuert Wiederholungen. Scheduler separat profilieren. |
| app.js:2309:0 | showMovieInfo | 16 | Medieninformationen verwenden unterschiedliche verfügbare Metadaten. Fallbacks als eigene Darstellung auslagern. |
| app.js:2365:14 | apply | 12 | Die Rückkehrposition wird je nach Zeile, Ziel und Scrollzustand ermittelt. Erst nach Rotationstests trennen. |
| app.js:2379:0 | openPlayer | 13 | Der Einstieg unterscheidet Demo, Sperre, Originalzugriff und Player. Die Importprüfung verhindert einen Start während des Commit. |
| app.js:2529:0 | clearConfirmed | 13 | Die Bestätigung zum Leeren schützt vor paralleler Auswahl. Wächter künftig mit dem Entfernen abgleichen. |
| app.js:2565:2 | supported | 12 | Die Geräteprüfung unterscheidet sichere Kontexte und verfügbare WebAuthn-Funktionen. Browsermatrix vor Vereinfachung erweitern. |
| app.js:2582:4 | next | 14 | Der vorhandene Decoder prüft unterschiedliche Datentypen und Längen. Sicherheitsrelevante Grenzprüfungen beibehalten. |
| app.js:2625:2 | validate | 16 | Antwortprüfung des Geräts mit mehreren unabhängigen Abbruchbedingungen. Sicherheitsprüfung separat behandeln. |
| app.js:2703:0 | probeDevice | 11 | Geräteerkennung kann während Sperre oder Wechsel enden. Abbruchpfade mit realer Biometrie prüfen. |
| app.js:2754:42 | callback | 16 | Geräteregistrierung erfordert aktuelle Sitzung, gültige PIN und Fehleranzeige. Separater Authentifizierungsumbau erforderlich. |
| app.js:2796:0 | verifyDevice | 14 | Die Anmeldung muss verspätete Ergebnisse und Abbrüche verwerfen. Vor einer Trennung reale Geräte testen. |
| app.js:2849:33 | callback | 21 | PIN-Einrichtung bündelt Bestätigung, Sperrfrist und bisherigen Code. Sicherheitsablauf nicht im Rahmen der Katalogänderung umstellen. |
| app.js:2893:42 | callback | 12 | Die Entsperrung prüft parallele Anfragen und Sitzungswechsel. Separaten PIN-Testplan vorsehen. |
| app.js:2917:0 | restoreCatalog | 17 | Wiederherstellung liest mehrere Datensatzarten, verhindert Doppelungen und beachtet Ausschlüsse. Typen künftig einzeln einlesen. |
| app.js:2938:0 | canSwipe | 15 | Die Randgeste ist bei mehreren aktiven Bedienelementen gesperrt. Ausschlüsse erst nach Touch-Nachtest zusammenfassen. |
| app.js:2963:0 | canPull | 12 | Pull-to-Refresh muss Scrolling, Menüs, Sperre und Dialoge ausschließen. Gestenfreigabe separat testen. |
| app.js:2972:0 | movePull | 12 | Richtungswechsel und diagonale Bewegungen dürfen keine Aktualisierung auslösen. Schwellenwerte zusammenhalten. |
| app.js:2999:38 | callback | 11 | Touchmove unterscheidet Zurück und Herunterziehen. Gemeinsame Gestenerkennung erst auf dem iPad prüfen. |
| app.js:3009:37 | callback | 15 | Touchende trennt gültige, abgebrochene und mehrdeutige Gesten. Touch-IDs und Schwellenwerte gemeinsam erhalten. |
| app.js:3058:0 | paintCoach | 22 | Die Demo-Anleitung variiert pro Schritt. Datengetriebene Darstellung später prüfen. |
| app.js:3106:0 | beginDemo | 12 | Demostart benötigt isolierten Zustand, Offline-Prüfung und Abbruch. Private und synthetische Quellen getrennt halten. |
| app.js:3137:0 | changeLesson | 15 | Lektionswechsel lässt nur bestimmte Aktionen zu. Übergänge künftig als Tabelle modellieren. |
| app.js:3194:0 | retireSession | 11 | Bei Sitzungsende müssen Medien, Verweise und Dialoge zuverlässig freigegeben werden. Reihenfolge beibehalten. |
| app.js:3242:0 | wipeData | 17 | Datenlöschung unterscheidet Teilerfolg und vollständiges Löschen. Keine Zusammenlegung von Fehlerpfaden. |
| catalog-model.js:69:7 | restoreRecord | 16 | Alte und neue Datensätze mit optionalen Feldern werden normalisiert. Kompatibilitätsregeln separat pflegen. |
| catalog-model.js:84:7 | compareCatalogVideos | 14 | Acht Sortierarten, fehlende Werte und Gleichstände sind zentral definiert. Testmatrix vor weiterer Aufteilung erhalten. |
| offline.js:133:2 | run | 18 | Der Offline-Aktualisierungsvorgang prüft Version, Vollständigkeit und Rückfall auf bisherigen Cache. Separater Updateumfang. |
| offline.js:218:24 | callback | 22 | Löschen von Offline-Daten prüft Geltungsbereich und geteilte Speicherung. Keine Lockerung der Löschgrenzen. |
| reel-player.js:88:2 | checkpoint | 12 | Positionssicherung unterscheidet Ende, Abbruch und ungültige Zeiten. Playerlogik bleibt separat. |
| reel-player.js:287:36 | callback | 18 | Tastaturbefehle müssen native Bedienung und Eingabefelder ausnehmen. Erst mit Gerätetests vereinfachen. |
| reel-player.js:317:42 | callback | 14 | Metadaten kommen asynchron. Offene Position und Dauer dürfen nur für das aktuelle Video übernommen werden. |
| reel-player.js:431:2 | enterPip | 26 | Bild-in-Bild hat mehrere Browserpfade. Der bestehende Fallback benötigt reale Safari- und Gerätetests. |
