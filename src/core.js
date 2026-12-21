/* Kernlogik: Dienstplan-Tabelle -> DIVERA-CSV-Einträge.
   Läuft im Browser (window.DPCore) und in Node (module.exports). */
(function (root) {
  "use strict";

  function norm(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }

  // Excel-Seriennummer -> {d,m,y}
  function serialToDate(n) {
    var ms = Math.round((n - 25569) * 86400000);
    var dt = new Date(ms);
    return { d: dt.getUTCDate(), m: dt.getUTCMonth() + 1, y: dt.getUTCFullYear() };
  }

  function parseDate(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number" && isFinite(v)) return serialToDate(v);
    if (v instanceof Date) return { d: v.getDate(), m: v.getMonth() + 1, y: v.getFullYear() };
    var s = norm(v);
    // Nur ein einzelnes, vollständiges Datum akzeptieren (kein Bereich wie "09.-11.04.27")
    var m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
    if (!m) return null;
    var y = +m[3]; if (y < 100) y += 2000;
    return { d: +m[1], m: +m[2], y: y };
  }

  function parseTimeRange(v) {
    var s = norm(v);
    var m = s.match(/^(\d{1,2})[:.](\d{2})\s*(?:-|–|—|bis)\s*(\d{1,2})[:.](\d{2})(?:\s*Uhr)?$/i);
    if (!m) return null;
    var a = { h: +m[1], mi: +m[2] }, b = { h: +m[3], mi: +m[4] };
    if (a.h > 23 || b.h > 24 || a.mi > 59 || b.mi > 59) return null;
    return { start: a, end: b };
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function addDays(d, k) {
    var dt = new Date(Date.UTC(d.y, d.m - 1, d.d + k));
    return { d: dt.getUTCDate(), m: dt.getUTCMonth() + 1, y: dt.getUTCFullYear() };
  }

  function fmt(d, t) {
    return pad(d.d) + "." + pad(d.m) + "." + d.y + " " + pad(t.h) + ":" + pad(t.mi);
  }

  function isoDate(d) { return d.y + "-" + pad(d.m) + "-" + pad(d.d); }

  // Datumsbereich wie "09.-11.04.27", "30.04.-02.05.2027" oder "09.04.27 - 11.04.27"
  function parseDateRange(v) {
    var s = norm(v);
    var m = s.match(/^(\d{1,2})\.(?:(\d{1,2})\.(?:(\d{2}|\d{4}))?)?\s*(?:-|–|bis)\s*(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
    if (!m) return null;
    var y2 = +m[6]; if (y2 < 100) y2 += 2000;
    var m2 = +m[5], m1 = m[2] ? +m[2] : m2;
    var y1 = m[3] ? +m[3] : (m1 > m2 ? y2 - 1 : y2); if (y1 < 100) y1 += 2000;
    var from = { d: +m[1], m: m1, y: y1 }, to = { d: +m[4], m: m2, y: y2 };
    if (!validDate(from) || !validDate(to) || sortKey(from, { h: 0, mi: 0 }) > sortKey(to, { h: 0, mi: 0 })) return null;
    return { from: from, to: to };
  }

  function validDate(d) {
    var dt = new Date(Date.UTC(d.y, d.m - 1, d.d));
    return dt.getUTCFullYear() === d.y && dt.getUTCMonth() === d.m - 1 && dt.getUTCDate() === d.d;
  }

  function sortKey(d, t) { return "" + d.y + pad(d.m) + pad(d.d) + pad(t.h) + pad(t.mi); }

  // Sortierschlüssel aus "TT.MM.JJJJ hh:mm"
  function keyOf(begin) {
    var m = String(begin).match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/);
    return m ? m[3] + m[2] + m[1] + m[4] + m[5] : "";
  }

  /* Manuell erfasster Termin.
     f: { beginDatum:"JJJJ-MM-TT", beginZeit:"hh:mm", endeDatum, endeZeit, thema, text, ort }
     Rückgabe: { entry } oder { fehler: [..] } */
  function manualEntry(f) {
    var fehler = [];
    function d(iso, name) {
      var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      var r = m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
      if (!r || !validDate(r)) { fehler.push(name + ": bitte ein gültiges Datum eingeben."); return null; }
      return r;
    }
    function t(hm, name) {
      var m = String(hm || "").match(/^(\d{1,2}):(\d{2})$/);
      var r = m ? { h: +m[1], mi: +m[2] } : null;
      if (!r || r.h > 23 || r.mi > 59) { fehler.push(name + ": bitte eine gültige Uhrzeit eingeben."); return null; }
      return r;
    }
    var bd = d(f.beginDatum, "Begin – Datum"), bt = t(f.beginZeit, "Begin – Uhrzeit");
    var ed = d(f.endeDatum, "Ende – Datum"), et = t(f.endeZeit, "Ende – Uhrzeit");
    var thema = norm(f.thema);
    if (!thema) fehler.push("Thema: bitte ausfüllen.");
    if (bd && bt && ed && et && sortKey(ed, et) <= sortKey(bd, bt)) fehler.push("Ende muss nach dem Begin liegen.");
    if (fehler.length) return { fehler: fehler };
    return { entry: { begin: fmt(bd, bt), ende: fmt(ed, et), thema: thema, text: norm(f.text), ort: norm(f.ort), manuell: true } };
  }

  // Termin chronologisch einfügen (hinter Termine mit gleichem Begin)
  function insertSorted(list, entry) {
    var k = keyOf(entry.begin), i = 0;
    while (i < list.length && keyOf(list[i].begin) <= k) i++;
    list.splice(i, 0, entry);
    return i;
  }

  // Spalten über die Kopfzeile finden (Zeile mit "Datum" und "Uhrzeit")
  var HEADS = {
    datum: /^datum$/i,
    uhrzeit: /^uhrzeit$/i,
    einheiten: /^einheit/i,
    thema: /^ausbildungsthema/i,
    unterthema: /^unterthema/i,
    anzug: /^anzug|kleiderordnung/i,
    ort: /^ort$/i
  };

  function findHeader(rows) {
    for (var r = 0; r < Math.min(rows.length, 30); r++) {
      var row = rows[r] || [], cols = {};
      for (var c = 0; c < row.length; c++) {
        var t = norm(row[c]);
        for (var k in HEADS) if (cols[k] == null && HEADS[k].test(t)) cols[k] = c;
      }
      if (cols.datum != null && cols.uhrzeit != null) return { row: r, cols: cols };
    }
    return null;
  }

  function uniq(arr) {
    var out = [];
    arr.forEach(function (x) { x = norm(x); if (x && out.indexOf(x) < 0) out.push(x); });
    return out;
  }

  /* rows: 2D-Array (Werte), merges: [{s:{r,c},e:{r,c}}] (optional)
     opts.tzEinheiten: Liste der Einheiten, die als "Ausbildungsdienst" gelten
     opts.sammelThema: Thema für Sammeltermine/TZ-Dienste */
  function convert(rows, merges, opts) {
    opts = opts || {};
    var tz = (opts.tzEinheiten || ["TZ"]).map(function (s) { return norm(s).toLowerCase(); });
    var sammelThema = opts.sammelThema || "Ausbildungsdienst";

    // Verbundene Zellen auffüllen (Wert der linken oberen Zelle)
    rows = rows.map(function (r) { return (r || []).slice(); });
    (merges || []).forEach(function (mg) {
      var v = (rows[mg.s.r] || [])[mg.s.c];
      for (var r = mg.s.r; r <= mg.e.r; r++) {
        if (!rows[r]) rows[r] = [];
        for (var c = mg.s.c; c <= mg.e.c; c++) if (r !== mg.s.r || c !== mg.s.c) rows[r][c] = "\u0000MERGED";
      }
    });

    var hd = findHeader(rows);
    if (!hd) throw new Error("Keine Kopfzeile mit „Datum“ und „Uhrzeit“ gefunden.");
    var C = hd.cols;
    var lastCol = Math.max.apply(null, Object.keys(C).map(function (k) { return C[k]; }));
    var firstCol = Math.min.apply(null, Object.keys(C).map(function (k) { return C[k]; }));

    function cell(r, key) {
      if (C[key] == null) return "";
      var v = (rows[r] || [])[C[key]];
      return v === "\u0000MERGED" ? "" : v;
    }
    function isMergedCont(r, key) {
      return C[key] != null && (rows[r] || [])[C[key]] === "\u0000MERGED";
    }
    function rowEmpty(r) {
      var row = rows[r] || [];
      for (var c = firstCol; c <= lastCol; c++) {
        var v = row[c];
        if (v != null && v !== "" && v !== "\u0000MERGED" && norm(v) !== "") return false;
      }
      return true;
    }

    // Zeilen zu Terminen gruppieren
    var groups = [], cur = null, lastDateRaw = null;
    for (var r = hd.row + 1; r < rows.length; r++) {
      if (rowEmpty(r)) {
        if (groups.length || cur) break; // Ende des Datenbereichs
        continue;
      }
      var dRaw = cell(r, "datum"), tRaw = cell(r, "uhrzeit");
      var hasDate = norm(dRaw) !== "" || typeof dRaw === "number";
      var hasTime = norm(tRaw) !== "";
      if (hasDate) lastDateRaw = dRaw;
      // Neuer Termin, wenn Datum oder Uhrzeit in dieser Zeile steht (nicht nur verbundene Fortsetzung)
      if (hasDate || hasTime || !cur) {
        cur = { rows: [r], dateRaw: hasDate ? dRaw : (isMergedCont(r, "datum") ? lastDateRaw : null), timeRaw: tRaw };
        groups.push(cur);
      } else {
        cur.rows.push(r);
      }
    }

    var entries = [], skipped = [];
    groups.forEach(function (g) {
      var excelRow = g.rows[0] + 1;
      var items = g.rows.map(function (r) {
        return {
          einheit: norm(cell(r, "einheiten")),
          thema: norm(cell(r, "thema")),
          unterthema: norm(cell(r, "unterthema")),
          anzug: norm(cell(r, "anzug")),
          ort: norm(cell(r, "ort"))
        };
      });
      var label = uniq(items.map(function (i) { return i.thema; })).join(" / ") || "(ohne Thema)";
      var dateTxt = typeof g.dateRaw === "number" ? (function (d) { return pad(d.d) + "." + pad(d.m) + "." + d.y; })(serialToDate(g.dateRaw)) : norm(g.dateRaw);
      var einheiten = uniq(items.map(function (i) { return i.einheit; }));
      var isSammel = items.length > 1;
      var isTZ = einheiten.length > 0 && einheiten.every(function (e) { return tz.indexOf(e.toLowerCase()) >= 0; });
      var thema = (isSammel || isTZ) ? sammelThema : label;
      var anzug = uniq(items.map(function (i) { return i.anzug; })).join(" / ");
      var ort = uniq(items.map(function (i) { return i.ort; })).join(" / ");
      var text = anzug ? "Kleiderordnung: " + anzug : "";
      var quelle = einheiten.join(", ") + (einheiten.length ? ": " : "") + label;

      var d = parseDate(g.dateRaw);
      var t = parseTimeRange(g.timeRaw);
      if (!d || !t) {
        var why = !d ? ("kein eindeutiges Datum („" + (dateTxt || "leer") + "“)") : ("keine Uhrzeit („" + norm(g.timeRaw) + "“)");
        var range = d ? { from: d, to: d } : parseDateRange(g.dateRaw);
        skipped.push({
          zeile: excelRow, datum: dateTxt, uhrzeit: norm(g.timeRaw), thema: label, grund: why,
          // Vorschlagswerte für die manuelle Erfassung
          vorschlag: {
            beginDatum: range ? isoDate(range.from) : "",
            endeDatum: range ? isoDate(range.to) : "",
            thema: thema, text: text, ort: ort, quelle: quelle
          }
        });
        return;
      }
      var endDay = (t.end.h * 60 + t.end.mi) <= (t.start.h * 60 + t.start.mi) ? addDays(d, 1) : d;
      var endT = t.end.h === 24 ? { h: 23, mi: 59 } : t.end;

      entries.push({
        zeile: excelRow,
        begin: fmt(d, t.start),
        ende: fmt(endDay, endT),
        thema: thema,
        text: text,
        ort: ort,
        quelle: quelle
      });
    });
    return { entries: entries, skipped: skipped, headerRow: hd.row + 1 };
  }

  function csvField(s) {
    s = String(s == null ? "" : s);
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(entries) {
    var lines = ["Begin;Ende;Thema;Text;Ort"];
    entries.forEach(function (e) {
      lines.push([e.begin, e.ende, e.thema, e.text, e.ort].map(csvField).join(";"));
    });
    return lines.join("\r\n") + "\r\n";
  }

  // CP850-Tabelle (Bytes 0x80-0xFF)
  var CP850 = "\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00f8\u00a3\u00d8\u00d7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00ae\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u00c0\u00a9\u2563\u2551\u2557\u255d\u00a2\u00a5\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u00e3\u00c3\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u00f0\u00d0\u00ca\u00cb\u00c8\u0131\u00cd\u00ce\u00cf\u2518\u250c\u2588\u2584\u00a6\u00cc\u2580\u00d3\u00df\u00d4\u00d2\u00f5\u00d5\u00b5\u00fe\u00de\u00da\u00db\u00d9\u00fd\u00dd\u00af\u00b4\u00ad\u00b1\u2017\u00be\u00b6\u00a7\u00f7\u00b8\u00b0\u00a8\u00b7\u00b9\u00b3\u00b2\u25a0\u00a0";

  function encode(str, enc) {
    var i, out;
    if (enc === "utf8" || enc === "utf8bom") {
      var u = new TextEncoder().encode(str);
      if (enc === "utf8") return u;
      out = new Uint8Array(u.length + 3); out.set([0xEF, 0xBB, 0xBF]); out.set(u, 3); return out;
    }
    var bad = [];
    var map = {};
    if (enc === "cp1252") {
      var hi = "\u20AC\u0081\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u008D\u017D\u008F\u0090\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u009D\u017E\u0178";
      for (i = 0; i < 32; i++) map[hi[i]] = 0x80 + i;
      for (i = 0xA0; i <= 0xFF; i++) map[String.fromCharCode(i)] = i;
    } else { // cp850
      for (i = 0; i < 128; i++) map[CP850[i]] = 0x80 + i;
    }
    out = new Uint8Array(str.length);
    for (i = 0; i < str.length; i++) {
      var ch = str[i], code = str.charCodeAt(i);
      if (code < 0x80) out[i] = code;
      else if (map[ch] != null) out[i] = map[ch];
      else { out[i] = 0x3F; if (bad.indexOf(ch) < 0) bad.push(ch); }
    }
    out.unsupported = bad;
    return out;
  }

  var api = { convert: convert, toCSV: toCSV, encode: encode, parseTimeRange: parseTimeRange, parseDate: parseDate,
    parseDateRange: parseDateRange, manualEntry: manualEntry, insertSorted: insertSorted };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DPCore = api;
})(typeof window !== "undefined" ? window : this);
