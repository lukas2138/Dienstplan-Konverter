# Dienstplan-Konverter

Wandelt den Dienstplan (Excel) des Technischen Zuges in eine CSV-Datei für den Terminimport in DIVERA 24/7 um.

Die Anwendung ist eine einzelne HTML-Datei. Sie läuft unter Windows 10 und 11 im Browser (Edge oder Chrome). Sie braucht keine Installation, kein Excel und keine Internetverbindung. Die Daten verlassen den Rechner nicht.

## Benutzung

1. [`Dienstplan_zu_DIVERA-CSV.html`](Dienstplan_zu_DIVERA-CSV.html) herunterladen (auf der Dateiseite „Download raw file“) und per Doppelklick öffnen.
2. Die Excel-Datei des Dienstplans in das Fenster ziehen oder per Klick auswählen.
3. Tabellenblatt, Einheiten und Zeichenkodierung prüfen.
4. Die Vorschau kontrollieren. Thema, Text und Ort lassen sich direkt in der Tabelle ändern. Termine ohne Haken werden nicht exportiert.
5. „CSV speichern“ klicken. Der Dateiname lautet `<Excel-Dateiname>_DIVERA.csv`.

## Aufbau der CSV

```
Begin;Ende;Thema;Text;Ort
13.01.2027 18:30;13.01.2027 22:00;Ausbildungsdienst;Kleiderordnung: EA;Unterkunft
```

| Spalte | Herkunft aus der Excel |
|---|---|
| Begin / Ende | Datum + Uhrzeit (z. B. „18:30 - 22:00“). Endet der Dienst nach Mitternacht, wird das Ende auf den Folgetag gesetzt. |
| Thema | „Ausbildungsdienst“ für Dienste der eingestellten Einheiten (Standard: `TZ`) und für Abende mit mehreren Teileinheiten; sonst das Ausbildungsthema |
| Text | `Kleiderordnung: <Anzug>` |
| Ort | Ort; bei mehreren Teileinheiten alle unterschiedlichen Orte, getrennt durch „ / “ |

## Regeln

- Die Spalten werden über die Kopfzeile erkannt (Zeile mit „Datum“ und „Uhrzeit“). Ob die Tabelle in Spalte A oder B beginnt, spielt keine Rolle.
- Zusammengefasste Zeilen (verbundene Datum-/Uhrzeit-Zellen, z. B. Zugtrupp, B, FGr SB und FGr N am selben Abend) werden zu einem Termin.
- Zeilen ohne verwertbare Uhrzeit („folgt“) oder mit Datumsbereich („09.-11.04.27“) werden nicht exportiert. Die Anwendung listet sie auf.
- Der Datenbereich endet an der ersten leeren Zeile nach den Terminen.

## Zeichenkodierung

| Einstellung | Verwendung |
|---|---|
| UTF-8 (Standard) | allgemeiner Standard für Importe |
| UTF-8 mit BOM | wenn die CSV in Excel geöffnet werden soll |
| ANSI / Windows-1252 | ältere Windows-Programme |
| DOS / CP850 | Zeichensatz der bisherigen DIVERA-CSV von 2026 |

Welche Kodierung DIVERA erwartet, ist hier nicht dokumentiert. Am besten den Import einmal mit wenigen Terminen testen.

## Entwicklung

Benötigt [Node.js](https://nodejs.org/).

```
npm install
npm test        # Test mit tests/beispiel.xlsx (erfundene Daten)
npm run build   # erzeugt Dienstplan_zu_DIVERA-CSV.html
```

| Datei | Inhalt |
|---|---|
| `src/core.js` | Umwandlungslogik (Excel-Zeilen → Termine → CSV, Kodierung) |
| `src/template.html` | Oberfläche |
| `build.js` | bettet SheetJS und `core.js` in die HTML-Datei ein |
| `tests/` | Beispieldatei und Test |

Zum Lesen der Excel-Datei ist [SheetJS](https://sheetjs.com/) (Community Edition 0.18.5, Apache-2.0-Lizenz) in die HTML-Datei eingebettet.
