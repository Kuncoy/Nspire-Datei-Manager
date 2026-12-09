// Prüft das Lesen und Schreiben von .tns-Dateien mit echten Dokumenten (z. B. vom Rechner heruntergeladen).
// Jede Datei wird gelesen, unverändert geschrieben (muss Byte für Byte gleich bleiben), umsortiert und
// wieder zurücksortiert (muss inhaltlich gleich sein). Die Dateien selbst bleiben unverändert.
// Aufruf: npm run test:tns -- <Ordner mit .tns-Dateien>
'use strict';
const fs = require('fs'), path = require('path');
const T = require('../electron/tns');

const dir = process.argv[2];
if (!dir) { console.log('Usage: npm run test:tns -- <folder with .tns files>'); process.exit(2); }
const files = [];
(function walk(d){ for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.tns$/i.test(n)) files.push(p); } })(dir);
let bad = 0;
for (const f of files) {
  const name = path.relative(dir, f);
  try {
    const b = fs.readFileSync(f), d = T.readDocument(b), o = T.outline(d);
    const same = Buffer.compare(T.rearrange(b, o.map((p, i) => ({ pages: p.pages.map((_, j) => [i, j]) }))), b) === 0;
    const rev = o.map((p, i) => ({ pages: p.pages.map((_, j) => [i, p.pages.length - 1 - j]) }));
    const back = T.readDocument(T.rearrange(T.rearrange(b, rev), rev));
    const round = back.problems.every((p, i) => p.xml === d.problems[i].xml);
    const ok = same && round;
    if (!ok) bad++;
    console.log(`${ok ? '✔' : '✘'} ${name}: ${o.length} problem(s), ${o.reduce((n, p) => n + p.pages.length, 0)} page(s)` +
      (same ? '' : ' – unchanged save differs') + (round ? '' : ' – round trip differs'));
  } catch (e) { bad++; console.log(`✘ ${name}: ${e.message}`); }
}
console.log(files.length ? (bad ? `\n✘ ${bad} of ${files.length} files failed` : `\n✔ All ${files.length} files passed`) : 'No .tns files found.');
process.exit(bad ? 1 : 0);
