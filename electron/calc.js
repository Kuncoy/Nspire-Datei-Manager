// Verwaltung der Rechner-Verbindung und Dateiübertragung Computer ⇄ Rechner.
// Pfade auf dem Rechner heißen in der Oberfläche „nspire:/Ordner/Datei.tns“, der Rechner selbst „nspire:“.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Calculator, NspireError, VID, decodeScreen, wait } = require('./nspire');
const { textToStrokes, checkStroke } = require('./keys');

const CALC = 'nspire:';
const RESET_CODES = new Set(['GONE', 'USB', 'TIMEOUT', 'NO_ACK', 'NO_HANDSHAKE', 'BAD_PACKET']);
// Reihenfolge, wenn mehrere Vorgänge warten: Tasten vor Dateien vor Bildschirm
const PRIO = { KEYS: 0, FILES: 1, SCREEN: 2 };
const KEY_PAUSE = 25;                       // Pause zwischen zwei Tasten, damit der Rechner mitkommt
const CHUNK = 6;                            // so viele Tasten am Stück, danach darf ein Bild dazwischen
// Der Rechner darf beschäftigt sein (rechnen, Dokument öffnen) – erst nach dieser Zeit gilt er als hängend.
// Abziehen wird unabhängig davon sofort über das USB-Ereignis erkannt.
const BUSY_LIMIT = 30000;

const isCalc = p => typeof p === 'string' && p.startsWith(CALC);
function cpath(p){
  let s = p.slice(CALC.length) || '/';
  if (!s.startsWith('/')) s = '/' + s;
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  if (s.split('/').some(x => x === '.' || x === '..')) throw new NspireError('Invalid path.');
  return s;
}
const cui = s => s === '/' ? CALC : CALC + s;
const cjoin = (d, n) => d === '/' ? '/' + n : d + '/' + n;
const cparent = s => s.slice(0, s.lastIndexOf('/')) || '/';
const cbase = s => s.slice(s.lastIndexOf('/') + 1);
const localName = n => n.replace(/[\\/:*?"<>|]/g, '_');          // Windows verträgt nicht alle Zeichen
const visible = n => !n.startsWith('.') && !['desktop.ini', 'thumbs.db'].includes(n.toLowerCase());

// Die USB-Verbindung wird nur während eines Vorgangs gehalten und danach freigegeben, damit der Rechner nie
// dauerhaft belegt ist (z. B. für die TI-Nspire-Software). Anstecken/Abziehen wird über USB-Ereignisse erkannt.
const IDLE_MS = 8000;
const TI_POLL_MS = 4500;
const TI_OPEN = 'Quit TI-Nspire Student Software completely. The app will then retry the connection automatically.';

// Läuft die TI-Nspire-Software? Dann den Rechner nicht anfassen: das Öffnen über libusb könnte sie stören.
// Gesucht wird nur der Programmname bzw. das Mac-Programmpaket („TI-Nspire … .app“, die Datei darin heißt
// „JavaAppLauncher“) – nicht irgendein Ordner im Pfad, der zufällig „TI-nspire“ im Namen hat.
const isTiProcess = name => /(^|\/)TI-Nspire[^/]*(\.app\/Contents\/.*)?$/i.test(name.trim());
function tiRunning(){
  const win = process.platform === 'win32';
  const cmd = win ? ['tasklist', ['/fo', 'csv', '/nh']] : ['ps', ['-axo', 'comm=']];
  return new Promise(res => {
    try {
      require('child_process').execFile(cmd[0], cmd[1], { timeout: 4000, windowsHide: true, maxBuffer: 8 << 20 },
        (e, out) => res(!e && String(out).split(/\r?\n/).some(l => isTiProcess(win ? l.split('","')[0].replace(/^"/, '') : l))));
    } catch { res(false); }
  });
}

class CalcManager {
  constructor(onChange){
    this.onChange = onChange;
    this.state = 'none'; this.message = ''; this.info = null;
    this.c = null; this.retryAt = 0; this.busy = 0;
    this.jobs = []; this.jobNo = 0; this.pumping = false;
    this.epoch = 0;                         // zählt bei jedem Verbindungsverlust hoch – alte Tasten verfallen
    this.typing = null; this.tiChecked = 0; this.tiPolled = -Infinity;
  }
  start(ms = 1500){
    try {                                    // Sofort reagieren, wenn ein USB-Gerät an- oder abgesteckt wird
      const { usb } = require('usb');
      this.usb = usb;
      this.onAttach = () => { if (this.state !== 'ready') this.retryAt = 0; setTimeout(() => this.poll(), 400); };
      this.onDetach = dev => {
        // Rechner abgezogen: sofort schließen, auch wenn er gleich wieder angesteckt wird
        if (dev && dev.deviceDescriptor && dev.deviceDescriptor.idVendor === VID) {
          console.error('[calculator] disconnected (USB event)');
          this.drop(); this.retryAt = 0; this.set({ state: 'none', info: null, message: '' });
        }
        setTimeout(() => this.poll(), 50);
      };
      usb.on('attach', this.onAttach); usb.on('detach', this.onDetach);
      usb.unrefHotplugEvents();
    } catch {}
    this.poll(); this.timer = setInterval(() => this.poll(), ms);
  }
  stop(){
    clearInterval(this.timer);
    if (this.usb) { try { this.usb.off('attach', this.onAttach); this.usb.off('detach', this.onDetach); } catch {} }
    return this.letGo();
  }
  status(){
    return { state: this.state, message: this.message, info: this.info,
      root: this.state === 'ready' ? { path: CALC, name: (this.info && this.info.name) || 'TI-Nspire' } : null };
  }
  set(patch){
    const before = JSON.stringify(this.status());
    if (this.state === 'ready' && patch.state && patch.state !== 'ready') { this.epoch++; this.typing = null; }
    Object.assign(this, patch);
    const now = this.status();
    if (JSON.stringify(now) !== before) { try { this.onChange(now); } catch {} }
  }
  drop(){ clearTimeout(this.idleTimer); if (this.c) { try { this.closing = this.c.close(); } catch {} } this.c = null; }
  // Geordnet freigeben, solange die Verbindung noch lebt: erst die Tasten-Verbindung schließen, dann den Anschluss
  letGo(){
    clearTimeout(this.idleTimer);
    const c = this.c;
    if (!c) return Promise.resolve();
    this.c = null;
    const limit = new Promise(r => setTimeout(r, 1500).unref?.());
    return (this.closing = Promise.race([c.closeKeys().catch(() => {}), limit]).then(() => c.close()).catch(() => {}));
  }
  armIdle(){ clearTimeout(this.idleTimer); if (this.c && !this.busy) this.idleTimer = setTimeout(() => { if (!this.busy) this.letGo(); }, IDLE_MS); }

  async connect(){
    await this.closing;                      // erst fertig freigeben, dann neu öffnen
    if (await tiRunning()) throw new NspireError(TI_OPEN, 'TI_OPEN');
    const f = Calculator.find();
    if (!f) throw new NspireError('The calculator was disconnected.', 'GONE');
    const c = new Calculator(f.dev);
    try { await c.open(); } catch (e) { await c.close().catch(() => {}); throw e; }
    return c;
  }

  // USB nach einer Belegung erneut prüfen. Treiberfehler erfordern ein neues Anstecken oder „Neu verbinden“.
  fail(e){
    if (e.code === 'TI_OPEN') this.letGo();
    else this.drop();
    const wait = e.code === 'TI_OPEN' ? 0 : e.code === 'DRIVER' ? Infinity : 8000;
    this.retryAt = Date.now() + wait;
    this.set({ state: 'error', info: null, message: e.message });
  }

  async poll(){
    if (this.polling) return;
    this.polling = true;
    try {
      let f = null;
      try { f = Calculator.find(); } catch {}
      if (!f) {                              // abgezogen: offene Verbindung sofort schließen (laufende Vorgänge brechen ab)
        this.retryAt = 0;
        if (this.state === 'ready') console.error('[calculator] no longer detected by USB');
        if (this.state !== 'none' || this.c) { this.drop(); this.set({ state: 'none', info: null, message: '' }); }
        return;
      }
      if (this.state === 'ready') {
        // TI-Software wurde geöffnet → Rechner freigeben, sobald nichts mehr läuft
        if (!this.busy && Date.now() - this.tiPolled >= TI_POLL_MS) {
          this.tiPolled = Date.now();
          if (await tiRunning() && this.state === 'ready' && !this.busy) this.fail(new NspireError(TI_OPEN, 'TI_OPEN'));
        }
        return;
      }
      if (Date.now() < this.retryAt) return;
      if (f.model !== 'cx2') {
        this.retryAt = Infinity;
        return this.set({ state: 'error', message: 'This model is unsupported. Connect a TI-Nspire CX II series calculator.' });
      }
      if (this.state !== 'error') this.set({ state: 'connecting', message: '' });
      this.busy++;
      try {
        const c = await this.connect();
        this.c = c;
        const info = await c.info();
        this.set({ state: 'ready', info, message: '' });
      } catch (e) {
        this.fail(e instanceof NspireError ? e : new NspireError(e.message, 'USB'));
      } finally { this.busy--; this.armIdle(); }
    } finally { this.polling = false; }
  }

  reconnect(){ this.drop(); this.retryAt = 0; this.set({ state: 'none', info: null, message: '' }); return this.poll(); }

  // Führt Rechner-Vorgänge einzeln aus (nach Vorrang); verbindet bei Bedarf und gibt den Rechner danach wieder frei.
  // timeout: Vorgang abbrechen, wenn er so lange hängt · epoch: verfällt, falls inzwischen die Verbindung weg war
  run(fn, { prio = PRIO.FILES, timeout = 0, epoch } = {}){
    return new Promise((resolve, reject) => {
      this.jobs.push({ fn, prio, timeout, epoch, resolve, reject, no: this.jobNo++ });
      this.pump();
    });
  }

  async pump(){
    if (this.pumping) return;
    this.pumping = true;
    while (this.jobs.length) {
      let best = 0;
      for (let i = 1; i < this.jobs.length; i++) {
        const a = this.jobs[i], b = this.jobs[best];
        if (a.prio < b.prio || (a.prio === b.prio && a.no < b.no)) best = i;
      }
      const [job] = this.jobs.splice(best, 1);
      try { job.resolve(await this.exec(job)); } catch (e) { job.reject(e); }
    }
    this.pumping = false;
  }

  async exec({ fn, timeout, epoch, prio }){
    if (epoch !== undefined && epoch !== this.epoch) throw new NspireError('Cancelled because the connection was interrupted.', 'CANCELLED');
    if (this.state !== 'ready') throw new NspireError('No calculator connected.', 'NOT_READY');
    this.busy++; clearTimeout(this.idleTimer);
    let timer, hung = false;
    try {
      // Auch bei offener Verbindung ab und zu prüfen, ob inzwischen die TI-Software gestartet wurde
      if (this.c && Date.now() - this.tiChecked > 3000) { this.tiChecked = Date.now(); if (await tiRunning()) throw new NspireError(TI_OPEN, 'TI_OPEN'); }
      if (!this.c) { this.c = await this.connect(); this.tiChecked = Date.now(); }
      const c = this.c;
      if (timeout) timer = setTimeout(() => { hung = true; c.close(); }, timeout);
      return await fn(c);
    } catch (e) {
      if (hung) e = new NspireError('The calculator stopped responding.', 'TIMEOUT');
      if (RESET_CODES.has(e.code)) console.error('[calculator]', ['Keys', 'Files', 'Screen'][prio] + ':', e.code, e.message);
      if (e instanceof NspireError && ['TI_OPEN', 'BUSY', 'DRIVER'].includes(e.code)) this.fail(e);
      else if (e instanceof NspireError && RESET_CODES.has(e.code)) {
        this.drop(); this.set({ state: 'none', info: null, message: '' });
        setTimeout(() => this.poll(), 500);
      }
      throw e;
    } finally { clearTimeout(timer); this.busy--; this.armIdle(); }
  }

  // Sofort freigeben (Steuern-Ansicht geschlossen oder Fenster ausgeblendet), sobald nichts mehr läuft
  release(){ if (!this.busy && !this.jobs.length) this.letGo(); }

  /* ---------- Bildschirm & Tasten ---------- */
  // since: Kennung des zuletzt gezeigten Bildes – ist es unverändert, wird nichts übertragen
  async screen(since){
    const s = await this.run(c => c.screen(), { prio: PRIO.SCREEN, timeout: BUSY_LIMIT });
    const hash = crypto.createHash('sha1').update(s.rle).digest('base64');
    if (hash === since) return { hash, unchanged: true };
    return { hash, width: s.width, height: s.height, pixels: decodeScreen(s) };
  }

  // Einzelne Tasten (direktes Tippen). Wird nie wiederholt, damit nichts doppelt ankommt.
  keys(list){
    if (this.typing) return Promise.reject(new NspireError('A formula is being typed.', 'BUSY_TYPING'));
    const strokes = list.slice(0, 50).map(checkStroke);
    return this.run(async c => { for (const k of strokes) { await c.sendKey(k); await wait(KEY_PAUSE); } return strokes.length; },
      { prio: PRIO.KEYS, timeout: BUSY_LIMIT, epoch: this.epoch });
  }

  // Ganzen Text tippen. Prüft zuerst alle Zeichen; bricht bei Verbindungsverlust oder „Stopp“ ab.
  async type(text, opts, onProgress = () => {}){
    const { strokes, bad } = textToStrokes(text, opts);
    if (bad.length) throw new NspireError('The calculator cannot type these characters: ' + bad.join(' '), 'BAD_CHARS');
    if (strokes.length > 4000) throw new NspireError('The text is too long. Use up to about 4,000 characters.', 'TOO_LONG');
    if (this.typing) throw new NspireError('Typing is already in progress.', 'BUSY_TYPING');
    const job = this.typing = { stop: false }, epoch = this.epoch;
    let done = 0;
    try {
      while (done < strokes.length && !job.stop) {
        await this.run(async c => {
          for (let i = 0; i < CHUNK && done < strokes.length && !job.stop; i++) {
            await c.sendKey(strokes[done]); done++;
            await wait(strokes[done - 1] === 'ENTER' ? 250 : KEY_PAUSE);   // nach Enter rechnet der Rechner
          }
        }, { prio: PRIO.KEYS, timeout: BUSY_LIMIT, epoch });
        onProgress({ done, total: strokes.length });
        await wait(1);
      }
    } catch (e) {
      throw new NspireError(`Stopped after ${done} of ${strokes.length} keystrokes: ${e.message}`, e.code);
    } finally { if (this.typing === job) this.typing = null; }
    return { done, total: strokes.length, stopped: done < strokes.length };
  }
  stopTyping(){ if (this.typing) this.typing.stop = true; }

  async refreshInfo(){ const info = await this.run(c => c.info()); this.set({ info }); return info; }
}

/* ---------- Dateioperationen auf dem Rechner ---------- */
async function stat(c, s){
  if (s === '/') return { dir: true, size: 0 };
  const a = await c.attr(s);
  if (!a) throw new NspireError(`“${cbase(s)}” was not found on the calculator.`, 'NOT_FOUND');
  return a;
}

async function uniqueName(c, dir, name){
  const names = new Set((await c.list(dir)).map(i => i.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return cjoin(dir, name);
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) { const n = `${stem} (${i})${ext}`; if (!names.has(n.toLowerCase())) return cjoin(dir, n); }
}

async function copyTree(c, s, t, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (!isDir) {
    // Der Rechner lehnt das interne Kopieren größerer Dateien ab → dann über den Computer kopieren
    try { return await c.copy(s, t); }
    catch (e) { if (e.code !== 'FAILED') throw e; return c.writeFile(t, await c.readFile(s)); }
  }
  await c.mkdir(t);
  for (const i of await c.list(s)) await copyTree(c, cjoin(s, i.name), cjoin(t, i.name), i.dir);
}

async function deleteTree(c, s, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (!isDir) return c.remove(s);
  for (const i of await c.list(s)) await deleteTree(c, cjoin(s, i.name), i.dir);
  await c.rmdir(s);
}

async function upload(c, local, t){
  const st = await fsp.stat(local);
  if (st.isDirectory()) {
    await c.mkdir(t);
    for (const n of (await fsp.readdir(local)).filter(visible)) await upload(c, path.join(local, n), cjoin(t, n));
  } else await c.writeFile(t, await fsp.readFile(local));
}

async function download(c, s, local, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (isDir) {
    await fsp.mkdir(local);
    for (const i of await c.list(s)) await download(c, cjoin(s, i.name), path.join(local, localName(i.name)), i.dir);
  } else await fsp.writeFile(local, await c.readFile(s), { flag: 'wx' });
}

async function list(m, uiPath){
  const s = cpath(uiPath);
  const items = await m.run(c => c.list(s));
  return items.map(i => ({ name: i.name, path: cui(cjoin(s, i.name)), dir: i.dir, size: i.dir ? 0 : i.size,
    mtime: i.date > 1e9 ? i.date * 1000 : 0, count: null, hasSub: i.dir }));
}

module.exports = { isTiProcess, PRIO, CALC, CalcManager, NspireError, isCalc, cpath, cui, cjoin, cparent, cbase, localName,
  stat, uniqueName, copyTree, deleteTree, upload, download, list };
