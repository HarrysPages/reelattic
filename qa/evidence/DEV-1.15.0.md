# ReelAttic 1.15.0 · Entwicklungsprüfung

29. Dezember 2026 · Für unabhängige QA · Keine Releasefreigabe

### Entscheidung

Die technische Umsetzung von RA-024 bis RA-029 ist für die unabhängige QA bereit. Der aktuelle Entwicklungsstand besteht 257 von 257 Pflichtfällen. Die Geräteabnahme fehlt. RA-008 bleibt als offener P1-Befund für Q02 relevant. Keine positive Releaseempfehlung. GitHub Pages bleibt bei 1.14.1.

## Auftrag und Prüfumfang

Grundlage sind der freigegebene Product Context 1.0, die geltenden QA- und Designvorgaben sowie die sechs freigegebenen Tickets. Basis ist 1.14.1, Commit `7f136b0779ea82e85d5f24e29d6a41078d1f8f01`. Vor dem Umbau wurden Zielzustände, Reihenfolge und Testfälle festgehalten. Für Import und Refresh müssen Pfade, Quellenidentität und Nutzerdaten konsistent bleiben. Für die Übersicht zählen stabile Reihenfolge und bedienbare Rückkehr. Bei Favoriten zählt der letzte erfolgreich gespeicherte Sollzustand. Die Messung muss auch neue Funktionen einschließen und der Freigabecheck muss bei unvollständigen Ergebnissen sperren.

Der vorliegende Bericht dokumentiert eigene Entwicklungstests. Unabhängige QA und Tests mit echten iPad-Dateianbietern haben noch nicht stattgefunden.

## Umsetzung und Entwicklungstests in Bearbeitungsreihenfolge

| Ticket | Ergebnis und Nachweis |
|---|---|
| RA-028 | Die 218 Testtitel und ihre Reihenfolge wurden mit dem früheren Lauf abgeglichen. Die drei Pfadtests sind Varianten der Offline-Prüfungen. Hinzu kommen 10 Modell-, 2 Icon-, 10 Datenschutz- und 14 Chromium-Fälle. Insgesamt 257 Pflichtfälle, 0 FAIL, 0 BLOCKED, 0 NOT RUN. Der Lauf aus einem frischen Git-Archiv erzeugte die geprüften Web- und HTML-Dateien. Die vier negativen Kontrollen blockierten die Paketbildung, die positive Kontrolle bestand. |
| RA-029 | 254 von 285 Kernfunktionen erreicht. Die Tests erzwingen unter anderem blockiertes Öffnen, Leseabbruch nach getAll, Schreibfehler, Neustart, verspätete Ordnerantworten und Fehler bei Favoriten. Die Abdeckung sagt nichts über alle möglichen Zweige aus. |
| RA-024 | Planung liefert Vorschläge und Rückfragen. Änderungen bleiben bis zum Abschluss der IndexedDB-Transaktion in einem Entwurf. Auf beiden Ausgaben je acht Fehlerkombinationen aus Neuanlage oder Austausch, erstem oder zweitem put und Ausnahme oder Transaktionsabbruch geprüft. Der Katalog blieb nach Fehler und Reload konsistent. Die Wiederholung erzeugte keine zusätzlichen Duplikate. Weitere Modelltests prüfen gleiche Namen und Pfade, Unterordner, Austausch und Abbruch. |
| RA-025 | Manuelles Lesen und automatisches Verbinden sind getrennt. Bei zwei Quellen lief die Folge A, B per Taste und A, B per Ziehen. Bei Überlappung liefen je ein Scan vor Quellenwechsel und vor Sperre, ein fehlerhafter Scan, ein abgebrochener Picker und ein erfolgreicher Folgescan. Drei automatische Berechtigungsprüfungen führten zu einem passenden Dateizugriff und keinem automatischen Berechtigungsdialog. Der Wiederholungstest für beide Ausgaben bestand 16-mal pro Ausgabe. |
| RA-026 | Auswahl und Darstellung sind getrennt. Alle acht Sortierarten, Unterordner, Nulltreffer, Liste, Galerie, Originalreihenfolge und Rückkehr wurden geprüft. WebKitGTK prüfte pro Ausgabe 13 Fenstergrößen in drei Erscheinungsbildern einschließlich 375, 402, 600, 601 und 1024 CSS-Pixeln. Alle 78 Kombinationen bestanden die Geometrie-, Such- und Trefferprüfungen. Keine Aussage zu VoiceOver oder realer Tastatur. |
| RA-027 | Pro Film werden Schreibaufträge geordnet. Das verhindert beim selben Film gegenläufige Speicherabschlüsse. In Chromium wurde der dritte von fünf verzögerten Aufträgen gezielt abgewiesen. Fehlermeldung, erneuter Versuch, gleichnamiger Film in einer anderen Quelle, Liste, Menü, Player und Entfernen der letzten Reihe wurden geprüft. WebKitGTK prüfte 2, 4, 8 und 12 direkt aufeinanderfolgende Markierungen sowie 12 mit 50 und 220 ms Abstand, Wiedergabe, Neustart, Entfernen und erneuten Neustart. Alle zwölf Läufe bestanden ohne beobachteten Neuaufbau der Originalreihen. Beim Entfernen wurde jeweils unmittelbar geklickt. |

## Prüfumgebungen und Upgrade

Linux x86_64, Python 3.12.16, Node 24.24.0, Acorn 8.19.0, FFmpeg 7.1.6, Playwright 1.62.1, Headless Chromium 158.0.8127.0 und WebKitGTK 2.54.3 unter Xvfb. Ausschließlich synthetische Dateien und isolierte Browserprofile. HTTP über Loopback und lokale Datei über file. Die Referenz-HTML aus dem Build war bytegleich mit der vorhandenen Einzeldatei.

**Upgrade in Chromium bestanden.** Die WebApp wechselte am selben Ursprung unter /reelattic/ per Updatefunktion auf 1.15.0. Die HTML-Datei wurde am selben Pfad ersetzt. Getrennte Quellen mit gleichnamigen Filmen, Schlüssel, Zuordnungen, ein Favorit, zwei gesetzte Positionen und die Sortiereinstellung blieben auch beim erneuten Offline-Start erhalten. Die Positionen wurden als Testdaten in IndexedDB gesetzt. Eine neue Datei in Dropbox kann in einem anderen Speicherbereich starten.

### Geräteabdeckung

Safari auf iPadOS, installierte Homescreen-WebApp und Dropbox-Vorschau jeweils NOT RUN. WebKitGTK ist ein anderer Browserkontext. Die simulierten Geräte- und Freigabe-APIs bestätigen keine echte Face ID, keine Systemfreigabe, keine dauerhaften Berechtigungen und kein reales Bild-in-Bild.

## Q01 bis Q10

| Ziel | Bewertung im Entwicklungsstand | Nachweis, Auswirkung und nächster Schritt |
|---|---|---|
| Q01 · 0 P0 | PASS im geprüften Stand | Im Backlog und im abschließenden Testlauf kein bekannter P0. Vor Freigabe erneut abgleichen. |
| Q02 · 0 offene P1-Fehler | FAIL | RA-008 bleibt für die Geräteabnahme offen. Das automatische Wiederverbinden ist auf dem iPad nicht bestätigt. RA-028 und RA-029 sind P1-Qualitätstickets in der QA. |
| Q03 · 100 % Pflichtfälle | PASS DEV | 257/257. Einzelstatus in qa/evidence/results.json, Sperrproben in controls.json. Keine automatische Veröffentlichung. Der lokale Pre-Push-Hook muss im jeweiligen Clone aktiviert werden. Direkte API-Änderungen unterliegen keiner serverseitig eingerichteten Sperre. |
| Q04 · mindestens 80 % | PASS DEV | 254/285 = 89,1 %. 31 Funktionen noch ohne Treffer. Unabhängige Reproduktion steht aus. |
| Q05 · unter 5 % Duplikate | PASS statisch | 11 von 5.830 tokenhaltigen JS-Zeilen, 0,19 %. Mindestens 50 identische Token in getrennten Vorkommen. Generierte Einzeldatei nicht doppelt gezählt. |
| Q06 · möglichst höchstens 10 | Teilweise erreicht | Alle sechs Zielfunktionen und neu extrahierten Teilfunktionen liegen im Richtwert. 38 von 692 Funktionen liegen darüber, zuvor 45 von 624. Einzelfälle im Anhang. |
| Q07 · 0 unbehandelte JS-Fehler | PASS in den überwachten Endläufen | Kein unbehandelter JS-Fehler im überwachten Chromium-Lauf. Der vorherige Tab-Absturz ist unten dokumentiert. Weitere Langzeittests auf dem Gerät erforderlich. |
| Q08 · 0 zyklische Modulimporte | PASS statisch | Zwei statische Importe in sechs ausgelieferten Skripten, kein Zyklus. |
| Q09 · 0 bestätigte Lecks | PASS in der Stichprobe | Je Ausgabe 20 Vorschau-, Player- und Quellenwechsel. Am Ende keine aktive Blob-URL und kein verbleibendes Vorschauvideo. Kein vollständiger Heapnachweis. |
| Q10 · 0 unnötige externe Abhängigkeiten | PASS im Lieferumfang | Keine neue Laufzeitbibliothek, kein Tracking oder Werbedienst. Statische Datenschutzprüfungen und überwachte synthetische Browserläufe ohne fremden Empfänger. Tests separat vom Lieferumfang. Alle neun Demovideos unverändert. Demo in der Auslieferung aus, in getrennten Testkopien auch eingeschaltet geprüft. |

## Messbasis und Änderungen

Die zehn Bereiche wurden vor der Änderung mit genau 219 Funktionen rekonstruiert. Die früheren 149 Treffer sind ein veröffentlichter Auditwert. Die Rohdaten der damaligen Treffer standen nicht zur Verfügung. Mit den wiedergefundenen Solltests wurden in zwei Läufen reproduzierbar 185 Funktionen erreicht. Die zusätzliche Testsammlung und ein anderer Browsermix erklären, warum die Trefferzahlen nicht direkt vergleichbar sind. Für 1.15.0 kamen die Chromium-Sollprüfungen hinzu.

Pro Datei, Startzeile und Spalte genau eine ID je Funktion, Pfeilfunktion und Rückruf. Ein Treffer wird erst beim Eintritt in den Körper gewertet. Wiederholungen und mehrere Ausgaben werden vereinigt. Der methodische Kernumfang bleibt gleich. Player, übrige Oberfläche, Sprachtexte, Sperre und Offline-Installation zählen nicht zum Kern. Vollinventare einschließlich aller fehlenden Treffer und Quellorte stehen in qa/evidence/base.json und current.json.

| Bereich | Audit | 1.14.1 nachgemessen | 1.15.0 | Grund der Änderung |
|---|---:|---:|---:|---|
| Modell | 16/16 | 16/16 | 16/16 | unverändert |
| Speicherung | 18/42 | 31/42 | 37/46 | Transaktionsabschluss, Abbruch, Fehlerzustand und Schreibauftrag |
| Import | 41/47 | 45/47 | 71/73 | Auswahl, Konflikte, Entwurf, Archivierung, Veröffentlichung und Rückmeldung getrennt |
| Sortierung | 11/13 | 9/13 | 11/13 | unveränderter Umfang |
| Index und Verbindung | 25/39 | 38/39 | 53/55 | Gültigkeitsprüfung, Zugriffsprüfung, Leseaufträge, Warteschlange und Picker getrennt |
| Navigation und Quellen | 23/38 | 35/38 | 33/38 | Wechsel entwertet alte Aufträge innerhalb bestehender Funktionen |
| Übersicht | 5/7 | 5/7 | 16/18 | Projektion, Filter, Meldungen, Gruppen und Kartenaufbau getrennt |
| Favoriten | 3/7 | 2/7 | 11/16 | Warteschlange, Persistenz, Fehler, Herz- und Ansichtsaktualisierung getrennt |
| Suche | 6/7 | 2/7 | 4/7 | unverändert |
| Wiederherstellung | 1/3 | 2/3 | 2/3 | unveränderter Umfang |

Komplexität nach Auditverfahren. Startwert 1 je Funktion, dazu Verzweigungen, Schleifen, catch, ternäre Ausdrücke, nicht standardmäßige switch-Fälle und logische Operatoren. Innere Funktionen werden separat gewertet.

| Funktion | 1.14.1 | 1.15.0 |
|---|---:|---:|
| planImport | 94 | 10 |
| commitImport | 65 | 10 |
| autoConnect | 24 | 5 |
| requestRefresh | 52 | 6 |
| render | 45 | 6 |
| toggleFavorite | 44 | 8 |

## Reaktionszeiten

Chromium mit 1.024 × 768 CSS-Pixeln, getrennte Profile, zwei Quellen mit je 61 Filmen im großen Ordner und einem weiteren im Unterordner. Die Messung endet nach zwei Animationsframes. Sie nähert die Bedienbarkeit an, ohne die gesamte Ladezeit aller Bilder oder einen realen Fingertipp zu messen. Die Übersicht verwendet im Test vorbereitete Platzhalterbilder. Separate Medientests prüfen echte Dekodierung. Gemessen wurde ab dem ersten Import im neuen Profil beziehungsweise ab dem Aufruf der jeweiligen Bedienaktion. Die Browserstartzeit gehört nicht dazu.

Zwei Durchläufe in umgekehrter Versionsreihenfolge mit je zwei frischen Profilen pro Ausgabe und Version ergeben vier Erstimporte und 44 Messungen je Folgeaktion. Median und 95. Perzentil in Millisekunden. Bei den vier Erstimporten ist das 95. Perzentil der höchste Messwert. Differenzen basieren auf den ungerundeten Medianen.

| Ausgabe | Aktion | 1.14.1 Median / P95 | 1.15.0 Median / P95 | Δ Median |
|---|---|---:|---:|---:|
| web | Erstimport | 53.6 / 65.3 | 59.8 / 74.1 | +6.1 |
| web | Übersicht | 25.6 / 35.2 | 25.6 / 27.4 | +0.0 |
| web | Suche | 33.3 / 36.2 | 33.3 / 33.6 | +0.0 |
| web | Filter | 31.3 / 44.8 | 31.3 / 51.9 | +0.0 |
| web | Sortierung | 33.4 / 34.5 | 33.4 / 34.1 | +0.0 |
| web | Quelle | 25.0 / 34.3 | 25.6 / 28.3 | +0.6 |
| web | Rückkehr | 33.3 / 33.7 | 33.4 / 34.5 | +0.1 |
| html | Erstimport | 46.3 / 234.7 | 56.8 / 59.6 | +10.5 |
| html | Übersicht | 25.7 / 47.5 | 25.5 / 34.9 | -0.2 |
| html | Suche | 33.2 / 33.5 | 33.2 / 33.9 | +0.0 |
| html | Filter | 31.4 / 38.8 | 31.4 / 42.6 | +0.1 |
| html | Sortierung | 33.3 / 33.7 | 33.3 / 61.5 | +0.0 |
| html | Quelle | 26.4 / 28.1 | 26.4 / 35.5 | +0.0 |
| html | Rückkehr | 33.4 / 36.3 | 33.4 / 38.7 | +0.0 |

Im Wiederholungslauf blieben die Bedienmediane innerhalb einer Millisekunde. Die Anzeige nach Erstimport wartet jetzt auf den Speichervorgang. Die etwas höhere Zeit ist mit dieser Änderung vereinbar. Die HTML-Sortierung hatte einzelne Ausreißer. Im ersten Durchlauf war deren P95 noch 38,5 statt 36,2 ms. Für eine belastbare Bewertung sind weitere Läufe auf dem Zielgerät nötig. Keine Anhebung oder Einführung von Mengenlimits festgestellt. Die vollständige visuelle Kontrolle sämtlicher Vorschaubilder und möglicher Layoutsprünge bleibt offen.

### Erste Messreihe unter wechselnder Systemlast

Sechs Erstimporte und je 66 Folgeaktionen, teilweise parallel mit anderen Entwicklungstests. Diese Werte zeigen die Streuung. Die zweite Reihe oben wurde ohne gleichzeitigen Pflichtlauf wiederholt. Beide Rohdatensätze liegen unter qa/evidence, die zweite Reihe im Unterordner quiet.

| Ausgabe | Aktion | 1.14.1 Median / P95 | 1.15.0 Median / P95 | Δ Median |
|---|---|---:|---:|---:|
| web | Erstimport | 49.8 / 66.0 | 60.2 / 87.9 | +10.4 |
| web | Übersicht | 25.9 / 36.0 | 26.0 / 43.8 | +0.1 |
| web | Suche | 33.2 / 38.9 | 33.2 / 44.1 | +0.0 |
| web | Filter | 31.3 / 42.7 | 32.0 / 56.1 | +0.7 |
| web | Sortierung | 33.3 / 34.1 | 33.3 / 50.2 | +0.0 |
| web | Quelle | 25.9 / 28.7 | 26.2 / 50.1 | +0.4 |
| web | Rückkehr | 33.4 / 34.9 | 33.4 / 38.6 | +0.0 |
| html | Erstimport | 41.3 / 54.0 | 63.5 / 83.8 | +22.2 |
| html | Übersicht | 25.4 / 37.8 | 27.2 / 80.1 | +1.9 |
| html | Suche | 33.2 / 33.7 | 33.0 / 50.4 | -0.2 |
| html | Filter | 31.1 / 35.7 | 33.4 / 86.9 | +2.2 |
| html | Sortierung | 33.4 / 36.2 | 32.9 / 38.5 | -0.5 |
| html | Quelle | 25.4 / 35.1 | 26.8 / 57.1 | +1.4 |
| html | Rückkehr | 33.4 / 38.5 | 33.3 / 54.0 | -0.1 |

## Fehlversuche, Grenzen und Nachtests

- In ersten Durchläufen waren alte Dateipfade, feste Referenzgrößen, ein zu früher Transaktionsabschluss im Testmodell und eine kopierte temporäre HTML-Datei im Testordner Fehlerquellen. Ein Test erwartete außerdem ein nur in der WebApp vorhandenes Versionselement. Die Testumgebung wurde korrigiert und neu aufgebaut. Der Pflichtlauf sperrte unter anderem einen Zwischenstand mit 249/257.
- Beim sehr schnellen Quellenwechsel stürzte in mehreren früheren Läufen der lokale Chromium-Tab ab. Das Beibehalten passender Dekodieraufträge allein reichte nicht aus. Auch die Zusammenfassung über nur einen Animationsframe ließ einen Fehler in 16 Läufen übrig. Jetzt wartet die lokale HTML beim Start neuer, durch die Sichtbarkeit ausgelöster Vorschaubildaufträge 60 ms und verwirft veraltete Anfragen. Sperre, Löschung und Wechsel in den Player beenden weiter die Arbeit. Im abschließenden unmittelbaren Wechseltest traten in 16 Wiederholungen je Ausgabe keine Abstürze auf. Die interne Absturzursache des Browsers ist nicht geklärt.
- Die Schreibtests verwenden synthetische Dateien, echte Chromium-IndexedDB und gezielte Fehler. Datei-Berechtigungen und langsame Anbieter werden simuliert. Ein optionaler Ordnerverweis wird aus Kompatibilitätsgründen separat gespeichert. Kann der Browser ihn nicht speichern, kann erneut eine manuelle Auswahl nötig sein. Kein geänderter Berechtigungsweg für RA-008.
- Die Geräteprüfung muss bei Sperre, Wechsel und Update verifizieren, dass nur passende Originale erscheinen. Die im Browser simulierten Vorgänge sind kein Nachweis für Zugriff auf echte iPad-Ordner.

### Offener Abnahmeplan

1. In Safari, als Homescreen-WebApp und in der lokalen Dropbox-HTML jeweils mit isolierten Testdaten beginnen. Zwei gleichnamige Filme und Unterordner wählen. Abbrechen, erneut importieren, einen Film austauschen und neu starten. Quellen, Zeitposition, Herzen und Hinweise bei fehlendem Zugriff vergleichen.
2. Aktualisieren per Taste und Herunterziehen überlappen lassen. Dabei die Mediathek wechseln, die App sperren und den Zugriff entziehen. Danach manuell erneut versuchen.
3. Je 61 oder mehr Videos laden. Suche, Tastatur, Löschen der Eingabe mit vorhandenen Mitteln, Sortierung, Liste, Chips und Zurück nach Wiedergabe in beiden Ausrichtungen prüfen. VoiceOver, Hell, Dunkel und Systemeinstellung einbeziehen. Auf schwarze oder falsche Bilder, Layoutsprünge und Ausreißer achten.
4. Unterschiedliche und gleiche Herzen rasch wechseln. Den letzten Favoriten im Player entfernen. Vorschau, Wiedergabe, Bild-in-Bild, Sperre, biometrische Anmeldung und Teilen im System testen.
5. Update und Offline-Neustart je Speicherbereich prüfen. Datenschutz bei Sperre, Abbruch und bestätigte Löschung ausschließlich am isolierten Testbestand prüfen. Keine echten privaten Originale löschen.
6. Die unabhängige QA reproduziert die Pflichtfälle und Abdeckung aus dem Projektstand. Anschließend bewertet der Product Owner die offenen P1-Befunde und die Releasefreigabe.
