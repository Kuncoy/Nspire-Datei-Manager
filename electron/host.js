// Startet und überwacht den USB-Hintergrundprozess.
'use strict';
const { utilityProcess } = require('electron');
const path = require('path');

const PING_MS = 3000, DEAD_MS = 15000;

class HostError extends Error { constructor(msg, code){ super(msg); this.code = code; } }
const OFF = { state: 'none', message: '', info: null, root: null };

class CalcHost {
  constructor(onEvent){
    this.onEvent = onEvent;
    this.child = null; this.pending = new Map(); this.nextId = 1;
    this.status = OFF; this.restarts = []; this.stopped = true; this.generation = 0;
  }

  start(){ this.stopped = false; this.spawn(); }

  spawn(){
    const child = utilityProcess.fork(path.join(__dirname, 'usb-host.js'), [], { serviceName: 'Nspire USB' });
    this.child = child; this.generation++;
    this.lastPong = this.lastPing = Date.now();
    child.on('message', m => this.receive(child, m));
    child.on('exit', () => this.exited(child));
    child.postMessage({ op: 'start' });
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => this.check(), PING_MS);
  }

  check(){
    const now = Date.now();
    // Nach dem Ruhezustand des Computers nicht sofort abschießen
    if (now - this.lastPing > PING_MS * 3) this.lastPong = now;
    this.lastPing = now;
    if (!this.child) return;
    if (now - this.lastPong > DEAD_MS) this.kill();                 // hängt: neu starten
    else this.child.postMessage({ op: 'ping' });
  }

  receive(child, m){
    if (child !== this.child) return;
    if (m.event === 'pong') { this.lastPong = Date.now(); return; }
    if (m.event) {
      if (m.event === 'status') this.status = m.data;
      return this.onEvent(m.event, m.data);
    }
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    m.ok ? p.resolve(m.value) : p.reject(new HostError(m.error.message, m.error.code));
  }

  exited(child){
    if (child !== this.child) return;
    this.child = null;
    clearInterval(this.watchdog);
    for (const p of this.pending.values()) p.reject(new HostError('The calculator connection was interrupted. Reconnecting …', 'HOST'));
    this.pending.clear();
    this.status = OFF; this.onEvent('status', OFF);
    if (this.stopped) return;
    const now = Date.now();
    this.restarts = this.restarts.filter(t => now - t < 60000).concat(now);
    // Stürzt er immer wieder ab, in größeren Abständen weiter versuchen
    this.restartTimer = setTimeout(() => this.spawn(), this.restarts.length > 4 ? 30000 : 500);
  }

  // Hart beenden (auch wenn der Prozess auf nichts mehr reagiert)
  kill(){
    if (!this.child) return;
    try { process.kill(this.child.pid, 'SIGKILL'); } catch { this.child.kill(); }
  }

  call(op, args){
    if (!this.child) return Promise.reject(new HostError('No calculator connected.', 'HOST'));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.child.postMessage({ id, op, args });
    });
  }

  // Wird erfüllt, sobald der Prozess weg ist (spätestens nach 2,5 Sekunden)
  stop(){
    this.stopped = true;
    clearInterval(this.watchdog); clearTimeout(this.restartTimer);
    const child = this.child;
    if (!child) return Promise.resolve();
    return new Promise(res => {
      const t = setTimeout(() => { this.kill(); res(); }, 2500);
      child.once('exit', () => { clearTimeout(t); res(); });
      child.postMessage({ op: 'quit' });
    });
  }
}

module.exports = { CalcHost, HostError };
