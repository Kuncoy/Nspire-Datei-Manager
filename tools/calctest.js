// Test mit einem echten, per USB angeschlossenen TI-Nspire CX II.
// Legt auf dem Rechner kurz den Ordner „zz_Test_Datei-Manager“ an und löscht ihn am Ende wieder.
// Aufruf: npm run test:calc   (oder: node tools/calctest.js <Pfad zur fertigen App-Datei>)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-calc-'));
fs.mkdirSync(path.join(T, 'Upload Ordner'));
fs.writeFileSync(path.join(T, 'Upload Ordner', 'Innen.tns'), Buffer.from('*TIMLP0601 Testinhalt innen'));

const js = `
  const W = (await api("root")).path, out = [], C = "nspire:", D = C + "/zz_Test_Datei-Manager";
  const names = async p => (await api("list", {path:p})).map(i => i.name + (i.dir ? "/" : "")).sort().join(",");
  let st; for (let i = 0; i < 40; i++) { st = await api("calcStatus"); if (st.state === "ready" || st.state === "error") break; await new Promise(r => setTimeout(r, 500)); }
  out.push("status=" + st.state + " " + (st.message || (st.info.name + " OS " + st.info.os)));
  if (st.state !== "ready") return out.join("\\n");
  const old = (await api("list", {path:C})).filter(i => i.name.startsWith("zz_Test_Datei-Manager")).map(i => i.path);
  if (old.length) await api("trash", {paths:old});              // Reste eines abgebrochenen Laufs
  out.push("rechner=" + await names(C));
  const dir = await api("mkdir", {parent:C, name:"zz_Test_Datei-Manager"});
  // Rechner -> Computer (Download) einer echten Datei, dann Computer -> Rechner (Upload)
  const anyTns = (await api("list", {path:C + "/Examples"})).find(i => !i.dir);
  const down = await api("copy", {paths:[anyTns.path], dest:W});
  out.push("download=" + down.map(p => p.split("/").pop()).join(","));
  const up = await api("copy", {paths:down, dest:dir});
  await api("importPaths", {dest:dir, paths:[W + "/Upload Ordner"]});
  await api("importData", {dest:dir, name:"Daten.tns", data:btoa("*TIMLP0601 hallo")});
  const nf = await api("mkdir", {parent:dir, name:"Neuer Ordner"});
  const rn = await api("rename", {path:nf, name:"Unterordner"});
  await api("move", {paths:[dir + "/Daten.tns"], dest:rn});
  await api("copy", {paths:[up[0]], dest:dir});
  out.push("testordner=" + await names(dir) + " | unter=" + await names(rn) + " | upload=" + await names(dir + "/Upload Ordner"));
  // Ganzen Ordner vom Rechner herunterladen und vergleichen
  const back = await api("copy", {paths:[dir], dest:W});
  out.push("zurueck=" + await names(back[0]) + " | " + await names(back[0] + "/Upload Ordner"));
  await api("trash", {paths:[dir]});
  out.push("aufgeraeumt=" + !(await names(C)).includes("zz_Test"));
  const info = await api("calcInfo"); out.push("frei=" + Math.round(info.storageFree / 1048576) + " MB");
  return out.join("\\n");`;

const bin = process.argv[2] || require('electron');
let output = '', checks = '';
try {
  output = execFileSync(bin, process.argv[2] ? [] : ['.'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 120000,
    env: { ...process.env, NSPIRE_SELFTEST_ROOT: T, NSPIRE_SELFTEST_CALC: '1', NSPIRE_SELFTEST_JS: js } });
  console.log(output.trim());
  const files = fs.readdirSync(T).sort();
  const dl = files.find(f => f.endsWith('.tns'));
  checks += `lokal=${files.join(',')}`;
  const orig = dl && path.join(T, dl), copy = dl && path.join(T, 'zz_Test_Datei-Manager', dl);
  checks += `\nidentisch=${!!dl && fs.existsSync(copy) && Buffer.compare(fs.readFileSync(orig), fs.readFileSync(copy)) === 0}`;
  const inner = path.join(T, 'zz_Test_Datei-Manager', 'Upload Ordner', 'Innen.tns');
  checks += `\ninnen=${fs.existsSync(inner) ? fs.readFileSync(inner, 'utf8') : '(fehlt)'}`;
} finally { fs.rmSync(T, { recursive: true, force: true }); }
console.log(checks);
const ok = /SELFTEST OK status=ready/.test(output) && /aufgeraeumt=true/.test(output) && /identisch=true/.test(checks) && /innen=\*TIMLP0601 Testinhalt innen/.test(checks);
console.log(ok ? '\n✔ Calculator test passed' : '\n✘ Calculator test failed');
process.exit(ok ? 0 : 1);
