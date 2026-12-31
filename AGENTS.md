# ReelAttic · Freigabeprüfung

Vor jeder Änderung Verhalten und Prüfkriterien festhalten. Vor der Veröffentlichung folgende Prüfungen durchführen und die Ergebnisse einschließlich Fehlern, nicht ausgeführten Prüfungen und offenen iPad-Tests dokumentieren.

- Den aktuellen Stand mit dem letzten Release vergleichen. Speicherzugriffe, Schlüssel, Datenbanken, Caches, Netzabrufe, Empfänger und rechtliche Hinweise abgleichen. Nur nötige Daten verwenden. Kein Tracking, Werbung, Cookies im App-Code, fremde Skripte oder externe Bibliotheken. Die lokale HTML-Ausgabe arbeitet ohne Netzabrufe. Die WebApp darf nur definierte App-Dateien, Updateinformationen und die aktiv angeforderten Demo-Clips vom eigenen Pfad beziehen. Keine privaten Daten in URLs, Protokollen oder Uploads.
- Vor der Freigabe den Test unter qa/privacy.mjs mit Node.js ausführen. Netz und Speicher zusätzlich mit synthetischen Daten zur Laufzeit prüfen. Aktualisierung, Offline-Neustart, manuelles Teilen, App-Sperre, Rechtstexte, Datenlöschung und Abbruch in beiden Ausgaben prüfen. Bei unvollständiger Löschung keinen Erfolg melden. Originale und fremde Speichereinträge erhalten.
- Vorgaben in DEMO_LICENSE.md beachten. Herkunft, Rechte und Prüfsummen jeder Änderung an Medien vor Freigabe belegen. Keine zusätzlichen Lizenzen ohne ausdrückliche Zustimmung. Private Belege im Projekt aufbewahren.
- Git für dieses Repository mit der GitHub-Noreply-Adresse des verwendeten Kontos konfigurieren. Vor jedem Push Autor und Committer aller neuen Commits prüfen. Beide müssen die GitHub-Noreply-Adresse verwenden. Keine frühere Historie ohne Auftrag ändern.
- Ergebnisse nach Umgebung trennen. Codeprüfung, simulierte Tests, Browser und reales iPad gesondert ausweisen. Keine erfolgreiche Prüfung aus einer bloßen Codekontrolle ableiten.

## Demomodus ab 1.12.0

- Auslieferungsstandard ist AUS. Nur auf ausdrückliche Anweisung des Eigentümers im Projektchat umschalten. Maßgeblich ist die einzelne Konstante DEMO_ENABLED in app.js. Keine URL-Parameter, benutzerseitigen Schalter, Chat-Schnittstellen oder Fernsteuerung einbauen.
- Für „ReelAttic-Demo einschalten“ den Wert auf true setzen, für „ReelAttic-Demo ausschalten“ auf false. Aktuellen Stand zuvor lesen. Bei geändertem Wert die Version im Dokument erhöhen, beide Ausgaben neu bauen, testen und die aktualisierte WebApp auf GitHub Pages veröffentlichen. Die HTML-Datei separat bereitstellen. Wirksamen Wert, Version und erforderliches Update im Chat bestätigen. Ein früherer Download und alte Offline-Installationen ändern sich erst durch Austausch bzw. Update.
- Im Repository mit Python 3.9 oder neuer `python3 tools/build.py` ausführen. Das Skript berechnet version.json und erstellt die HTML-Datei außerhalb des Repositorys. Beide Schalterstellungen in getrennten Testkopien prüfen. Die neun MP4-Dateien im Repository unverändert lassen. Nur bei EIN werden sie in die HTML-Ausgabe eingebettet und in der WebApp auf ausdrücklichen Demostart geladen. Die Abschaltung ist kein Zugriffsschutz.

## Verbindlicher Test vor Auslieferung ab 1.15.0

- Aus einem frischen Stand nach qa/README.md prüfen. Der technische Release-Einstieg ist `python3 tools/release.py <neuer Ausgabeordner>`. Der Einzeldatei-Generator tools/build.py ist ein Zwischenschritt ohne Freigabewirkung. Im lokalen Clone `git config core.hooksPath .githooks` aktivieren.
- Jeder fehlende, übersprungene, blockierte oder fehlgeschlagene Pflichtfall sperrt die Veröffentlichung. Das gilt auch für Veröffentlichungen über Schnittstellen ohne Git-Hook. Nur dieselben geprüften Bytes weitergeben. Den Geltungsbereich der Tests, die übrigen Qualitätsziele, unabhängige QA, Gerätetests und die persönliche Releasefreigabe getrennt belegen.

## DEC-014 · Veröffentlichung zur Geräteprüfung

Für reguläre Pages-Releases gilt seit 31.12.2026 die dauerhafte Freigabe des Product Owners nach dokumentierter unabhängiger QA und vollständiger Prüfung des Pakets im aktiven Auftrag. Diese Regel ersetzt die persönliche Einzelfreigabe ausschließlich bei aktivierter Routineumgebung. Alle enthaltenen Tickets müssen im iPad-Test sein. Keine Veröffentlichung für rein lokale Tests. Die Geräteabnahme bleibt Voraussetzung für Done.

Sicherheit, Rechte, Hosting, Sichtbarkeit, wesentliche Architektur, Migration oder Datenverlustrisiko und Zusatzkosten erfordern für das gesamte Paket die persönliche GitHub-Freigabe. Zusätzliche Ausgaben bleiben ohne Budgetfreigabe gesperrt. Keine Freigabe im Namen des Product Owners. Bei fehlenden Nachweisen, offenen P0/P1, geändertem Stand oder unklarer Reservierung stoppen. Keine privaten Ticketdaten oder Berichte in GitHub schreiben.
