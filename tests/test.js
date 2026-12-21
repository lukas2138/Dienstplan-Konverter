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

// Vorschlagswerte für übersprungene Zeilen
assert.deepStrictEqual(res.skipped[0].vorschlag, {
  beginDatum: "2030-02-05", endeDatum: "2030-02-05",
  thema: "ZF-Tagung", text: "Kleiderordnung: TD", ort: "Folgt", quelle: "ZF: ZF-Tagung"
});
assert.strictEqual(res.skipped[1].vorschlag.beginDatum, "2030-02-09");
assert.strictEqual(res.skipped[1].vorschlag.endeDatum, "2030-02-11");
assert.strictEqual(res.skipped[1].vorschlag.thema, "Bereichsausbildung Atemschutz");

// Datumsbereiche
const r = s => { const x = core.parseDateRange(s); return x && [x.from, x.to].map(d => d.d + "." + d.m + "." + d.y).join("-"); };
assert.strictEqual(r("09.-11.04.27"), "9.4.2027-11.4.2027");
assert.strictEqual(r("30.04.-02.05.2027"), "30.4.2027-2.5.2027");
assert.strictEqual(r("30.12.-02.01.28"), "30.12.2027-2.1.2028");
assert.strictEqual(r("09.04.27 - 11.04.27"), "9.4.2027-11.4.2027");
assert.strictEqual(r("11.-09.04.27"), null);
assert.strictEqual(r("folgt"), null);

// Manuelle Erfassung
const ok = core.manualEntry({ beginDatum: "2030-02-09", beginZeit: "08:00", endeDatum: "2030-02-11", endeZeit: "16:00",
  thema: " Bereichsausbildung  Atemschutz ", text: "Kleiderordnung: EA", ort: "Bad Nenndorf" });
assert.deepStrictEqual(ok.entry, { begin: "09.02.2030 08:00", ende: "11.02.2030 16:00", thema: "Bereichsausbildung Atemschutz",
  text: "Kleiderordnung: EA", ort: "Bad Nenndorf", manuell: true });
const bad = core.manualEntry({ beginDatum: "2030-02-09", beginZeit: "18:00", endeDatum: "2030-02-09", endeZeit: "17:00", thema: "" });
assert.deepStrictEqual(bad.fehler, ["Thema: bitte ausfüllen.", "Ende muss nach dem Begin liegen."]);
assert.strictEqual(core.manualEntry({ beginDatum: "", beginZeit: "", endeDatum: "2030-02-31", endeZeit: "25:00", thema: "x" }).fehler.length, 4);

// Chronologisch einfügen
const list = res.entries.slice();
const pos = core.insertSorted(list, ok.entry);
assert.strictEqual(pos, 4);
assert.ok(core.toCSV(list).includes("01.02.2030 18:00;02.02.2030 01:00;Jahresabschlussdienst;Kleiderordnung: DA;Unterkunft\r\n09.02.2030 08:00;11.02.2030 16:00;Bereichsausbildung Atemschutz"));

console.log("Alle Tests bestanden (" + res.entries.length + " Termine, " + res.skipped.length + " übersprungen).");
