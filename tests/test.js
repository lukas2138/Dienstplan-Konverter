// Prüft die Umwandlung anhand von tests/beispiel.xlsx (erfundene Daten)
"use strict";
const assert = require("assert");
const path = require("path");
const XLSX = require("xlsx");
const core = require("../src/core.js");

const wb = XLSX.readFile(path.join(__dirname, "beispiel.xlsx"));
const ws = wb.Sheets[wb.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
const res = core.convert(rows, ws["!merges"] || [], { tzEinheiten: ["TZ"] });
const csv = core.toCSV(res.entries);

const expected = [
  "Begin;Ende;Thema;Text;Ort",
  "09.01.2030 18:30;09.01.2030 22:00;Ausbildungsdienst;Kleiderordnung: EA;Unterkunft / Raum Sehnde",
  "16.01.2030 18:30;16.01.2030 22:00;Ausbildungsdienst;Kleiderordnung: EA/AA;Unterkunft",
  "22.01.2030 19:00;22.01.2030 22:00;Unterführerbesprechung;Kleiderordnung: TD;Unterkunft",
  "01.02.2030 18:00;02.02.2030 01:00;Jahresabschlussdienst;Kleiderordnung: DA;Unterkunft",
  "13.02.2030 18:30;13.02.2030 22:00;Ausbildungsdienst;Kleiderordnung: EA;Unterkunft",
  ""
].join("\r\n");
assert.strictEqual(csv, expected);

assert.deepStrictEqual(res.skipped.map(s => s.zeile), [10, 11]);

// Feld mit Semikolon wird in Anführungszeichen gesetzt
const quoted = core.toCSV([{ begin: "a", ende: "b", thema: "Übung; Brückenbau", text: 'Sagt "Hallo"', ort: "x" }]);
assert.ok(quoted.includes('"Übung; Brückenbau";"Sagt ""Hallo"""'));

// Kodierungen
const t = "Führungskräfte Jahresabschluß";
assert.strictEqual(Buffer.from(core.encode(t, "utf8")).toString("utf8"), t);
assert.deepStrictEqual([...core.encode(t, "utf8bom").slice(0, 3)], [0xEF, 0xBB, 0xBF]);
assert.strictEqual(Buffer.from(core.encode(t, "cp1252")).toString("latin1"), t);
const cp850 = core.encode("üß", "cp850");
assert.deepStrictEqual([...cp850], [0x81, 0xE1]);

console.log("Alle Tests bestanden (" + res.entries.length + " Termine, " + res.skipped.length + " übersprungen).");
