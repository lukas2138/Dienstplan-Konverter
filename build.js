// Baut die eigenständige Anwendung Dienstplan_zu_DIVERA-CSV.html
// Aufruf: npm install && npm run build
"use strict";
const fs = require("fs");
const path = require("path");

const xlsx = fs.readFileSync(require.resolve("xlsx/dist/xlsx.full.min.js"), "utf8").replace(/<\/script/gi, "<\\/script");
const core = fs.readFileSync(path.join(__dirname, "src", "core.js"), "utf8");
let html = fs.readFileSync(path.join(__dirname, "src", "template.html"), "utf8");

html = html.replace("<script>__XLSX__</script>", () => "<script>" + xlsx + "</script>");
html = html.replace("<script>__CORE__</script>", () => "<script>" + core + "</script>");

const out = path.join(__dirname, "Dienstplan_zu_DIVERA-CSV.html");
fs.writeFileSync(out, html, "utf8");
console.log("Erstellt: " + path.basename(out) + " (" + Math.round(html.length / 1024) + " KB)");
