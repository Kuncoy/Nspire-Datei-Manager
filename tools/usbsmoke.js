// Kurzprüfung ohne Rechner (läuft auch auf GitHub): USB-Bibliothek lädt, Geräte lassen sich auflisten,
// und die fertige App enthält die USB-Bibliothek für das jeweilige System.
// Aufruf: node tools/usbsmoke.js [Ordner der fertigen App, z. B. dist/win-unpacked]
'use strict';
const fs = require('fs'), path = require('path');
const usb = require('usb');
const n = usb.getDeviceList().length;
console.log(`USB library loaded; found ${n} device(s)`);
const { Calculator } = require('../electron/nspire');
console.log('Calculator connected:', !!Calculator.find());
const dir = process.argv[2];
if (dir) {
  const find = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)]);
  const libs = find(dir).filter(f => f.endsWith('.node') && f.includes('usb') && f.includes(process.platform) && f.includes(process.arch));
  console.log('USB library in the app:', libs.map(f => path.relative(dir, f)).join(', ') || '(missing)');
  if (!libs.length || libs.some(f => f.includes('app.asar' + path.sep))) { console.log('✘ The USB library is missing or still packed'); process.exit(1); }
}
console.log('✔ USB smoke test passed');
