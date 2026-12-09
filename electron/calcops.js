// Alle Befehle, die den Rechner benutzen. Sie laufen im USB-Hintergrundprozess (usb-host.js).
// Pfade auf dem Computer sind hier bereits von main.js geprüft.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const K = require('./calc');
const { isCalc, cpath, cui, cjoin, cparent, cbase, NspireError } = K;

const ui = p => p.split(path.sep).join('/');
function unique(dir, name){
  let t = path.join(dir, name);
  if (!fs.existsSync(t)) return t;
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) { t = path.join(dir, `${stem} (${i})${ext}`); if (!fs.existsSync(t)) return t; }
}
const fail = msg => new NspireError(msg, 'INPUT');

module.exports = (calc, emit) => ({
  status: () => calc.status(),
  reconnect: async () => { await calc.reconnect(); return calc.status(); },
  info: () => calc.refreshInfo(),
  list: ({ path: p }) => K.list(calc, p),

  mkdir: ({ parent, name }) => {
    const dir = cpath(parent);
    return calc.run(async c => { const t = await K.uniqueName(c, dir, name); await c.mkdir(t); return cui(t); });
  },

  rename: ({ path: p, name }) => {
    const s = cpath(p);
    if (s === '/') throw fail('The calculator itself cannot be renamed here.');
    const t = cjoin(cparent(s), name);
    if (t === s) return p;
    return calc.run(async c => {
      const exists = (await c.list(cparent(s))).some(i => i.name.toLowerCase() === name.toLowerCase());
      if (exists && t.toLowerCase() !== s.toLowerCase()) throw fail(`“${name}” already exists here.`);
      await c.move(s, t);
      return cui(t);
    });
  },

  // Übertragungen, an denen der Rechner beteiligt ist. trash: Quellen auf dem Computer, die main.js
  // nach dem Verschieben auf den Rechner in den Papierkorb legt.
  transfer: ({ paths, dest: destP, copy }) => calc.run(async c => {
    const destC = isCalc(destP), dest = destC ? cpath(destP) : destP, out = [], trash = [];
    for (const p of paths) {
      if (isCalc(p)) {
        const s = cpath(p);
        if (s === '/') throw fail('The calculator itself cannot be moved.');
        if (destC) {
          if (dest === s || dest.startsWith(s + '/')) throw fail(`“${cbase(s)}” cannot be ${copy ? 'copied' : 'moved'} into itself.`);
          if (!copy && cparent(s) === dest) { out.push(p); continue; }
          const t = await K.uniqueName(c, dest, cbase(s));
          if (copy) await K.copyTree(c, s, t); else await c.move(s, t);
          out.push(cui(t));
        } else {
          const isDir = (await K.stat(c, s)).dir;
          const t = unique(dest, K.localName(cbase(s)));
          await K.download(c, s, t, isDir);
          if (!copy) await K.deleteTree(c, s, isDir);
          out.push(ui(t));
        }
      } else {
        const t = await K.uniqueName(c, dest, path.basename(p));
        await K.upload(c, p, t);
        if (!copy) trash.push(p);
        out.push(cui(t));
      }
    }
    return { out, trash };
  }),

  upload: ({ files, dest: destP }) => {
    const dest = cpath(destP);
    return calc.run(async c => {
      const out = [];
      for (const src of files) { const t = await K.uniqueName(c, dest, path.basename(src)); await K.upload(c, src, t); out.push(cui(t)); }
      return out;
    });
  },

  write: ({ dest: destP, name, data }) => {
    const dir = cpath(destP);
    return calc.run(async c => { const t = await K.uniqueName(c, dir, name); await c.writeFile(t, Buffer.from(data, 'base64')); return cui(t); });
  },

  remove: ({ paths }) => calc.run(async c => {
    for (const p of paths) { const s = cpath(p); if (s === '/') throw fail('The calculator itself cannot be deleted.'); await K.deleteTree(c, s); }
    return true;
  }),

  // Datei vom Rechner lesen (zum Öffnen als Kopie)
  read: ({ path: p }) => {
    const s = cpath(p);
    return calc.run(async c => {
      if ((await K.stat(c, s)).dir) throw fail('Open calculator folders directly in the file manager.');
      return { name: K.localName(cbase(s)), data: await c.readFile(s) };
    });
  },

  // Seitensortierer: Dokument auf dem Rechner ersetzen (oder als Kopie daneben ablegen). Erst unter einem
  // Hilfsnamen vollständig schreiben und prüfen, dann tauschen – so geht das Original nie verloren.
  saveDoc: ({ path: p, data, expectHash, copyName }) => {
    const s = cpath(p), buf = Buffer.from(data);
    return calc.run(async c => {
      const dir = cparent(s);
      if (copyName) {
        const t = await K.uniqueName(c, dir, copyName);
        await c.writeFile(t, buf);
        return cui(t);
      }
      const cur = await c.readFile(s).catch(() => null);
      if (!cur) throw fail(`“${cbase(s)}” is no longer on the calculator.`);
      if (crypto.createHash('sha1').update(cur).digest('hex') !== expectHash)
        throw fail(`“${cbase(s)}” changed on the calculator. Reopen it in the page sorter.`);
      const tmp = await K.uniqueName(c, dir, cbase(s).replace(/\.tns$/i, '') + ' (saving).tns');
      await c.writeFile(tmp, buf);
      const a = await c.attr(tmp).catch(() => null);
      if (!a || a.size !== buf.length) { await c.remove(tmp).catch(() => {}); throw fail('The transfer was incomplete. The original file is intact.'); }
      await c.remove(s);
      await c.move(tmp, s);
      return cui(s);
    });
  },

  download: ({ paths, dir }) => calc.run(async c => {
    for (const p of paths) { const s = cpath(p); await K.download(c, s, unique(dir, K.localName(cbase(s)))); }
    return true;
  }),

  screen: ({ since }) => calc.screen(since),
  keys: ({ keys }) => calc.keys(Array.isArray(keys) ? keys : []),
  type: ({ text, mode, enterAtEnd }) => calc.type(text, { mode, enterAtEnd }, p => emit('typing', p)),
  stopTyping: () => { calc.stopTyping(); return true; },
  release: () => { calc.release(); return true; }
});
