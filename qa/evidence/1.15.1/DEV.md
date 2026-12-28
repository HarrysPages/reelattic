# ReelAttic 1.15.1 · RA-024 · Geräteprüfung

29. Dezember 2026 · Nacharbeit auf Basis von 1.15.0 (99ada54) · Bestehende WebApp und lokale HTML

## Ergebnis

Die frühere Version ließ während der Speicherung von B die Auswahl von C zu. Nach einem Neustart fehlte C ohne Hinweis. In beiden Ausgaben wurde dieser Fall vor der Änderung mit einer separaten offenen IndexedDB-Transaktion reproduziert. Erwartet wurde eine sichtbare Sperre vor der nächsten Auswahl, danach ein erfolgreicher erneuter Versuch mit genau einem Eintrag pro Film.

Während einer laufenden Speicherung öffnet die Schaltfläche keinen zweiten Auswahldialog. Stattdessen erscheint „Import läuft. Bitte warte, bis er abgeschlossen ist.“ Nach Abschluss lässt sich der nächste Film auswählen. Dieselbe Regel gilt beim Einlesen eines Ordners über den Browser-Ordnerdialog. Die Meldung ist in allen fünf App-Sprachen hinterlegt. Es gibt keine automatische Warteschlange.

## Durchgeführte Entwicklungstests

- Chromium 158 auf Linux, WebApp und Einzeldatei. B015 und B016 auf 1.15.0 FAIL mit nur A und B nach dem Neustart. Auf 1.15.1 PASS für Wartehinweis, Freigabe nach Speicherung, Dialogabbruch, erzwungenen Abbruch beim Speichern von C, sichtbare Fehlermeldung, erneuten Versuch und Neustart mit A, B und C. Keine Testbrücke im ausgeführten App-Code für diese beiden Fälle. Die Prüfung steuert den Browser und den getrennten Testdatenspeicher.
- WebKitGTK 2.54.3 auf Linux mit virtuellem Bildschirm. In beiden Ausgaben wurde die Datenbank mit einer zweiten Transaktion belegt. A und C wurden als synthetische Ordnereinträge, B als Einzeldatei übergeben. Erneutes Hinzufügen war während der Speicherung gesperrt. Abbruch und Wiederholung funktionierten. Nach dem Neuladen waren A, B und C je einmal vorhanden.
- Chromium-Upgrade von 1.14.1 auf 1.15.1 am selben Ursprung bzw. am selben lokalen Dateipfad. Zwei Quellen, Favorit, Wiedergabepositionen und Sortierung blieben beim Offline-Neustart erhalten. Zusätzliche Entwicklungstests für Favoriten, Sortierung, Player, Offline-Start, Zurücksetzen, PIN und simulierte Geräteanmeldung bestanden.
- Demomodus in den gelieferten Dateien aus. Die neun Mediendateien wurden nicht bearbeitet. Für Tests wurden isolierte Profile und Testmedien verwendet.

## Qualitätsziele

| Ziel | Bewertung im Entwicklungsstand |
|---|---|
| Q01 · 0 P0 | PASS im geprüften Umfang. Kein offener P0 im Backlog festgestellt. |
| Q02 · 0 P1 | FAIL. RA-008 bleibt offen. Der Auftrag für die Geräteprüfung ist keine abschließende Produktabnahme. |
| Q03 · 100 % Pflichtfälle | PASS. 259 von 259, keine fehlenden, blockierten oder übersprungenen Fälle. Ergebnisse in results.json, Sperrproben in controls.json. |
| Q04 · mindestens 80 % | PASS. 258 von 286 Kernfunktionen erreicht, 90,2 %. Auswertung in current.json. Kein Nachweis der Zweigabdeckung. |
| Q05 · unter 5 % | PASS statisch. 11 von 5.860 tokenhaltigen JS-Zeilen, 0,19 %. |
| Q06 · möglichst höchstens 10 | 38 von 693 Funktionen über dem Richtwert. Einzelbewertungen im Anhang. Die Auswahlprüfung erreicht 6, addFiles 9, planImport und commitImport je 10. |
| Q07 · 0 unbehandelte JS-Fehler | PASS in den überwachten Chromium-Läufen. |
| Q08 · 0 Importzyklen | PASS statisch. Zwei Modulimporte, kein Zyklus. |
| Q09 · 0 bestätigte Lecks | PASS in der Stichprobe mit je 20 Medienzyklen. Keine aktive Blob-URL am Ende. Kein vollständiger Heapnachweis. |
| Q10 · 0 unnötige externe Abhängigkeiten | PASS im geprüften Umfang. Kein neuer externer Dienst oder Laufzeitbaustein. Datenschutzprüfungen in beiden Demokonfigurationen bestanden. |

Die Methoden und zehn Kernbereiche entsprechen dem Entwicklungsbericht 1.15.0. Die neue Funktion selectionBusy wird dem Import zugerechnet. Umgebung mit Node 24.24.0, Python 3.12.16, FFmpeg 7.1.6 und Playwright 1.62.1. Die Tests ersetzen keinen separaten unabhängigen QA-Nachtest für RA-024.

## Auf dem iPad noch offen

1. Im bisherigen Browser oder über das bestehende Homescreen-Symbol öffnen. Unter Einstellungen „Auf Updates prüfen“ und „Jetzt aktualisieren“ wählen. Danach die Versionsnummer 1.15.1 kontrollieren.
2. In einem Testordner zuerst A hinzufügen. Danach B oder einen größeren Testordner wählen und sofort erneut auf Hinzufügen tippen. Solange gespeichert wird, muss der Wartehinweis erscheinen. Bei sehr schnellem Abschluss darf die Auswahl direkt wieder öffnen.
3. Die nächste Auswahl einmal abbrechen. Danach C hinzufügen und die App vollständig schließen und wieder öffnen. Alle drei Einträge müssen genau einmal vorhanden sein. Bereits gespeicherte Favoriten und Zeitpositionen kontrollieren.
4. Safari, Homescreen und lokale HTML in Dropbox getrennt prüfen. Ein anderer Dateipfad oder eine andere App kann einen eigenen Speicherbereich verwenden. Die bisherige HTML bis zum erfolgreichen Test aufbewahren.
5. Zusätzlich RA-025 bis RA-027 mit erneutem Verbinden, Wischgesten, Suche, Rotation, VoiceOver und raschen Favoritenänderungen prüfen. Der automatische Zugriff auf Originaldateien nach einem Neustart ist eine separate Frage unter RA-008. Keine App-Daten für den Test löschen.

# Q06 · Einzelprüfung 1.15.1

Statische Betrachtung. Die letzte Spalte beschreibt die Entscheidung, die verbleibende Komplexität im aktuellen Umfang beizubehalten, und mögliche nächste Schritte.

| Datei, Zeile, Spalte | Funktion | Wert | Entscheidung |
|---|---|---:|---|
| app.js:706:0 | fitPinViewport | 12 | Die Kombination von Tastatur, sichtbarer Fläche und Safe Area muss auch in kleinen Fenstern dieselbe Position ergeben. Geometrie separat prüfen. |
| app.js:805:0 | showConnection | 22 | Die vorhandenen Hinweise kombinieren Teilzugriff, Quelle, Suche und Wiederanmeldung. Textauswahl künftig tabellarisch testen. |
| app.js:1107:0 | showSources | 15 | Offene und ausgeschlossene Quellen haben unterschiedliche Bedienelemente. Zeilenaufbau später extrahieren. |
| app.js:1158:0 | removeAssignment | 29 | Löschgrenzen, Markierungen und Verlauf sind gekoppelt. Eine eigene atomare Entfernungsplanung braucht separate Abnahme. |
| app.js:1325:0 | syncFavoriteCard | 16 | Binäre Einfügeposition, Fokus und Entfernen der letzten Karte sind zeitkritisch. Vor weiterer Teilung Fokus auf dem Gerät nachtesten. |
| app.js:1503:23 | callback | 11 | Die verzögerte Laufzeitsortierung muss Player, Menüs und Vorschau respektieren. Sperrbedingungen gemeinsam testen. |
| app.js:1575:0 | runPosterQueue | 13 | Die Warteschlange priorisiert sichtbare Karten, begrenzt Decoder und steuert Wiederholungen. Scheduler separat profilieren. |
| app.js:2044:0 | showMovieInfo | 16 | Medieninformationen verwenden unterschiedliche verfügbare Metadaten. Fallbacks als eigene Darstellung auslagern. |
| app.js:2100:14 | apply | 12 | Die Rückkehrposition wird je nach Zeile, Ziel und Scrollzustand ermittelt. Erst nach Rotationstests trennen. |
| app.js:2114:0 | openPlayer | 12 | Der Einstieg unterscheidet Demo, Sperre, Originalzugriff und Player. Die Importprüfung verhindert einen Start während des Commit. |
| app.js:2238:0 | clearConfirmed | 11 | Die Bestätigung zum Leeren schützt vor paralleler Auswahl. Wächter künftig mit dem Entfernen abgleichen. |
| app.js:2274:2 | supported | 12 | Die Geräteprüfung unterscheidet sichere Kontexte und verfügbare WebAuthn-Funktionen. Browsermatrix vor Vereinfachung erweitern. |
| app.js:2291:4 | next | 14 | Der vorhandene Decoder prüft unterschiedliche Datentypen und Längen. Sicherheitsrelevante Grenzprüfungen beibehalten. |
| app.js:2334:2 | validate | 16 | Antwortprüfung des Geräts mit mehreren unabhängigen Abbruchbedingungen. Sicherheitsprüfung separat behandeln. |
| app.js:2412:0 | probeDevice | 11 | Geräteerkennung kann während Sperre oder Wechsel enden. Abbruchpfade mit realer Biometrie prüfen. |
| app.js:2463:42 | callback | 16 | Geräteregistrierung erfordert aktuelle Sitzung, gültige PIN und Fehleranzeige. Separater Authentifizierungsumbau erforderlich. |
| app.js:2505:0 | verifyDevice | 14 | Die Anmeldung muss verspätete Ergebnisse und Abbrüche verwerfen. Vor einer Trennung reale Geräte testen. |
| app.js:2558:33 | callback | 21 | PIN-Einrichtung bündelt Bestätigung, Sperrfrist und bisherigen Code. Sicherheitsablauf nicht im Rahmen der Katalogänderung umstellen. |
| app.js:2602:42 | callback | 12 | Die Entsperrung prüft parallele Anfragen und Sitzungswechsel. Separaten PIN-Testplan vorsehen. |
| app.js:2626:0 | restoreCatalog | 15 | Wiederherstellung liest mehrere Datensatzarten, verhindert Doppelungen und beachtet Ausschlüsse. Typen künftig einzeln einlesen. |
| app.js:2671:0 | canSwipe | 15 | Die Randgeste ist bei mehreren aktiven Bedienelementen gesperrt. Ausschlüsse erst nach Touch-Nachtest zusammenfassen. |
| app.js:2671:0 | canPull | 12 | Pull-to-Refresh muss Scrolling, Menüs, Sperre und Dialoge ausschließen. Gestenfreigabe separat testen. |
| app.js:2680:0 | movePull | 12 | Richtungswechsel und diagonale Bewegungen dürfen keine Aktualisierung auslösen. Schwellenwerte zusammenhalten. |
| app.js:2707:38 | callback | 11 | Touchmove unterscheidet Zurück und Herunterziehen. Gemeinsame Gestenerkennung erst auf dem iPad prüfen. |
| app.js:2717:37 | callback | 15 | Touchende trennt gültige, abgebrochene und mehrdeutige Gesten. Touch-IDs und Schwellenwerte gemeinsam erhalten. |
| app.js:2766:0 | paintCoach | 22 | Die Demo-Anleitung variiert pro Schritt. Datengetriebene Darstellung später prüfen. |
| app.js:2814:0 | beginDemo | 12 | Demostart benötigt isolierten Zustand, Offline-Prüfung und Abbruch. Private und synthetische Quellen getrennt halten. |
| app.js:2845:0 | changeLesson | 15 | Lektionswechsel lässt nur bestimmte Aktionen zu. Übergänge künftig als Tabelle modellieren. |
| app.js:2902:0 | retireSession | 11 | Bei Sitzungsende müssen Medien, Verweise und Dialoge zuverlässig freigegeben werden. Reihenfolge beibehalten. |
| app.js:2950:0 | wipeData | 17 | Datenlöschung unterscheidet Teilerfolg und vollständiges Löschen. Keine Zusammenlegung von Fehlerpfaden. |
| catalog-model.js:69:7 | restoreRecord | 16 | Alte und neue Datensätze mit optionalen Feldern werden normalisiert. Kompatibilitätsregeln separat pflegen. |
| catalog-model.js:84:7 | compareCatalogVideos | 14 | Acht Sortierarten, fehlende Werte und Gleichstände sind zentral definiert. Testmatrix vor weiterer Aufteilung erhalten. |
| offline.js:112:2 | run | 18 | Der Offline-Aktualisierungsvorgang prüft Version, Vollständigkeit und Rückfall auf bisherigen Cache. Separater Updateumfang. |
| offline.js:197:24 | callback | 22 | Löschen von Offline-Daten prüft Geltungsbereich und geteilte Speicherung. Keine Lockerung der Löschgrenzen. |
| reel-player.js:88:2 | checkpoint | 12 | Positionssicherung unterscheidet Ende, Abbruch und ungültige Zeiten. Playerlogik bleibt separat. |
| reel-player.js:287:36 | callback | 18 | Tastaturbefehle müssen native Bedienung und Eingabefelder ausnehmen. Erst mit Gerätetests vereinfachen. |
| reel-player.js:317:42 | callback | 14 | Metadaten kommen asynchron. Offene Position und Dauer dürfen nur für das aktuelle Video übernommen werden. |
| reel-player.js:431:2 | enterPip | 26 | Bild-in-Bild hat mehrere Browserpfade. Der bestehende Fallback benötigt reale Safari- und Gerätetests. |
