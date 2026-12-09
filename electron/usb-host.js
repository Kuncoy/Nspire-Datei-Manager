// USB-Hintergrundprozess: Alles, was den Rechner anfasst, läuft hier – getrennt vom Fenster.
// Hängt oder stürzt der USB-Zugriff ab, startet main.js (über host.js) diesen Prozess neu;
// die App bleibt dabei bedienbar.
'use strict';
const K = require('./calc');

const port = process.parentPort;
const send = m => port.postMessage(m);
const calc = new K.CalcManager(status => send({ event: 'status', data: status }));
const ops = require('./calcops')(calc, (event, data) => send({ event, data }));

// Beenden: Rechner freigeben, dann den Prozess hart schließen. Beim normalen Beenden räumt die USB-Bibliothek
// auf, während ihr eigener Thread noch läuft, und stürzt dabei ab. Das System gibt den Anschluss ohnehin frei.
async function quit(){
  await calc.stop();
  setTimeout(() => process.kill(process.pid, 'SIGKILL'), 250);
}

port.on('message', async ({ data: m }) => {
  if (m.op === 'ping') return send({ event: 'pong' });
  if (m.op === 'start') return calc.start();
  if (m.op === 'quit') return quit();
  try {
    const op = Object.prototype.hasOwnProperty.call(ops, m.op) && ops[m.op];
    if (!op) throw new Error('Unknown command: ' + m.op);
    send({ id: m.id, ok: true, value: await op(m.args || {}) });
  } catch (e) {
    send({ id: m.id, ok: false, error: { message: e.message, code: e.code } });
  }
});
