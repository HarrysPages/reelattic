# ReelAttic 1.16.1 · RA-030 · Entwicklungsprüfung

29.12.2026 · Basis 1.16.0 (e043d3c) · WebApp und lokale HTML · Demo aus

**Stand** · Die Nacharbeit ist bereit für den unabhängigen QA-Nachtest. Kein Produktivrelease. Die iPad-Abnahme steht aus.

## Änderung und Abnahmekriterien

Nach Auswahl von „Favoriten zusammenführen“ oder „Bestehende Favoriten ersetzen“ schließen sich die Einstellungen sofort. Beim Ersetzen bleibt die Bestätigung aktiv. Ihr Titel erhält den Fokus. Nach dem Speichern oder nach Abbruch dieser Bestätigung liegt der Fokus auf der Mediathek. Ein Speicherfehler lässt den Importdialog mit der Fehlermeldung für einen neuen Versuch offen. Ein verzögertes Schließereignis der Einstellungen kann den laufenden Import nicht mehr verwerfen.

Der Export und ein Abbruch vor Wahl einer Importoption bleiben in den Einstellungen. Die Erfolgsmeldung wird erst nach dem Speichern in der Mediathek ausgegeben. Die Codeprüfung umfasste auch App-Sperre, Datenlöschung und das Schließen per Hintergrund. Die Änderung betrifft weder Videodateien noch das Format der Sicherungen.

## Tatsächlich geprüft

Linux x86_64, Chromium 158, Node 24.24.0, Python 3.12.16. Lokale Testdaten, WebApp auf Loopback und Einzeldatei. Touch in Chromium simuliert. WebKitGTK 2.54.3 unter Linux mit virtuellem Bildschirm und programmgesteuerten Interaktionen.

| Prüfung | Beobachtung |
|---|---|
| AK7 vor der Korrektur | Auf 1.16.0 scheiterten alle vier neuen Fälle. Die Einstellungen blieben offen. Beim Zusammenführen landete der Fokus wieder auf ihrem Titel. |
| AK2, AK4, AK7 nach der Korrektur | 10/10 gezielte Chromium-Fälle bestanden, B019–B028. Importvorschau, Duplikate, beide Importwege, Bestätigung, Abbruch, Speicherfehler, Wiederholung, Erhalt nach Neustart und Fokus geprüft. |
| Ergänzende Chromium-Prüfung | Je Ausgabe sechs Fälle. Leere Mediathek mit vorgemerkter Zuordnung, X vor der Wahl, X, Escape und Tippen außerhalb der Bestätigung sowie bestätigtes Ersetzen. Alle bestanden. |
| WebKitGTK | Beide Ausgaben bestanden Zusammenführen, Abbrechen und Bestätigen beim Ersetzen, Fokusprotokoll und erneutes Laden. Im ersten Weblauf war der Testfilm noch nicht zugeordnet. Die Bestätigung war folgerichtig gesperrt. Mit explizitem Warten auf die sichtbare Videokarte und getrennten Profilen bestanden zwei Webläufe und ein HTML-Lauf. Die Ursache des ersten nicht zugeordneten Eintrags ist nicht abschließend belegt. |
| Update 1.16.0 auf 1.16.1 | In beiden Ausgaben offline neu gestartet. Zwei Quellen, Sortierung, Favorit und Wiedergabestand blieben erhalten. |
| Gesamtprüfung | Erster Lauf 270/271. B014 in der lokalen HTML fehlgeschlagen. Zweiter Lauf 271/271 ohne ausgelassene Pflichtfälle. Separater Messlauf 199/199, mit Überschneidungen. |
| Auslieferungsdateien | Webdateien und HTML mit den getesteten Bytes im erfolgreichen Prüfpaket abgeglichen. |

## Offener Befund QA-B014

Im ersten Gesamtlauf scheiterte der Test mit 20 Medienzyklen. Bei drei gezielten Wiederholungen stürzte im ersten Lauf der Chromium-Tab ab. Die beiden nächsten Läufe bestanden. Die Fehlermeldung beim Abschluss in qa/lab.cjs, Zeile 51, lautete „page.waitForTimeout: Page crashed“. Der Befund trat schon in 1.16.0 auf. Er ist weiterhin offen. Weder die Ursache noch ein Zusammenhang mit dem Favoritenimport sind belegt. Ein erfolgreicher Gesamtlauf belegt keine dauerhafte Stabilität.

## Noch auf dem iPad zu testen

1. In Safari, als Homescreen-App und in der lokalen HTML in Dropbox mit einer Testsicherung und Testfavoriten beginnen. Beide Importoptionen mit Touch und anschließend mit VoiceOver bedienen.
2. Zusammenführen wählen. Die Einstellungen müssen sofort verschwinden. Nach dem Speichern die Meldung, den Fokus in der Mediathek und die Favoriten nach Neustart prüfen.
3. Ersetzen wählen. Nur die Bestätigung darf aktiv bleiben. Abbrechen und unveränderte Favoriten prüfen. Danach mit Testdaten bestätigen und Fokus sowie gespeicherte Auswahl nach Neustart kontrollieren.
4. Den Vorgang mit bereits eingerichteter Quelle und nativer Dateiauswahl wiederholen. Einen Abbruch vor der Optionswahl getrennt prüfen. Speicherfehler wurden im Browser simuliert. Für QA-B014 auf dem Gerät wiederholt Vorschau und Wiedergabe wechseln.

## Qualitätsziele

| Ziel | Befund |
|---|---|
| Q01 · P0 | Kein P0 im geprüften Backlog. |
| Q02 · P1 | Nicht erreicht. RA-008 ist blockiert. QA-B014 bleibt separat offen. |
| Q03 · Pflichtfälle | 271/271 im zweiten Lauf. Fünf Prüfungen der Freigabelogik. |
| Q04 · Kernfunktionen | 307/337 erreicht, 91,1 % in zehn Bereichen. Funktionsabdeckung, keine Zweigabdeckung. |
| Q05 · Duplikate | 11 von 6337 tokenhaltigen JS-Zeilen, 0,17 %. |
| Q06 · Komplexität | 38 von 750 Funktionen über 10. Werte und betroffene Funktionen wie in 1.16.0. |
| Q07 · JavaScript | Keine unbehandelten Fehler in den überwachten Chromium-Fällen des zweiten Gesamtlaufs. |
| Q08 · Modulzyklen | Zwei statische Importe, kein Zyklus. |
| Q09 · Speicher | B013/B014 mit je 20 Medienzyklen im zweiten Lauf bestanden. B014 bleibt instabil. Kein vollständiger Heapnachweis. |
| Q10 · Datenschutz | Prüfungen für WebApp und HTML mit und ohne Demo bestanden. Keine neue Laufzeitabhängigkeit. Alle neun Demomedien unverändert. |

SHA-256 der lokalen HTML-Datei · `945911461e6c01fdb8fa9eb3cf8dffd5ccd0225af6fa6e5aabd23bac9bf1de0f`

## Q06 · Statische Einzelbewertung

Fortgeschriebene Begründungen aus 1.16.0 mit neu gemessenen Fundstellen.

| Datei, Zeile, Spalte | Funktion | Wert | Entscheidung |
|---|---|---:|---|
| app.js:727:0 | fitPinViewport | 12 | Die Kombination von Tastatur, sichtbarer Fläche und Safe Area muss auch in kleinen Fenstern dieselbe Position ergeben. Geometrie separat prüfen. |
| app.js:826:0 | showConnection | 22 | Die vorhandenen Hinweise kombinieren Teilzugriff, Quelle, Suche und Wiederanmeldung. Textauswahl künftig tabellarisch testen. |
| app.js:1129:0 | showSources | 15 | Offene und ausgeschlossene Quellen haben unterschiedliche Bedienelemente. Zeilenaufbau später extrahieren. |
| app.js:1180:0 | removeAssignment | 30 | Löschgrenzen, Markierungen und Verlauf sind gekoppelt. Eine eigene atomare Entfernungsplanung braucht separate Abnahme. |
| app.js:1347:0 | syncFavoriteCard | 16 | Binäre Einfügeposition, Fokus und Entfernen der letzten Karte sind zeitkritisch. Vor weiterer Teilung Fokus auf dem Gerät nachtesten. |
| app.js:1525:23 | callback | 11 | Die verzögerte Laufzeitsortierung muss Player, Menüs und Vorschau respektieren. Sperrbedingungen gemeinsam testen. |
| app.js:1597:0 | runPosterQueue | 13 | Die Warteschlange priorisiert sichtbare Karten, begrenzt Decoder und steuert Wiederholungen. Scheduler separat profilieren. |
| app.js:2319:0 | showMovieInfo | 16 | Medieninformationen verwenden unterschiedliche verfügbare Metadaten. Fallbacks als eigene Darstellung auslagern. |
| app.js:2375:14 | apply | 12 | Die Rückkehrposition wird je nach Zeile, Ziel und Scrollzustand ermittelt. Erst nach Rotationstests trennen. |
| app.js:2389:0 | openPlayer | 13 | Der Einstieg unterscheidet Demo, Sperre, Originalzugriff und Player. Die Importprüfung verhindert einen Start während des Commit. |
| app.js:2545:0 | clearConfirmed | 13 | Die Bestätigung zum Leeren schützt vor paralleler Auswahl. Wächter künftig mit dem Entfernen abgleichen. |
| app.js:2581:2 | supported | 12 | Die Geräteprüfung unterscheidet sichere Kontexte und verfügbare WebAuthn-Funktionen. Browsermatrix vor Vereinfachung erweitern. |
| app.js:2598:4 | next | 14 | Der vorhandene Decoder prüft unterschiedliche Datentypen und Längen. Sicherheitsrelevante Grenzprüfungen beibehalten. |
| app.js:2641:2 | validate | 16 | Antwortprüfung des Geräts mit mehreren unabhängigen Abbruchbedingungen. Sicherheitsprüfung separat behandeln. |
| app.js:2719:0 | probeDevice | 11 | Geräteerkennung kann während Sperre oder Wechsel enden. Abbruchpfade mit realer Biometrie prüfen. |
| app.js:2770:42 | callback | 16 | Geräteregistrierung erfordert aktuelle Sitzung, gültige PIN und Fehleranzeige. Separater Authentifizierungsumbau erforderlich. |
| app.js:2812:0 | verifyDevice | 14 | Die Anmeldung muss verspätete Ergebnisse und Abbrüche verwerfen. Vor einer Trennung reale Geräte testen. |
| app.js:2865:33 | callback | 21 | PIN-Einrichtung bündelt Bestätigung, Sperrfrist und bisherigen Code. Sicherheitsablauf nicht im Rahmen der Katalogänderung umstellen. |
| app.js:2909:42 | callback | 12 | Die Entsperrung prüft parallele Anfragen und Sitzungswechsel. Separaten PIN-Testplan vorsehen. |
| app.js:2933:0 | restoreCatalog | 17 | Wiederherstellung liest mehrere Datensatzarten, verhindert Doppelungen und beachtet Ausschlüsse. Typen künftig einzeln einlesen. |
| app.js:2954:0 | canSwipe | 15 | Die Randgeste ist bei mehreren aktiven Bedienelementen gesperrt. Ausschlüsse erst nach Touch-Nachtest zusammenfassen. |
| app.js:2979:0 | canPull | 12 | Pull-to-Refresh muss Scrolling, Menüs, Sperre und Dialoge ausschließen. Gestenfreigabe separat testen. |
| app.js:2988:0 | movePull | 12 | Richtungswechsel und diagonale Bewegungen dürfen keine Aktualisierung auslösen. Schwellenwerte zusammenhalten. |
| app.js:3015:38 | callback | 11 | Touchmove unterscheidet Zurück und Herunterziehen. Gemeinsame Gestenerkennung erst auf dem iPad prüfen. |
| app.js:3025:37 | callback | 15 | Touchende trennt gültige, abgebrochene und mehrdeutige Gesten. Touch-IDs und Schwellenwerte gemeinsam erhalten. |
| app.js:3074:0 | paintCoach | 22 | Die Demo-Anleitung variiert pro Schritt. Datengetriebene Darstellung später prüfen. |
| app.js:3122:0 | beginDemo | 12 | Demostart benötigt isolierten Zustand, Offline-Prüfung und Abbruch. Private und synthetische Quellen getrennt halten. |
| app.js:3153:0 | changeLesson | 15 | Lektionswechsel lässt nur bestimmte Aktionen zu. Übergänge künftig als Tabelle modellieren. |
| app.js:3210:0 | retireSession | 11 | Bei Sitzungsende müssen Medien, Verweise und Dialoge zuverlässig freigegeben werden. Reihenfolge beibehalten. |
| app.js:3258:0 | wipeData | 17 | Datenlöschung unterscheidet Teilerfolg und vollständiges Löschen. Keine Zusammenlegung von Fehlerpfaden. |
| catalog-model.js:69:7 | restoreRecord | 16 | Alte und neue Datensätze mit optionalen Feldern werden normalisiert. Kompatibilitätsregeln separat pflegen. |
| catalog-model.js:84:7 | compareCatalogVideos | 14 | Acht Sortierarten, fehlende Werte und Gleichstände sind zentral definiert. Testmatrix vor weiterer Aufteilung erhalten. |
| offline.js:133:2 | run | 18 | Der Offline-Aktualisierungsvorgang prüft Version, Vollständigkeit und Rückfall auf bisherigen Cache. Separater Updateumfang. |
| offline.js:218:24 | callback | 22 | Löschen von Offline-Daten prüft Geltungsbereich und geteilte Speicherung. Keine Lockerung der Löschgrenzen. |
| reel-player.js:88:2 | checkpoint | 12 | Positionssicherung unterscheidet Ende, Abbruch und ungültige Zeiten. Playerlogik bleibt separat. |
| reel-player.js:287:36 | callback | 18 | Tastaturbefehle müssen native Bedienung und Eingabefelder ausnehmen. Erst mit Gerätetests vereinfachen. |
| reel-player.js:317:42 | callback | 14 | Metadaten kommen asynchron. Offene Position und Dauer dürfen nur für das aktuelle Video übernommen werden. |
| reel-player.js:431:2 | enterPip | 26 | Bild-in-Bild hat mehrere Browserpfade. Der bestehende Fallback benötigt reale Safari- und Gerätetests. |
