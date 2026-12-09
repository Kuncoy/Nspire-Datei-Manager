// Prüft mit einem echten Rechner, dass die App den USB-Anschluss nicht blockiert:
//  1. Nach einem Vorgang wird der Rechner wieder freigegeben (ein anderes Programm kann ihn öffnen).
//  2. Läuft die TI-Nspire-Software, lässt die App den Rechner in Ruhe und verbindet danach von selbst.
//  3. Bricht die Verbindung mitten in einer Übertragung ab, hängt nichts und die App verbindet neu.
// Aufruf: npm run test:usb   (TI-Nspire-Software vorher schließen)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const { CalcManager } = require('../electron/calc');
const { Calculator } = require('../electron/nspire');

const wait = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
let failed = 0;
const check = (ok, what) => { log(ok ? '✔' : '✘', what); if (!ok) failed++; };
async function until(fn, ms){ const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(100); } return fn(); }

(async () => {
  const m = new CalcManager(st => log('Status:', st.state, st.message || (st.info ? st.info.name : '')));
  m.start();
  check(await until(() => m.state === 'ready', 15000), 'Calculator detected');
  if (m.state !== 'ready') throw new Error('No calculator connected; stopping the test');

  // 1. Freigabe nach Leerlauf
  const items = await m.run(c => c.list('/'));
  check(items.length > 0, `Read file list (${items.length} entries)`);
  check(await until(() => !m.c, 10000), 'USB released after idle');
  const other = new Calculator(Calculator.find().dev);
  let otherOk = false;
  try { await other.open(); otherOk = (await other.list('/')).length > 0; } catch (e) { log('other program:', e.message); }
  await other.close();
  check(otherOk, 'Another program can use the calculator');
  check((await m.run(c => c.list('/'))).length === items.length, 'App reconnects automatically');

  // 2. TI-Software (nachgestellt durch einen Prozess mit passendem Namen)
  check(await until(() => !m.c, 10000), 'USB released before starting TI software');
  const fakeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-usb-'));
  const fake = path.join(fakeDir, process.platform === 'win32' ? 'TI-Nspire Test.exe' : 'TI-Nspire Test');
  if (process.platform === 'win32') fs.copyFileSync(process.execPath, fake); else fs.symlinkSync(process.execPath, fake);
  const p = spawn(fake, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  check(await until(() => m.state === 'error' && !m.c && m.message.includes('Quit TI-Nspire Student Software'), 10000),
    'TI software notice appears without another file operation');
  let err = null;
  try { await m.run(c => c.list('/')); } catch (e) { err = e; }
  check(err && err.code === 'NOT_READY' && !m.c, 'Calculator stays idle while TI software is open');
  p.kill(); await wait(200); fs.rmSync(fakeDir, { recursive: true, force: true });
  check(await until(() => m.state === 'ready', 20000), 'App reconnects after TI software closes');

  // 3. Abbruch mitten in einer Übertragung (Verbindung wird hart geschlossen, wie beim Abziehen)
  const name = '/zz_USB_Test.tns', data = Buffer.alloc(3 << 20, 7);
  const start = Date.now();
  const job = m.run(c => c.writeFile(name, data));
  await wait(400); m.c.close();
  let e3 = null; try { await job; } catch (e) { e3 = e; }
  const took = Date.now() - start;
  check(!!e3 && took < 6000, `Transfer stops cleanly (${took} ms: ${e3 ? e3.message : 'no error'})`);
  check(await until(() => m.state === 'ready', 15000), 'Connection recovered');
  const left = (await m.run(c => c.list('/'))).find(i => '/' + i.name === name);
  if (left) await m.run(c => c.remove(name));
  check(!(await m.run(c => c.list('/'))).some(i => '/' + i.name === name), 'Partial test file removed');

  m.stop();
  console.log(failed ? `\n✘ ${failed} check(s) failed` : '\n✔ USB tests passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('✘', e.message); process.exit(1); });
