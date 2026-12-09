// USB-Verbindung zum TI-Nspire CX II (NavNet über NavNet SE).
//
// JavaScript-Portierung des Protokolls aus libnspire von Fabian Vogt und Mitwirkenden
// (https://github.com/Vogtinator/libnspire), lizenziert unter GPL-3.0-or-later.
// Diese Datei steht ebenfalls unter GPL-3.0-or-later.
'use strict';
const { findByIds } = require('usb');
const { KEYS } = require('./keys');

const VID = 0x0451, PID_CX2 = 0xE022, PID_CX = 0xE012;
const NNSE_HDR = 12, NNSE_MAX = NNSE_HDR + 1472, NAV_HDR = 16, NAV_MAX_DATA = 1440;
// Lesepuffer als Vielfaches der USB-Paketgröße (512): sonst kann libusb unter Windows einen Überlauf melden
const RX_LEN = 1536;
const HANDSHAKE_MS = 5000;
const WIN_HANDSHAKE_MS = 10000;
const ADDR_ALL = 0xFF, ADDR_ME = 0xFE, ADDR_CALC = 0x01, ACK = 0x80;
const SVC = { ADDR: 0x01, TIME: 0x02, STREAM: 0x04, UNKNOWN: 0x08 };
const SID_FILE = 0x4060, SID_INFO = 0x4020, SID_DISCONNECT = 0x40DE;
const SID_SCREEN = 0x4024, SID_KEYS = 0x4042;

class NspireError extends Error { constructor(msg, code){ super(msg); this.code = code; } }

/* ---------- Prüfsummen ---------- */
function onesSum(buf){                       // NNSE: 16-Bit-Summe mit Übertrag
  let acc = 0;
  for (let i = 0; i + 1 < buf.length; i += 2) acc += (buf[i] << 8) | buf[i + 1];
  if (buf.length & 1) acc += buf[buf.length - 1] << 8;
  while (acc >>> 16) acc = (acc >>> 16) + (acc & 0xFFFF);
  return acc;
}
function navDataChecksum(data){              // NavNet: CRC-artige Datenprüfsumme
  let c = 0;
  for (const b of data) {
    const t1 = ((b << 8) | (c >>> 8)) & 0xFFFF;
    c &= 0xFF;
    const t2 = ((((c & 0xF) << 4) ^ c) << 8) & 0xFFFF;
    const t3 = t2 >>> 5;
    c = ((t3 >>> 7) ^ t1 ^ t2 ^ t3) & 0xFFFF;
  }
  return c;
}

/* ---------- Datenformate ---------- */
const u16 = v => Buffer.from([(v >>> 8) & 0xFF, v & 0xFF]);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
function padStr(s){                          // „s“: mit Nullen auf mindestens 9 Bytes aufgefüllt
  const b = Buffer.from(s, 'utf8');
  if (b.includes(0)) throw new NspireError('Invalid name.');
  return Buffer.concat([b, Buffer.alloc(Math.max(8 - b.length, 0) + 1)]);
}
const zstr = s => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.alloc(1)]);    // „S“
function readPadStr(buf, off){
  let z = buf.indexOf(0, off); if (z < 0) z = buf.length;
  const n = z - off;
  return { str: buf.toString('utf8', off, z), next: off + Math.max(n, 8) + 1 };
}
function readZStr(buf, off){ let z = buf.indexOf(0, off); if (z < 0) z = buf.length; return { str: buf.toString('utf8', off, z), next: z + 1 }; }

const wait = ms => new Promise(r => setTimeout(r, ms));
const DEBUG = !!process.env.NSPIRE_DEBUG;
const dbg = (...a) => { if (DEBUG) console.error('[nspire]', ...a); };

class Calculator {
  constructor(dev){
    this.dev = dev;
    this.nnseSeq = 0;
    this.ready = false;               // NNSE-Handshake fertig
    this.pending = [];                // Stream-Daten, die vor einem ACK ankamen
    this.rx = Buffer.alloc(0);        // Empfangene Bytes, die schon zum nächsten Paket gehören
    this.seen = [];                   // Zuletzt empfangene Stream-Nummern (gegen doppelt gesendete Pakete)
    this.hostAddr = 0x6400; this.devAddr = 0x6401;
    this.hostSid = 0x4003; this.devSid = 0x4003;
    this.keySid = 0;                    // offene Verbindung zum Tasten-Dienst (0 = keine)
    this.lock = Promise.resolve();
    this.closed = false;
    this.inflight = new Set();          // Abbruch-Funktionen laufender USB-Übertragungen
  }

  static find(){
    const d = findByIds(VID, PID_CX2);
    if (d) return { dev: d, model: 'cx2' };
    const old = findByIds(VID, PID_CX);
    return old ? { dev: old, model: 'cx' } : null;
  }

  /* ---------- USB ---------- */
  async open(){
    const d = this.dev;
    try { d.open(); }
    catch (e) { throw usbError(e); }
    const iface = d.interface(0);
    try { if (process.platform === 'linux' && iface.isKernelDriverActive()) iface.detachKernelDriver(); } catch {}
    try { iface.claim(); } catch (e) { try { d.close(); } catch {} throw usbError(e); }
    this.iface = iface;

    // Der Rechner merkt sich eine sauber beendete Verbindung und meldet sich danach nicht von selbst neu an.
    // SET_INTERFACE versucht, den Handshake neu zu starten. WinUSB kann den USB-Port nicht zurücksetzen.
    // Am Mac und unter Linux bleibt der USB-Reset als Rückfall verfügbar.
    await this.restartSession(process.platform === 'win32' ? WIN_HANDSHAKE_MS : HANDSHAKE_MS);
    if (!this.ready) {
      if (process.platform === 'win32') {
        throw new NspireError('The calculator is not responding over USB. Turn it on and reconnect the cable if needed.', 'NO_HANDSHAKE');
      }
      dbg('no handshake after SET_INTERFACE; resetting USB');
      try { await new Promise((res, rej) => d.reset(e => e ? rej(e) : res())); } catch {}
      await this.restartSession();
      if (!this.ready) await this.assureReady();
    }

    // NavNet-Adresse anfordern (wie libnspire nspire_init)
    await this.dataWrite(Buffer.from([0x64, 0x01, 0xFF, 0x00]));
    this.hostSid = 0x8000;
  }

  async restartSession(timeout = HANDSHAKE_MS){
    try { await new Promise((res, rej) => this.iface.setAltSetting(0, e => e ? rej(e) : res())); }
    catch (e) { dbg('SET_INTERFACE failed', e.message); }
    this.inEp = this.iface.endpoints.find(e => e.direction === 'in');
    this.outEp = this.iface.endpoints.find(e => e.direction === 'out');
    if (!this.inEp || !this.outEp) throw new NspireError('The calculator did not report compatible USB endpoints.');
    this.rx = Buffer.alloc(0);
    const end = Date.now() + timeout;
    while (!this.ready) {
      const remaining = end - Date.now();
      if (remaining <= 0) break;
      const m = await this.readNNSE(Math.min(1000, remaining));
      if (m) await this.handle(m);
    }
  }

  // Liefert ein Versprechen, das erfüllt ist, wenn der Anschluss wirklich zu ist. Erst dann darf neu geöffnet werden:
  // libusb liefert für denselben Rechner dasselbe Geräte-Objekt, ein verspätetes Schließen träfe die neue Verbindung.
  close(){
    if (this.closed) return this.shut;
    this.closed = true;
    // Laufende Übertragungen sofort abbrechen, damit nichts hängen bleibt (z. B. wenn das Kabel gezogen wurde)
    for (const rej of this.inflight) rej(gone());
    this.inflight.clear();
    return (this.shut = new Promise(resolve => {
      let done = false, limit = null;
      const finish = () => { if (done) return; done = true; clearTimeout(limit); try { this.dev.close(); } catch {} resolve(); };
      limit = setTimeout(finish, 1500);
      try { if (this.iface) this.iface.release(true, finish); else finish(); } catch { finish(); }
    }));
  }

  // Jede USB-Übertragung bekommt zusätzlich eine eigene Zeitgrenze: kommt von libusb keine Antwort
  // (z. B. nach dem Abziehen), wird sie trotzdem beendet.
  xfer(start, timeout){
    if (this.closed) return Promise.reject(gone());
    return new Promise((res, rej) => {
      let done = false;
      const fin = (f, v) => { if (done) return; done = true; clearTimeout(t); this.inflight.delete(fail); f(v); };
      const fail = e => fin(rej, e);
      const t = setTimeout(() => fail(new NspireError('The calculator stopped responding.', 'USB')), timeout + 2000);
      this.inflight.add(fail);
      try { start((e, d) => e ? fail(e) : fin(res, d)); } catch (e) { fail(e); }
    });
  }
  xferIn(len, timeout){
    return this.xfer(cb => { this.inEp.timeout = timeout; this.inEp.transfer(len, cb); }, timeout);
  }
  xferOut(buf){
    return this.xfer(cb => { this.outEp.timeout = 2000; this.outEp.transfer(buf, cb); }, 2000).catch(e => { throw usbError(e); });
  }

  /* ---------- NavNet SE (Hülle des CX II) ---------- */
  // Liest ein NNSE-Paket. Eine USB-Übertragung kann mehrere Pakete enthalten (wenn eines genau ein
  // Vielfaches von 512 Bytes lang ist) – überzählige Bytes bleiben in this.rx für das nächste Paket.
  async readNNSE(timeout){
    try {
      while (this.rx.length < NNSE_HDR) this.rx = Buffer.concat([this.rx, await this.xferIn(RX_LEN, this.rx.length ? 1000 : timeout)]);
      const total = this.rx.readUInt16BE(6);
      if (total < NNSE_HDR || total > NNSE_MAX) { dbg('bad length', total); this.rx = Buffer.alloc(0); return null; }
      while (this.rx.length < total) this.rx = Buffer.concat([this.rx, await this.xferIn(RX_LEN, 1000)]);
    } catch (e) {
      if (!isTimeout(e)) throw usbError(e);
      if (this.rx.length) { dbg('timeout with partial packet', this.rx.length); this.rx = Buffer.alloc(0); }
      return null;
    }
    const total = this.rx.readUInt16BE(6);
    const buf = Buffer.from(this.rx.subarray(0, total));
    // Der Rechner hängt manchmal Füllbytes an. Rest nur behalten, wenn er wie der Anfang eines weiteren Pakets aussieht.
    const rest = this.rx.subarray(total);
    const looksLikePacket = rest.length >= NNSE_HDR && (rest[3] === ADDR_ME || rest[3] === ADDR_ALL)
      && rest.readUInt16BE(6) >= NNSE_HDR && rest.readUInt16BE(6) <= NNSE_MAX;
    this.rx = looksLikePacket ? Buffer.from(rest) : Buffer.alloc(0);
    if (onesSum(buf) !== 0xFFFF) { dbg('bad checksum'); return null; }
    dbg('IN ', 'svc=' + buf[1].toString(16), 'len=' + total, 'seq=' + buf.readUInt16BE(8), this.rx.length ? 'rest=' + this.rx.length : '');
    return { misc: buf[0], service: buf[1], src: buf[2], dest: buf[3], unknown: buf[4], reqAck: buf[5],
      seqno: buf.readUInt16BE(8), data: buf.subarray(NNSE_HDR), length: total };
  }

  async writeNNSE(h, data = Buffer.alloc(0)){
    const b = Buffer.alloc(NNSE_HDR + data.length);
    b[0] = h.misc || 0; b[1] = h.service; b[2] = h.src ?? ADDR_ME; b[3] = h.dest ?? ADDR_CALC;
    b[4] = h.unknown || 0; b[5] = h.reqAck || 0;
    b.writeUInt16BE(b.length, 6);
    b.writeUInt16BE((h.seqno ?? this.nextSeq()) & 0xFFFF, 8);
    data.copy(b, NNSE_HDR);
    b.writeUInt16BE(onesSum(b) ^ 0xFFFF, 10);
    dbg('OUT', 'svc=' + b[1].toString(16), 'len=' + b.length, 'seq=' + b.readUInt16BE(8), 'ack=' + b[5]);
    await this.xferOut(b);
    return b.readUInt16BE(8);
  }
  nextSeq(){ return this.nnseSeq++ & 0xFFFF; }

  // Beantwortet Verwaltungs-Pakete des Rechners; gibt Stream-Daten zurück
  async handle(m){
    if (m.dest !== ADDR_ME && m.dest !== ADDR_ALL) return null;
    if (m.service & ACK) return null;
    if (m.reqAck & 1) {
      await this.writeNNSE({ misc: m.misc, service: m.service | ACK, src: m.dest, dest: m.src, unknown: m.unknown,
        reqAck: m.reqAck & ~1, seqno: m.seqno });
    }
    switch (m.service & ~ACK) {
      case SVC.ADDR:
        if (m.data[0] !== 0) return null;
        // Zweimal senden: der Rechner ignoriert manchmal das erste Paket
        await this.writeNNSE({ service: m.service }, Buffer.from([0x80]));
        await this.writeNNSE({ service: m.service }, Buffer.from([0x80]));
        return null;
      case SVC.TIME: {
        if (m.data[0] !== 0) return null;
        const t = Buffer.alloc(17); t[0] = 0x80; t.writeUInt32BE(Math.floor(Date.now() / 1000) >>> 0, 1);
        await this.writeNNSE({ service: m.service }, t);
        this.ready = true;
        return null;
      }
      case SVC.UNKNOWN:
        if (m.length !== NNSE_HDR + 1 || m.data[0] !== 0x01) return null;
        await this.writeNNSE({ service: m.service }, Buffer.from([0x81, 0x03]));
        return null;
      case SVC.STREAM:
        // Kam unsere Bestätigung zu spät, sendet der Rechner das Paket noch einmal (reqAck 0x09) – nur bestätigen, nicht nochmal verarbeiten
        if (this.seen.includes(m.seqno)) { dbg('duplicate stream packet', m.seqno); return null; }
        this.seen.push(m.seqno); if (this.seen.length > 32) this.seen.shift();
        return Buffer.from(m.data);
      default:
        return null;
    }
  }

  async assureReady(){
    for (let i = 0; i < 20 && !this.ready; i++) {
      const m = await this.readNNSE(3000);
      if (m) await this.handle(m);
    }
    if (!this.ready) throw new NspireError('The calculator is not responding. Make sure it is on and unlocked.', 'NO_HANDSHAKE');
  }



  async sendStream(payload){
    await this.assureReady();
    const seq = this.nextSeq();
    // Bis zu 3 Versuche; ein erneuter Versuch wird mit reqAck = 0x09 („nicht der erste Versuch“) markiert
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.writeNNSE({ service: SVC.STREAM, reqAck: attempt ? 0x09 : 0x01, seqno: seq }, payload);
      for (let i = 0, idle = 0; i < 20 && idle < 2; i++) {
        const m = await this.readNNSE(3000);
        if (!m) { idle++; continue; }
        if (m.dest === ADDR_ME && m.service === (SVC.STREAM | ACK) && m.seqno === seq) return;
        const data = await this.handle(m);
        if (data) this.pending.push(data);
      }
      dbg('no ack for seq', seq, 'attempt', attempt);
    }
    throw new NspireError('The calculator did not acknowledge the data.', 'NO_ACK');
  }

  async recvStream(){
    if (this.pending.length) return this.pending.shift();
    await this.assureReady();
    for (let i = 0; i < 10; i++) {
      const m = await this.readNNSE(8000);
      if (!m) continue;
      const data = await this.handle(m);
      if (data) return data;
    }
    throw new NspireError('Timed out waiting for the calculator.', 'TIMEOUT');
  }

  /* ---------- NavNet ---------- */
  buildNav({ srcSid, dstSid, data, ack = 0, seq = 0 }){
    let size, full;
    if (data.length < 0xFF) { size = data.length; full = data; }
    else if (data.length <= NAV_MAX_DATA) { size = 0xFF; full = Buffer.concat([u32(data.length), data]); }
    else throw new NspireError('Data packet is too large.');
    const h = Buffer.alloc(NAV_HDR);
    h.writeUInt16BE(0x54FD, 0); h.writeUInt16BE(this.hostAddr, 2); h.writeUInt16BE(srcSid, 4);
    h.writeUInt16BE(this.devAddr, 6); h.writeUInt16BE(dstSid, 8); h.writeUInt16BE(navDataChecksum(full), 10);
    h[12] = size; h[13] = ack; h[14] = seq;
    let s = 0; for (let i = 0; i < 15; i++) s += h[i]; h[15] = s & 0xFF;
    return Buffer.concat([h, full]);
  }

  parseNav(b){
    if (b.length < NAV_HDR || b.readUInt16BE(0) !== 0x54FD) throw new NspireError('The calculator sent an invalid packet.', 'BAD_PACKET');
    let s = 0; for (let i = 0; i < 15; i++) s += b[i];
    if ((s & 0xFF) !== b[15]) throw new NspireError('The calculator sent an invalid packet.', 'BAD_PACKET');
    const size = b[12];
    let full, data;
    if (size === 0xFF) { const n = b.readUInt32BE(NAV_HDR); full = b.subarray(NAV_HDR, NAV_HDR + 4 + n); data = full.subarray(4); }
    else { full = b.subarray(NAV_HDR, NAV_HDR + size); data = full; }
    if (navDataChecksum(full) !== b.readUInt16BE(10)) throw new NspireError('Transfer checksum mismatch.', 'BAD_PACKET');
    return { srcSid: b.readUInt16BE(4), dstSid: b.readUInt16BE(8), ack: b[13], seq: b[14], data: Buffer.from(data) };
  }

  dataWrite(data, srcSid){ return this.sendStream(this.buildNav({ srcSid: srcSid ?? this.hostSid, dstSid: this.devSid, data })); }

  async dataRead(){
    for (let i = 0; i < 20; i++) {
      const p = this.parseNav(await this.recvStream());
      if (p.dstSid === this.hostSid) return p.data;
      // Fremde Pakete bestätigen bzw. ablehnen (wie libnspire handle_unknown)
      const ack = this.buildNav({ srcSid: p.dstSid === SID_DISCONNECT ? (p.seq ? 0xFF : 0xFE) : 0xD3, dstSid: p.srcSid,
        data: u16(p.dstSid), ack: 0x0A, seq: p.seq });
      await this.sendStream(ack);
    }
    throw new NspireError('Unexpected response from the calculator.', 'BAD_PACKET');
  }

  /* ---------- Dienste ---------- */
  // Alle Zugriffe nacheinander ausführen; jeder Befehl verbindet sich mit dem Dienst und trennt danach.
  service(sid, fn){
    const run = async () => {
      if (this.closed) throw new NspireError('The calculator is no longer connected.', 'GONE');
      this.devSid = sid;
      try { return await fn(); }
      finally {
        try { await this.dataWrite(u16(this.hostSid), SID_DISCONNECT); } catch {}
        this.hostSid = this.nextSid(this.hostSid);
      }
    };
    return this.exclusive(run);
  }

  // Nur im Bereich 0x8000–0xFFFE bleiben: beim Bildschirm-Mitschnitt laufen zehntausende Aufrufe, und nach
  // einem Überlauf bis 0 würden sich die Nummern mit den Diensten des Rechners (0x40xx) überschneiden
  nextSid(sid){
    do sid = sid >= 0xFFFE ? 0x8000 : sid + 1; while (sid === this.keySid);
    return sid;
  }

  exclusive(run){
    const p = this.lock.then(run, run);
    this.lock = p.catch(() => {});
    return p;
  }

  // Aktueller Bildschirminhalt, so wie ihn der Rechner schickt (lauflängenkodiert)
  screen(){
    return this.service(SID_SCREEN, async () => {
      await this.dataWrite(Buffer.from([0x00]));
      const h = await this.dataRead();
      if (h.length < 14) throw new NspireError('The calculator did not send a screen image.', 'BAD_PACKET');
      const size = h.readUInt32BE(1), width = h.readUInt16BE(9), height = h.readUInt16BE(11), bpp = h[13];
      if (bpp !== 16 || !width || width > 320 || !height || height > 240 || size > 400000)
        throw new NspireError('The calculator sent an unknown image format.', 'BAD_PACKET');
      const parts = [];
      for (let left = size; left > 0;) {
        const b = await this.dataRead();
        const c = b.subarray(1, 1 + Math.min(left, b.length - 1));
        if (!c.length) throw new NspireError('Screen image transfer stopped.', 'BAD_PACKET');
        parts.push(c); left -= c.length;
      }
      return { width, height, rle: Buffer.concat(parts) };
    });
  }

  // Ein Tastendruck: Tastenname aus keys.js oder { cp: Unicode-Nummer } für ein beliebiges Zeichen
  sendKey(stroke){
    const p = Buffer.alloc(26);               // p[0] = Befehl 0
    p[4] = 0x08; p[5] = 0x02;
    if (typeof stroke === 'string') {
      const code = KEYS[stroke];
      if (code === undefined) return Promise.reject(new NspireError('Unknown key: ' + stroke));
      p[6] = (code >>> 16) & 0xFF; p[8] = (code >>> 8) & 0xFF; p[24] = code & 0xFF;
    } else {
      p[6] = stroke.cp & 0xFF; p[7] = (stroke.cp >>> 8) & 0xFF;
    }
    return this.onKeys(async () => {
      await this.dataWrite(Buffer.from([0x01, 0x00, 0x00, 0x80]));
      await this.dataWrite(p);
    });
  }

  // Für alle Tasten EINE Verbindung offen halten. Der Rechner startet für jede Verbindung zum Tasten-Dienst einen
  // eigenen Thread und räumt ihn erst verzögert weg: eine Verbindung pro Taste bringt ihn bei längerem Text zum
  // Absturz (Neustart mit „pthread_create()=11“ in seinem Protokoll).
  onKeys(fn){
    return this.exclusive(async () => {
      if (this.closed) throw gone();
      if (!this.keySid) { this.keySid = this.hostSid; this.hostSid = this.nextSid(this.hostSid); }
      const normal = this.hostSid;
      this.hostSid = this.keySid; this.devSid = SID_KEYS;
      try { return await fn(); } finally { this.hostSid = normal; }
    });
  }

  // Tasten-Verbindung ordentlich schließen (vor dem Freigeben des Anschlusses)
  closeKeys(){
    return this.exclusive(async () => {
      if (!this.keySid || this.closed) return;
      const normal = this.hostSid;
      this.hostSid = this.keySid; this.devSid = SID_KEYS; this.keySid = 0;
      try { await this.dataWrite(u16(this.hostSid), SID_DISCONNECT); } catch {} finally { this.hostSid = normal; }
    });
  }

  info(){
    return this.service(SID_INFO, async () => {
      await this.dataWrite(Buffer.from([0x01]));
      const b = (await this.dataRead()).subarray(1);
      const big = o => b.length >= o + 8 ? Number(b.readBigUInt64BE(o)) : 0;
      const ver = o => b.length >= o + 4 ? `${b[o]}.${b[o + 1]}.${(b[o + 2] << 8) | b[o + 3]}` : '';
      const info = { storageFree: big(0), storageTotal: big(8), ramFree: big(16), ramTotal: big(24),
        battery: b[32], charging: !!b[34], os: ver(36), boot1: ver(40), boot2: ver(44), hwType: b[64] };
      await this.dataWrite(Buffer.from([0x02]));
      info.name = readZStr(await this.dataRead(), 1).str;
      await this.dataWrite(Buffer.from([0x03]));
      const e = await this.dataRead(); const f = readZStr(e, 1); info.fileExt = f.str; info.osExt = readZStr(e, f.next).str;
      return info;
    });
  }

  list(path){
    return this.service(SID_FILE, async () => {
      await this.dataWrite(Buffer.concat([Buffer.from([0x0D]), padStr(path), Buffer.alloc(1)]));
      const r = await this.dataRead();
      if (r[1] === 0x0A) throw new NspireError(`“${path}” was not found on the calculator.`, 'NOT_FOUND');
      if (r[1] === 0x0F) throw new NspireError(`“${path}” is not a folder.`, 'INVALID');
      const items = [];
      for (let i = 0; i < 100000; i++) {
        await this.dataWrite(Buffer.from([0x0E]));
        const b = await this.dataRead();
        if (b[0] === 0xFF) break;
        const s = readPadStr(b, 3);
        items.push({ name: s.str, size: b.readUInt32BE(s.next), date: b.readUInt32BE(s.next + 4), dir: b[s.next + 8] === 1 });
      }
      await this.dataWrite(Buffer.from([0x0F]));
      await this.dataRead();
      return items.filter(i => i.name !== '.' && i.name !== '..');
    });
  }

  attr(path){
    return this.service(SID_FILE, async () => {
      await this.dataWrite(Buffer.concat([u16(0x2001), padStr(path), Buffer.alloc(1)]));
      const b = await this.dataRead();
      if (b[0] !== 0x20) return null;
      return { size: b.readUInt32BE(1), date: b.readUInt32BE(5), dir: b[9] === 1 };
    });
  }

  simple(code, parts, errMsg){
    return this.service(SID_FILE, async () => {
      await this.dataWrite(Buffer.concat([u16(code), ...parts]));
      const r = await this.dataRead();
      if (r.length < 2 || r.readUInt16BE(0) !== 0xFF00) throw new NspireError(errMsg, 'FAILED');
      return true;
    });
  }
  mkdir(path){ return this.simple(0x0A03, [padStr(path)], `Could not create the folder “${base(path)}” on the calculator. It may already exist.`); }
  rmdir(path){ return this.simple(0x0B03, [padStr(path)], `Could not delete the folder “${base(path)}” from the calculator.`); }
  remove(path){ return this.simple(0x0901, [padStr(path), Buffer.alloc(1)], `Could not delete “${base(path)}” from the calculator.`); }
  move(src, dst){ return this.simple(0x2101, [padStr(src), padStr(dst), Buffer.alloc(1)], `Could not move or rename “${base(src)}” on the calculator.`); }
  copy(src, dst){ return this.simple(0x0C01, [padStr(src), padStr(dst), Buffer.alloc(1)], `Could not copy “${base(src)}” on the calculator.`); }

  // Manchmal meldet der Rechner am Ende einer Übertragung einen Fehler, obwohl die Datei vollständig angekommen ist.
  // Dann zur Sicherheit Größe prüfen.
  async writeFile(path, data){
    try { return await this.writeFileRaw(path, data); }
    catch (e) {
      if (e.code !== 'WRITE_RESULT') throw e;
      const a = await this.attr(path).catch(() => null);
      if (a && !a.dir && a.size === data.length) return true;
      throw e;
    }
  }

  writeFileRaw(path, data){
    return this.service(SID_FILE, async () => {
      await this.dataWrite(Buffer.concat([u16(0x0301), padStr(path), u32(data.length)]));
      const r = await this.dataRead();
      if (r[0] !== 0x04) throw new NspireError(`Could not write “${base(path)}” to the calculator. Check the name and available storage.`, 'FAILED');
      const max = NAV_MAX_DATA - 1;
      for (let off = 0; off < data.length;) {
        let n = Math.min(max, data.length - off);
        const total = n => NNSE_HDR + NAV_HDR + (n + 1 >= 0xFF ? 4 : 0) + n + 1;
        if (total(n) % 512 === 0) n -= 1;               // USB: Länge kein Vielfaches von 512
        await this.dataWrite(Buffer.concat([Buffer.from([0x05]), data.subarray(off, off + n)]));
        off += n;
      }
      const res = await this.dataRead();
      if (res.length < 2 || res.readUInt16BE(0) !== 0xFF00) throw new NspireError(`Could not transfer “${base(path)}” (code ${res.subarray(0, 2).toString('hex')}).`, 'WRITE_RESULT');
      return true;
    });
  }

  readFile(path){
    return this.service(SID_FILE, async () => {
      await this.dataWrite(Buffer.concat([u16(0x0701), padStr(path)]));
      const r = await this.dataRead();
      if (r.length < 15 || r.readUInt16BE(0) !== 0x0301) throw new NspireError(`“${base(path)}” was not found on the calculator.`, 'NOT_FOUND');
      let left = r.readUInt32BE(11);
      await this.dataWrite(Buffer.from([0x04]));
      const parts = [];
      while (left > 0) {
        const b = await this.dataRead();
        const c = b.subarray(1, 1 + Math.min(left, b.length - 1));
        if (!c.length) throw new NspireError('File transfer stopped.', 'FAILED');
        parts.push(c); left -= c.length;
      }
      await this.dataWrite(u16(0xFF00));
      return Buffer.concat(parts);
    });
  }
}

const base = p => p.slice(p.lastIndexOf('/') + 1);

// Lauflängenkodierung des Bildschirms aufheben (Einheit: zwei Pixel = 4 Bytes, RGB565)
function decodeScreen({ width, height, rle }){
  const out = Buffer.alloc(width * height * 2), unit = 4;
  let i = 0, o = 0;
  while (i < rle.length - 1 && o < out.length) {
    const len = rle.readInt8(i++);
    if (len < 0) {
      const n = Math.min((-len + 1) * unit, out.length - o, rle.length - i);
      rle.copy(out, o, i, i + n); i += n; o += n;
    } else {
      if (i + unit > rle.length) break;
      for (let k = 0; k <= len && o + unit <= out.length; k++, o += unit) rle.copy(out, o, i, i + unit);
      i += unit;
    }
  }
  return out;
}
const gone = () => new NspireError('The calculator was disconnected.', 'GONE');
const isTimeout = e => e && (e.errno === -7 || /TIMED_OUT|TIMEOUT/i.test(String(e.message)));
function usbError(e){
  const m = String(e && e.message || e);
  if (/ACCESS|BUSY/i.test(m)) return new NspireError('USB access to the calculator is blocked. Close other programs using it and check USB permissions if needed. The app will retry automatically.', 'BUSY');
  if (/NOT_SUPPORTED|NOT_FOUND/i.test(m) && process.platform === 'win32')
    return new NspireError('Windows has not set up the calculator yet. Unplug the cable, wait a few seconds, and reconnect it. If that fails, see the Windows section in the README.', 'DRIVER');
  if (/NO_DEVICE/i.test(m)) return new NspireError('The calculator was disconnected.', 'GONE');
  if (e instanceof NspireError) return e;
  return new NspireError('USB error: ' + m, 'USB');
}

module.exports = { Calculator, NspireError, VID, PID_CX2, wait, decodeScreen,
  _test: { onesSum, navDataChecksum, padStr, readPadStr } };
