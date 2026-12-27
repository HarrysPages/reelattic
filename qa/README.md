# Datenschutzprüfung vor jedem Release

Im Repository mit Node.js 24 ausführen. Für die zusätzliche Prüfung der Einzeldatei ihren aktuellen Pfad angeben.

    node --test qa/catalog.mjs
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
