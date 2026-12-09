// Startet die App mit einem Wegwerf-Ordner und prüft die Dateibefehle (echte Dateien bleiben unberührt).
// Aufruf: npm test  (oder: node tools/selftest.js <Pfad zur fertigen App-Datei>)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-test-'));
fs.mkdirSync(path.join(T, 'Mathe')); fs.mkdirSync(path.join(T, 'Physik'));
fs.writeFileSync(path.join(T, 'Mathe', 'Funktionen.tns'), 'a');
fs.writeFileSync(path.join(T, 'Notizen.tns'), 'bb');
// Kleines .tns-Dokument für den Seitensortierer: 2 Probleme mit 3 und 2 Seiten
const TNS = require('../electron/tns');
fs.writeFileSync(path.join(T, 'Sortieren.tns'), TNS._test.build([{ name: 'Erstes', pages: ['Alpha', 'Beta', 'Gamma'] }, { name: 'Zweites', pages: ['Delta', 'Epsilon'] }]));
const ext = path.join(T, '..', path.basename(T) + '-extern'); fs.mkdirSync(path.join(ext, 'Ordner'), { recursive: true });
fs.writeFileSync(path.join(ext, 'Ordner', 'x.tns'), 'x');

const js = `
  const R = (await api("root")).path, out = [];
  if (MENUS.Help.includes("checkUpdates") && enabled("checkUpdates")) out.push("English update menu available");
  const names = async p => (await api("list", {path:p})).map(i => i.name + (i.dir ? "/" + i.count : "")).sort().join(",");
  out.push("root=" + await names(R));
  const nf = await api("mkdir", {parent:R, name:"Neuer Ordner"});
  const rn = await api("rename", {path:nf, name:"Vorlagen"});
  await api("move", {paths:[R + "/Notizen.tns"], dest:rn});
  await api("copy", {paths:[R + "/Mathe/Funktionen.tns"], dest:R + "/Mathe"});
  await api("importData", {dest:R + "/Physik", name:"neu.tns", data:btoa("hallo")});
  await api("importPaths", {dest:R, paths:[${JSON.stringify(path.join(ext, 'Ordner'))}]});
  out.push("after=" + await names(R));
  out.push("Vorlagen=" + await names(rn) + " | Mathe=" + await names(R + "/Mathe") + " | Physik=" + await names(R + "/Physik") + " | Ordner=" + await names(R + "/Ordner"));
  try { await api("move", {paths:[R + "/Mathe"], dest:R + "/Mathe"}); out.push("FAILURE: self-move allowed"); } catch (e) { out.push("self-move rejected: " + e.message); }
  try { await api("list", {path:R + "/.."}); out.push("FAILURE: access outside the working folder allowed"); } catch (e) { out.push("outside access rejected: " + e.message); }
  try { await api("rename", {path:R + "/Mathe", name:"a/b"}); out.push("FAILURE: invalid name allowed"); } catch (e) { out.push("invalid name rejected"); }
  // Seitensortierer: Datei-Ebene
  const D = R + "/Sortieren.tns", fmt = d => d.problems.map(p => p.name + "[" + p.pages.map(g => g.text).join(",") + "]").join("|");
  const d0 = await api("docOpen", {path:D});
  const d1 = await api("docSave", {token:d0.token, plan:[{name:"Zweites", pages:[[1,0],[1,1]]}, {name:"Erstes", pages:[[0,2],[0,0],[0,1]]}]});
  out.push("sort1=" + fmt(await api("docOpen", {path:D})));
  const o1 = await api("docOpen", {path:D}), o2 = await api("docOpen", {path:D});
  await api("docSave", {token:o1.token, plan:[{name:"Zweites", pages:[[0,1],[0,0]]}, {name:"Erstes", pages:[[1,0],[1,1],[1,2]]}]});
  try { await api("docSave", {token:o2.token, plan:[{pages:[[0,0]]}]}); out.push("FAILURE: saved stale version"); } catch (e) { out.push(/changed/.test(e.message) ? "stale version rejected" : "FAILURE " + e.message); }
  try { await api("docOpen", {path:R + "/Mathe/Funktionen.tns"}); out.push("FAILURE: opened corrupt file"); } catch (e) { out.push("corrupt file rejected"); }
  // Seitensortierer: Oberfläche (Kachel wählen, mit ⌥→ verschieben, sichern)
  await SORT.show(D);
  const tiles = document.querySelectorAll("#srtlist .tile");
  tiles[0].dispatchEvent(new MouseEvent("mousedown", {bubbles:true, button:0}));
  $("#srtbody").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", altKey:true, bubbles:true}));
  const dirtyShown = $("#srtinfo").textContent.includes("Unsaved changes");
  await SORT.save(false);
  out.push("ui=" + tiles.length + " tiles, " + (dirtyShown ? "unsaved state shown" : "-") + " | " + fmt(await api("docOpen", {path:D})));
  await SORT.save(true);
  await SORT.hide();
  out.push("copy=" + (await api("list", {path:R})).filter(i => i.name.startsWith("Sortieren")).map(i => i.name).sort().join(","));
  out.push("backups=" + (await api("list", {path:R + "/.Sicherungen"})).length + " sorter=" + !document.body.classList.contains("srt"));

  // Die Rechneroberfläche mit einer simulierten Verbindung prüfen, ohne Tasten an Hardware zu senden.
  const originalApi = api, priorStatus = S.calc, strokes = [];
  api = async (cmd, args) => {
    if (cmd === "calcScreen") return {unchanged:true};
    if (cmd === "calcKeys") { strokes.push(...args.keys); return; }
    return originalApi(cmd, args);
  };
  try {
    S.calc = {state:"ready", root:{path:CALC, name:"Testrechner"}};
    CTL.show();
    const ctrl = $('#pad [data-mod="CTRL"]');
    const square = [...document.querySelectorAll("#pad .key-main")].find(e => e.textContent === "x²").parentElement;
    const visibleText = key => [...key.querySelectorAll(".key-main, .key-alt")]
      .filter(e => getComputedStyle(e).display !== "none").map(e => e.textContent).join("");
    if (visibleText(square) !== "x²") throw Error("Wrong primary key label");
    ctrl.click();
    if (visibleText(square) !== "√" || ctrl.getAttribute("aria-pressed") !== "true") throw Error("Ctrl button did not switch the key label");
    square.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (visibleText(square) !== "x²" || strokes.join(",") !== "CTRL_SQUARE") throw Error("Ctrl button did not send square root");
    window.dispatchEvent(new KeyboardEvent("keydown", {key:"Control"}));
    window.dispatchEvent(new KeyboardEvent("keyup", {key:"Control"}));
    if (visibleText(square) !== "√") throw Error("Keyboard Ctrl did not switch the key label");
    square.click();
    if (strokes.join(",") !== "CTRL_SQUARE,CTRL_SQUARE" || visibleText(square) !== "x²") throw Error("Keyboard Ctrl did not send square root");
    const template = $('#pad button[title^="Math templates"]');
    const space = $('#pad button[title^="Space"]');
    template.click();
    ctrl.click();
    if (visibleText(space) !== "_") throw Error("Ctrl layer is missing the underscore");
    space.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (strokes.slice(2).join(",") !== "TEMPLATE,CTRL_SPACE") throw Error("Wrong math template or underscore key code");
    const surface = {imageSmoothingEnabled:false, drawImage(){}};
    makeUpscaler({width:10, height:10, getContext:type => type === "2d" ? surface : null})(document.createElement("canvas"));
    if ($("#soft") || !surface.imageSmoothingEnabled) throw Error("Smoothing is not always enabled");
    if (!['#1766ad','#73b4ed'].includes(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())) throw Error("Blue accent is missing");
    out.push("Calculator controls: Ctrl switches to square root, smoothing enabled, blue accent");
  } finally {
    api = originalApi;
    S.calc = priorStatus;
    CTL.hide();
  }
  return out.join("\\n");`;

// Übersetzung von Formeln in Tastendrücke (ohne Rechner prüfbar)
const { textToStrokes } = require('../electron/keys');
const typed = (t, o) => { const r = textToStrokes(t, o); return r.bad.length ? 'BAD ' + r.bad.join('') : r.strokes.map(k => typeof k === 'string' ? `<${k}>` : String.fromCodePoint(k.cp)).join(''); };
const keyCases = [
  ['x^2+1', 'x^2<RIGHT>+1'],
  ['x=(-b+√(b²-4ac))/(2a)', 'x=(<NEG>b+sqrt(b^2<RIGHT>-4ac))/(2a)'],
  ['e^(-x^2)*2', 'e^<NEG>x^2<RIGHT><RIGHT>*2'],
  ['(x+1)^(n+1)', '(x+1)^n+1<RIGHT>'],
  ['2^10x', '2^10<RIGHT>x'],
  ['5-3', '5-3'],
  ['a\nb\n', 'a<ENTER>b'],
  ['hi 🙂', 'BAD 🙂']
];
const keyFails = keyCases.filter(([t, want]) => typed(t) !== want);
for (const [t, want] of keyFails) console.log(`✘ Keystrokes for ${JSON.stringify(t)}: ${typed(t)} instead of ${want}`);
if (typed('a^2-1', { mode: 'text' }) !== 'a^2-1') keyFails.push('text');
const { isTiProcess } = require('../electron/calc');
if (!isTiProcess('/Applications/TI-Nspire CX CAS Student Software.app/Contents/MacOS/JavaAppLauncher') || isTiProcess('/Users/x/TI-nspire Files/node'))
  { console.log('✘ TI software detection'); keyFails.push('ti'); }

// Jede Taste des Tastenfelds muss auf einen bekannten Tastencode zeigen
const { KEYS } = require('../electron/keys');
const keypad = new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'tasten.js'), 'utf8') + '\nreturn KEYPAD.all;')();
const unknown = [];
const walk = a => {
  if (typeof a === 'string') { if (!(a in KEYS)) unknown.push(a); }
  else if (a && a.seq) a.seq.forEach(walk);
  else if (a && a.pick) a.pick.forEach(([, x]) => walk(x));
};
keypad.forEach(d => [d.main, d.ctrl, d.shift].forEach(walk));
if (unknown.length || keypad.length < 70) { console.log('✘ Keypad:', keypad.length, 'Tasten, unbekannt:', unknown.join(' ')); keyFails.push('pad'); }

const bin = process.argv[2] || require('electron');
const args = process.argv[2] ? [] : ['.'];
let output;
try {
  output = execFileSync(bin, args, { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 60000,
    env: { ...process.env, NSPIRE_SELFTEST_ROOT: T, NSPIRE_SELFTEST_JS: js } });
} finally {
  fs.rmSync(T, { recursive: true, force: true }); fs.rmSync(ext, { recursive: true, force: true });
}
const line = output.split('\n').filter(l => !/^\s*$/.test(l)).join('\n');
console.log(line);
const expected = [
  'English update menu available',
  'Calculator controls: Ctrl switches to square root, smoothing enabled, blue accent',
  'root=Mathe/1,Notizen.tns,Physik/0,Sortieren.tns',
  'after=Mathe/2,Ordner/1,Physik/1,Sortieren.tns,Vorlagen/1',
  'Vorlagen=Notizen.tns | Mathe=Funktionen (2).tns,Funktionen.tns | Physik=neu.tns | Ordner=x.tns',
  'self-move rejected', 'outside access rejected', 'invalid name rejected',
  'sort1=Zweites[Delta,Epsilon]|Erstes[Gamma,Alpha,Beta]', 'stale version rejected', 'corrupt file rejected',
  'ui=5 tiles, unsaved state shown | Zweites[Delta,Epsilon]|Erstes[Gamma,Alpha,Beta]',
  'copy=Sortieren (sorted).tns,Sortieren.tns', 'backups=3 sorter=true'
];
const ok = !keyFails.length && output.includes('SELFTEST OK') && expected.every(e => output.includes(e)) && !output.includes('FAILURE');
console.log(ok ? '\n✔ All self-tests passed' : '\n✘ Self-test failed');
process.exit(ok ? 0 : 1);
