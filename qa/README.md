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
