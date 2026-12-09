// Nspire Datei-Manager – Desktop-App für macOS und Windows (Electron).
// Die Oberfläche (src/index.html) ruft über window.nspire.call() die Befehle unten auf.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, ClipboardItem, nativeImage, nativeTheme, net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { CalcHost, HostError } = require('./host');
const { textToStrokes } = require('./keys');
const TNS = require('./tns');
const crypto = require('crypto');
const { findUpdate } = require('./updates');

const IS_MAC = process.platform === 'darwin';
const SKIP = new Set(['desktop.ini', 'thumbs.db']);
let win = null;
let checkingUpdates = false;
const calc = new CalcHost((event, data) => { if (win && !win.isDestroyed()) win.webContents.send(event === 'status' ? 'calc' : event, data); });
const isCalc = p => typeof p === 'string' && p.startsWith('nspire:');

/* ---------- Einstellungen (Arbeitsordner, Fenstergröße) ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'einstellungen.json');
function loadSettings(){ try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function saveSettings(patch){
  const s = { ...loadSettings(), ...patch };
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); } catch {}
}

const SELFTEST_ROOT = process.env.NSPIRE_SELFTEST_ROOT || null;
// Selbsttest mit eigenem Profil, damit er neben der geöffneten App laufen kann
if (SELFTEST_ROOT) app.setPath('userData', path.join(SELFTEST_ROOT, '..', path.basename(SELFTEST_ROOT) + '-profil'));
function rootDir(){
  if (SELFTEST_ROOT) return path.resolve(SELFTEST_ROOT);
  const saved = loadSettings().root;
  if (saved && fs.existsSync(saved)) return saved;
  const docs = app.getPath('documents');
  const ti = path.join(docs, 'TI-Nspire CX');
  return fs.existsSync(ti) ? ti : docs;
}

/* ---------- Hilfen ---------- */
class UserError extends Error {}
const ui = p => p.split(path.sep).join('/');               // Pfade für die Oberfläche immer mit „/“
const same = (a, b) => path.relative(a, b) === '';

function checked(p){
  if (typeof p !== 'string') throw new UserError('Invalid path.');
  const abs = path.resolve(p), root = rootDir();
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new UserError('Access is limited to the working folder.');
  if (!fs.existsSync(abs)) throw new UserError(`“${path.basename(abs)}” was not found.`);
  return abs;
}
const isRoot = p => same(p, rootDir());
const inside = (child, parent) => { const r = path.relative(parent, child); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };

function validName(n){
  n = String(n || '').trim();
  if (!n || /[\\/:*?"<>|]/.test(n) || n.startsWith('.') || n.endsWith('.') || Buffer.byteLength(n) > 255)
    throw new UserError('Invalid name. Avoid \\ / : * ? " < > | and any leading or trailing dot.');
  return n;
}

function unique(dir, name){
  let t = path.join(dir, name);
  if (!fs.existsSync(t)) return t;
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) { t = path.join(dir, `${stem} (${i})${ext}`); if (!fs.existsSync(t)) return t; }
}

async function entry(dir, name){
  const full = path.join(dir, name);
  let st; try { st = await fsp.stat(full); } catch { return null; }
  const d = { name, path: ui(full), dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs, count: 0, hasSub: false };
  if (d.dir) {
    try {
      const kids = (await fsp.readdir(full, { withFileTypes: true })).filter(k => visible(k.name));
      d.count = kids.length; d.hasSub = kids.some(k => k.isDirectory());
    } catch {}
  }
  return d;
}
const visible = n => !n.startsWith('.') && !SKIP.has(n.toLowerCase());

async function copyAny(src, dst){ await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }); }
async function moveAny(src, dst){
  try { await fsp.rename(src, dst); }
  catch (e) { if (e.code !== 'EXDEV') throw e; await copyAny(src, dst); await fsp.rm(src, { recursive: true, force: true }); }
}

async function transfer(paths, destP, copy){
  if (isCalc(destP) || paths.some(isCalc)) return transferCalc(paths, destP, copy);
  const dest = checked(destP), out = [];
  for (const p of paths) {
    const src = checked(p);
    if (isRoot(src)) throw new UserError('The working folder itself cannot be moved.');
    if (same(src, dest) || inside(dest, src)) throw new UserError(`“${path.basename(src)}” cannot be ${copy ? 'copied' : 'moved'} into itself.`);
    if (!copy && same(path.dirname(src), dest)) { out.push(ui(src)); continue; }
    const t = unique(dest, path.basename(src));
    copy ? await copyAny(src, t) : await moveAny(src, t);
    out.push(ui(t));
  }
  return out;
}

// Übertragungen, an denen der Rechner beteiligt ist (Rechner ⇄ Rechner, Computer ⇄ Rechner)
async function transferCalc(paths, destP, copy){
  const dest = isCalc(destP) ? destP : checked(destP);
  const local = paths.map(p => {
    if (isCalc(p)) return p;
    const src = checked(p);
    if (isRoot(src)) throw new UserError('The working folder itself cannot be transferred.');
    return src;
  });
  const r = await calc.call('transfer', { paths: local, dest, copy });
  for (const src of r.trash) await shell.trashItem(src);
  return r.out;
}

const uploadPaths = (list, dest) => calc.call('upload', { files: list.map(p => path.resolve(String(p))), dest });

function needPaths(a){
  if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('No items selected.');
  return a.paths.map(checked);
}

/* ---------- Bildschirmaufnahme ----------
   Die Daten laufen während der Aufnahme in eine Zwischendatei; am Ende fragt die App, wohin damit. */
let recording = null;
const stampName = () => 'Calculator ' + new Date().toLocaleString('sv-SE').replace(/:/g, '.');
function videoDir(){
  if (SELFTEST_ROOT) return rootDir();
  try { return app.getPath('videos'); } catch { return rootDir(); }
}
function moveFile(from, to){
  try { fs.renameSync(from, to); }
  catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(from, to); fs.unlinkSync(from); }   // anderes Laufwerk
}
// Beim Beenden mitten in einer Aufnahme: nichts verlieren, sondern ohne Rückfrage sichern
function rescueRecording(){
  if (!recording) return;
  try {
    if (fs.statSync(recording.file).size) moveFile(recording.file, path.join(videoDir(), `${stampName()}.${recording.ext}`));
    else fs.unlinkSync(recording.file);
  } catch (e) { console.error('[recording]', e.message); }
  recording = null;
}

/* ---------- Befehle ---------- */
const handlers = {
  async appearance(a){
    if (THEMES.includes(a.theme)) { nativeTheme.themeSource = a.theme; saveSettings({ theme: a.theme }); buildMenu(); }
    return { theme: a.theme || savedTheme() };
  },
  async menuState(a){ return menuState(a); },
  async checkUpdates(){
    if (checkingUpdates) return;
    checkingUpdates = true;
    try {
      const installed = app.getVersion();
      let update;
      try { update = await findUpdate(installed, (url, options) => net.fetch(url, options)); }
      catch { throw new UserError('Could not check for updates. Check your internet connection and try again.'); }
      if (!win || win.isDestroyed()) return;
      const title = 'Check for Updates';
      if (!update) {
        await dialog.showMessageBox(win, { type: 'info', title, message: 'The app is up to date.', detail: `Installed version ${installed}` });
        return;
      }
      const { response } = await dialog.showMessageBox(win, {
        type: 'info', title, message: `Version ${update.version} is available.`,
        detail: update.download
          ? `Installed version ${installed}. The installer comes from the original GitHub repository. Quit the app before opening it.`
          : `Installed version ${installed}. See the original GitHub release for available installers.`,
        buttons: ['Later', update.download ? 'Download Installer' : 'Open Release'],
        defaultId: 0, cancelId: 0
      });
      if (response === 1) await shell.openExternal(update.url);
    } finally { checkingUpdates = false; }
  },
  // Nur im Selbsttest: USB-Hintergrundprozess abschießen, um den Neustart zu prüfen
  ...(SELFTEST_ROOT ? {
    async debugKillHost(){ calc.kill(); return true; },
    async debugQuit(){ setTimeout(() => app.quit(), 100); return true; },
    async debugInput(a){ win.focus(); win.webContents.focus(); win.webContents.sendInputEvent(a.event); return true; },
    async debugFreezeHost(){ process.kill(calc.child.pid, 'SIGSTOP'); return true; }
  } : {}),

  async root(){ const r = rootDir(); return { path: ui(r), name: path.basename(r) }; },

  async chooseRoot(){
    const r = await dialog.showOpenDialog(win, { title: 'Choose Working Folder', buttonLabel: 'Select', defaultPath: rootDir(),
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    saveSettings({ root: r.filePaths[0] });
    return { path: ui(r.filePaths[0]), name: path.basename(r.filePaths[0]) };
  },

  async calcStatus(){ return calc.status; },
  async calcReconnect(){ return calc.call('reconnect'); },
  async calcInfo(){ return calc.call('info'); },

  // Steuern: Bildschirm und Tastatur des Rechners
  async calcScreen(a){ return calc.call('screen', { since: a.since }); },
  async calcKeys(a){ return calc.call('keys', { keys: a.keys }); },
  async calcCheck(a){ const r = textToStrokes(a.text || '', a); return { count: r.strokes.length, bad: r.bad }; },
  async calcType(a){ return calc.call('type', { text: String(a.text || ''), mode: a.mode, enterAtEnd: !!a.enterAtEnd }); },
  async calcStopTyping(){ return calc.call('stopTyping'); },
  async calcRelease(){ return calc.call('release'); },

  async screenshotCopy(a){
    const png = nativeImage.createFromDataURL(String(a.png)).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    if (!await clipboard.has('image/png')) throw new UserError('Could not copy the image to the clipboard.');
    return true;
  },
  async screenshotSave(a){
    const stamp = new Date().toLocaleString('sv-SE').replace(/:/g, '.');
    const r = await dialog.showSaveDialog(win, { title: 'Save Screen Image', defaultPath: path.join(rootDir(), `Calculator ${stamp}.png`),
      filters: [{ name: 'PNG-Bild', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return null;
    await fsp.writeFile(r.filePath, nativeImage.createFromDataURL(String(a.png)).toPNG());
    return path.basename(r.filePath);
  },

  async recStart(a){
    rescueRecording();
    const ext = a.ext === 'webm' ? 'webm' : 'mp4';
    const file = path.join(app.getPath('temp'), `nspire-aufnahme-${Date.now()}.${ext}`);
    await fsp.writeFile(file, Buffer.alloc(0));
    recording = { file, ext };
    win.webContents.setBackgroundThrottling(false);   // auch verdeckt oder minimiert weiter aufnehmen
    return true;
  },
  async recChunk(a){
    if (!recording) throw new UserError('No recording is in progress.');
    await fsp.appendFile(recording.file, Buffer.from(a.data));
    return true;
  },
  async recStop(){
    const r = recording; if (!r) return null;
    if (!SELFTEST_ROOT) win.webContents.setBackgroundThrottling(true);
    if (!(await fsp.stat(r.file)).size) { recording = null; await fsp.unlink(r.file); throw new UserError('The recording is empty.'); }
    let target = SELFTEST_ROOT ? path.join(videoDir(), `${stampName()}.${r.ext}`) : null;
    while (!target) {
      const s = await dialog.showSaveDialog(win, { title: 'Save Recording', defaultPath: path.join(videoDir(), `${stampName()}.${r.ext}`),
        filters: [{ name: 'Video', extensions: [r.ext] }] });
      if (!s.canceled && s.filePath) { target = s.filePath; break; }
      const q = await dialog.showMessageBox(win, { type: 'question', message: 'Discard recording?', buttons: ['Save …', 'Discard'], defaultId: 0, cancelId: 0 });
      if (q.response === 1) { await fsp.unlink(r.file); recording = null; return null; }
    }
    moveFile(r.file, target);
    recording = null;
    return path.basename(target);
  },

  async list(a){
    if (isCalc(a.path)) return calc.call('list', { path: a.path });
    const dir = checked(a.path);
    const names = (await fsp.readdir(dir)).filter(visible);
    return (await Promise.all(names.map(n => entry(dir, n)))).filter(Boolean);
  },

  async mkdir(a){
    if (isCalc(a.parent)) return calc.call('mkdir', { parent: a.parent, name: validName(a.name) });
    const t = unique(checked(a.parent), validName(a.name));
    await fsp.mkdir(t);
    return ui(t);
  },

  async rename(a){
    if (isCalc(a.path)) return calc.call('rename', { path: a.path, name: validName(a.name) });
    const src = checked(a.path);
    if (isRoot(src)) throw new UserError('The working folder itself cannot be renamed here.');
    const name = validName(a.name), t = path.join(path.dirname(src), name);
    if (t === src) return ui(src);
    if (fs.existsSync(t) && t.toLowerCase() !== src.toLowerCase()) throw new UserError(`“${name}” already exists here.`);
    await fsp.rename(src, t);
    return ui(t);
  },

  async move(a){ return transfer(a.paths, a.dest, false); },
  async copy(a){ return transfer(a.paths, a.dest, true); },

  async trash(a){
    const onCalc = (a.paths || []).filter(isCalc);
    if (onCalc.length) {
      await calc.call('remove', { paths: onCalc });
      a = { ...a, paths: a.paths.filter(p => !isCalc(p)) };
      if (!a.paths.length) return true;
    }
    for (const p of needPaths(a)) {
      if (isRoot(p)) throw new UserError('The working folder itself cannot be deleted.');
      await shell.trashItem(p);
    }
    return true;
  },

  async open(a){
    if (isCalc(a.path)) {
      // Kopie in einen temporären Ordner laden und dort öffnen
      const file = await calc.call('read', { path: a.path });
      const dir = path.join(os.tmpdir(), 'Nspire-Datei-Manager', String(Date.now()));
      await fsp.mkdir(dir, { recursive: true });
      const t = path.join(dir, file.name);
      await fsp.writeFile(t, file.data);
      const err = await shell.openPath(t); if (err) throw new UserError(err);
      return true;
    }
    const err = await shell.openPath(checked(a.path)); if (err) throw new UserError(err); return true; },
  async reveal(a){ if (isCalc(a.path)) throw new UserError(`This action is available for files on the computer.`); shell.showItemInFolder(checked(a.path)); return true; },

  async importPanel(a){
    const dest = isCalc(a.dest) ? a.dest : checked(a.dest);
    const r = await dialog.showOpenDialog(win, { title: 'Import', buttonLabel: 'Import',
      properties: IS_MAC ? ['openFile', 'openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    return isCalc(dest) ? uploadPaths(r.filePaths, dest) : importPaths(r.filePaths, dest);
  },

  // Aus dem Finder/Explorer hineingezogene Dateien und Ordner
  async importPaths(a){ return isCalc(a.dest) ? uploadPaths(a.paths || [], a.dest) : importPaths(a.paths || [], checked(a.dest)); },

  async importData(a){
    if (isCalc(a.dest)) return calc.call('write', { dest: a.dest, name: validName(a.name), data: String(a.data || '') });
    const t = unique(checked(a.dest), validName(a.name));
    await fsp.writeFile(t, Buffer.from(String(a.data || ''), 'base64'));
    return ui(t);
  },

  async exportPanel(a){
    if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('No items selected.');
    const calcSrcs = a.paths.filter(isCalc);
    const srcs = a.paths.filter(p => !isCalc(p)).map(checked);
    const total = srcs.length + calcSrcs.length;
    const r = await dialog.showOpenDialog(win, { title: `Choose an export folder for ${total} ${total === 1 ? 'item' : 'items'}`, buttonLabel: 'Export',
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    for (const s of srcs) await copyAny(s, unique(r.filePaths[0], path.basename(s)));
    if (calcSrcs.length) await calc.call('download', { paths: calcSrcs, dir: r.filePaths[0] });
    return ui(r.filePaths[0]);
  }
};

/* ---------- Seitensortierer ---------- */
// Geöffnete Dokumente: Kennung → { path, data } mit den Bytes, so wie sie gelesen wurden
const docs = new Map();
const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const backupDir = () => SELFTEST_ROOT ? path.join(SELFTEST_ROOT, '.Sicherungen') : path.join(app.getPath('userData'), 'Sicherungen');
const docName = p => p.slice(p.lastIndexOf('/') + 1);
const BACKUPS_KEEP = 40;

async function readDoc(p){
  if (isCalc(p)) return Buffer.from((await calc.call('read', { path: p })).data);
  return fsp.readFile(checked(p));
}
function docView(token, p, data){
  let d;
  try { d = TNS.readDocument(data); }
  catch (e) { throw new UserError(`Could not sort “${docName(p)}”: ${e.message}`); }
  return { token, path: p, name: docName(p), size: data.length, onCalc: isCalc(p), problems: TNS.outline(d) };
}
// Vor jedem Speichern das Original sichern; nur die neuesten Sicherungen behalten
async function backup(p, data){
  const dir = backupDir();
  await fsp.mkdir(dir, { recursive: true });
  const stamp = new Date().toLocaleString('sv-SE').replace(/:/g, '.');
  const t = unique(dir, `${stamp} ${(isCalc(p) ? 'Calculator - ' : '') + docName(p)}`);
  await fsp.writeFile(t, data);
  const all = (await fsp.readdir(dir)).filter(n => n.toLowerCase().endsWith('.tns')).sort();
  for (const n of all.slice(0, Math.max(0, all.length - BACKUPS_KEEP))) await fsp.unlink(path.join(dir, n)).catch(() => {});
  return path.basename(t);
}
Object.assign(handlers, {
  async docOpen(a){
    if (typeof a.path !== 'string' || !/\.tns$/i.test(a.path)) throw new UserError('The page sorter opens TI-Nspire documents (.tns) only.');
    const data = await readDoc(a.path);
    const token = crypto.randomUUID();
    const view = docView(token, a.path, data);
    docs.set(token, { path: a.path, data });
    while (docs.size > 6) docs.delete(docs.keys().next().value);
    return view;
  },
  async docClose(a){ docs.delete(a.token); return true; },
  // plan: [{ name, pages: [[Problem, Seite], …] }, …] bezogen auf das geöffnete Dokument
  async docSave(a){
    const doc = docs.get(a.token);
    if (!doc) throw new UserError('The document is closed. Reopen it in the page sorter.');
    let out;
    try { out = TNS.rearrange(doc.data, a.plan); }
    catch (e) { throw new UserError('Could not save: ' + e.message); }
    const copy = !!a.asCopy, stem = docName(doc.path).replace(/\.tns$/i, '');
    if (!copy && !isCalc(doc.path) && !(await fsp.readFile(checked(doc.path))).equals(doc.data))
      throw new UserError(`“${docName(doc.path)}” changed. Reopen it in the page sorter.`);
    const backupName = copy ? null : await backup(doc.path, doc.data);
    let target;
    if (isCalc(doc.path)) {
      target = await calc.call('saveDoc', { path: doc.path, data: out, expectHash: sha1(doc.data), copyName: copy ? `${stem} (sorted).tns` : null });
    } else {
      const abs = checked(doc.path), dir = path.dirname(abs);
      const t = copy ? unique(dir, `${stem} (sorted).tns`) : abs;
      // Erst vollständig in eine Hilfsdatei schreiben, dann in einem Schritt ersetzen
      const tmp = path.join(dir, `.${path.basename(t)}.${process.pid}.speichern`);
      try { await fsp.writeFile(tmp, out); await fsp.rename(tmp, t); }
      catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; }
      target = ui(t);
    }
    // Danach gilt die gespeicherte Datei als geöffnet
    docs.delete(a.token);
    const token = crypto.randomUUID();
    docs.set(token, { path: target, data: out });
    return { ...docView(token, target, out), backup: backupName };
  },
  async docBackups(){ const dir = backupDir(); await fsp.mkdir(dir, { recursive: true }); const err = await shell.openPath(dir); if (err) throw new UserError(err); return true; }
});

async function importPaths(list, dest){
  const out = [];
  for (const p of list) {
    const src = path.resolve(String(p));
    if (same(src, dest) || inside(dest, src)) throw new UserError(`“${path.basename(src)}” cannot be copied into itself.`);
    const t = unique(dest, path.basename(src));
    await copyAny(src, t);
    out.push(ui(t));
  }
  return out;
}

const CODES = { ENOENT: 'The file or folder was not found.', EACCES: 'Permission denied.', EPERM: 'Permission denied.',
  EEXIST: 'An item with this name already exists.', EBUSY: 'Another program is using the file.', ENOTEMPTY: 'The folder is not empty.',
  ENOSPC: 'Not enough storage space.' };

ipcMain.handle('bridge', async (_e, cmd, args) => {
  const h = Object.prototype.hasOwnProperty.call(handlers, cmd) && handlers[cmd];
  if (!h) return { ok: false, error: 'Unknown command: ' + cmd };
  try { return { ok: true, value: await h(args || {}) }; }
  catch (e) { return { ok: false, code: e.code, error: CODES[e.code] || e.message }; }
});

/* ---------- Erscheinungsbild ---------- */
const THEMES = ['system', 'light', 'dark'];
const savedTheme = () => { const t = process.env.NSPIRE_SELFTEST_THEME || loadSettings().theme; return THEMES.includes(t) ? t : 'system'; };

/* ---------- Fenster & Menü ---------- */
function buildMenu(){
  if (!IS_MAC) { Menu.setApplicationMenu(null); return; }   // Windows: Menüleiste ist Teil der Oberfläche
  // Befehle führt die Oberfläche aus; hier stehen nur Name und Kürzel
  const send = (id, e) => { if (win && !win.isDestroyed()) win.webContents.send('menu', { id, key: !!(e && e.triggeredByAccelerator) }); };
  const cmd = (id, label, accelerator, extra) => ({ id, label, accelerator, click: (_i, _w, e) => send(id, e), ...extra });
  const radio = (id, label, checked) => cmd(id, label, undefined, { type: 'radio', checked });
  const sep = { type: 'separator' };
  const theme = savedTheme();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Nspire File Manager', submenu: [
      { role: 'about', label: 'About Nspire File Manager' }, sep,
      { role: 'hide', label: 'Hide Nspire File Manager' }, { role: 'hideOthers', label: 'Hide Others' }, { role: 'unhide', label: 'Show All' }, sep,
      { role: 'quit', label: 'Quit Nspire File Manager' } ] },
    { label: 'File', submenu: [
      cmd('newFolder', 'New Folder', 'Shift+Cmd+N'), cmd('open', 'Open'), cmd('sortPages', 'Sort Pages …', 'Cmd+P'), cmd('reveal', 'Show in Finder'), sep,
      cmd('docSave', 'Save', 'Cmd+S'), cmd('docSaveCopy', 'Save as Copy', 'Shift+Cmd+S'), cmd('docBackups', 'Show Backups'), sep,
      cmd('import', 'Import …', 'Cmd+I'), cmd('export', 'Export …', 'Cmd+E'), sep,
      cmd('rename', 'Rename'), cmd('duplicate', 'Duplicate', 'Cmd+D'), cmd('trash', 'Move to Trash', 'Cmd+Backspace'), sep,
      cmd('chooseRoot', 'Choose Working Folder …', 'Cmd+O') ] },
    { label: 'Edit', submenu: [
      cmd('undo', 'Undo', 'Cmd+Z'), cmd('redo', 'Redo', 'Shift+Cmd+Z'), sep,
      { role: 'cut', label: 'Cut' }, { role: 'copy', label: 'Copy' }, { role: 'paste', label: 'Paste' },
      cmd('selectAll', 'Select All', 'Cmd+A') ] },
    { label: 'View', submenu: [
      cmd('refresh', 'Refresh', 'Cmd+R'), sep,
      radio('sortName', 'Sort by Name', true), radio('sortType', 'Sort by Type', false),
      radio('sortSize', 'Sort by Size', false), radio('sortDate', 'Sort by Date Modified', false), sep,
      { label: 'Appearance', submenu: [
        radio('themeAuto', 'System', theme === 'system'), radio('themeLight', 'Light', theme === 'light'), radio('themeDark', 'Dark', theme === 'dark') ] },
      sep, cmd('back', 'Back', 'Cmd+['), cmd('up', 'Parent Folder', 'Cmd+Up') ] },
    { label: 'Calculator', submenu: [
      cmd('control', 'Control Calculator', 'Cmd+T'), cmd('calcOpen', 'Open Calculator'), cmd('calcInfo', 'Calculator Information …'), sep,
      cmd('calcReconnect', 'Reconnect') ] },
    { label: 'Window', role: 'window', submenu: [
      { role: 'minimize', label: 'Minimize' }, { role: 'zoom', label: 'Zoom' }, { role: 'togglefullscreen', label: 'Toggle Full Screen' }, sep,
      { role: 'close', label: 'Close' } ] },
    { label: 'Help', role: 'help', submenu: [ cmd('shortcuts', 'Keyboard Shortcuts'), cmd('checkUpdates', 'Check for Updates …') ] }
  ]));
}
// Ausgegraute Einträge und Sortier-Häkchen an die Oberfläche angleichen
function menuState({ off, sort }){
  const menu = Menu.getApplicationMenu();
  if (!menu) return false;
  const walk = items => { for (const it of items) { if (it.submenu) walk(it.submenu.items); if (it.id && Array.isArray(off)) it.enabled = !off.includes(it.id); } };
  walk(menu.items);
  const s = typeof sort === 'string' && menu.getMenuItemById(sort);
  if (s) s.checked = true;
  return true;
}

function createWindow(){
  const b = loadSettings().bounds || {};
  win = new BrowserWindow({
    width: b.width || 1120, height: b.height || 720, x: b.x, y: b.y, minWidth: 780, minHeight: 460,
    title: 'Nspire File Manager', show: false,
    // macOS: Titelleiste in der Oberfläche und das durchscheinende Fenstermaterial des Systems
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 22, y: 22 }, vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000' }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#262628' : '#ececef' }),
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      // Im Selbsttest läuft das Fenster oft verdeckt – dann Zeitgeber nicht drosseln
      backgroundThrottling: !SELFTEST_ROOT }
  });
  win.webContents.on('will-navigate', e => e.preventDefault());           // hineingezogene Dateien nicht „öffnen“
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => win.show());
  win.on('close', () => { if (!SELFTEST_ROOT) saveSettings({ bounds: win.getBounds() }); });
  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  if (SELFTEST_ROOT) {
    win.webContents.once('did-finish-load', async () => {
      try { console.log('SELFTEST OK', await win.webContents.executeJavaScript(`(async () => { ${process.env.NSPIRE_SELFTEST_JS || "return 'ok'"} })()`)); }
      catch (e) { console.log('SELFTEST FAIL', e.message); }
      if (process.env.NSPIRE_SELFTEST_SHOT) {
        try { fs.writeFileSync(process.env.NSPIRE_SELFTEST_SHOT, (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('SHOT FAIL', e.message); }
      }
      await calc.stop();
      app.exit(0);
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.setAboutPanelOptions({ applicationName: 'Nspire File Manager', copyright: 'Manage TI-Nspire documents' });
  app.whenReady().then(() => {
    nativeTheme.themeSource = savedTheme();
    buildMenu(); createWindow();
    if (!SELFTEST_ROOT || process.env.NSPIRE_SELFTEST_CALC) calc.start();
  });
  // Erst den Rechner freigeben, dann beenden
  let released = false;
  app.on('before-quit', e => {
    rescueRecording();
    if (released) return;
    e.preventDefault();
    calc.stop().then(() => { released = true; app.quit(); });
  });
  app.on('window-all-closed', () => app.quit());
}
