/* ---------- Rechner steuern: Bildschirm, Tasten, Maus, Formeln, Aufnahme ----------
   Nutzt die Hilfen aus index.html ($, el, esc, api, toast, error, S, calcReady, ELECTRON)
   sowie tasten.js, bild.js und maus.js. */
'use strict';
const CTL = (() => {
  const view = $('#control'), canvas = $('#screen'), kbd = $('#kbd'), pad = $('#pad');
  // source: das Bild in Originalgröße; canvas (Anzeige) und big (Kopieren/Speichern) sind vergrößerte Fassungen
  const source = document.createElement('canvas'); source.width = 320; source.height = 240;
  const ctx = source.getContext('2d', { willReadFrequently: true }), big = document.createElement('canvas'); big.width = 1280; big.height = 960;
  const renderView = makeUpscaler(canvas), renderBig = makeUpscaler(big);
  const recorder = makeRecorder(render => { if (hasFrame) render(source); });
  let lastImage = null, caps = false;
  const msg = $('#screenmsg'), area = $('#formula'), info = $('#finfo'), bar = $('#fprog');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let open = false, gen = 0, hash = null, hasFrame = false, activeUntil = 0, wake = null;
  let queue = [], flushing = null, typing = false, mod = null;

  /* ---------- Ansicht öffnen/schließen ---------- */
  function show(){
    if (open) return focusKbd();
    open = true; hash = null; hasFrame = false; lastImage = null; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, source.width, source.height); paint();
    document.body.classList.add('ctl'); view.hidden = false;
    updateToolbar();
    setMsg('Connecting …'); renderSaved(); check(); status(); focusKbd();
    live(++gen);
  }
  function hide(){
    if (!open) return;
    if (recorder.active) toggleRecording();
    open = false; gen++; queue = []; setMod(null); closePick();
    if (typing) api('calcStopTyping').catch(() => {});
    document.body.classList.remove('ctl'); view.hidden = true;
    api('calcRelease').catch(() => {});
    load(true);
  }
  const focusKbd = () => { if (open && !document.querySelector('.modal')) kbd.focus({ preventScroll: true }); };
  function setMsg(text){ msg.textContent = text || ''; msg.hidden = !text; $('#screenbox').classList.toggle('stale', !!text); }
  const active = () => { activeUntil = Date.now() + 3000; if (wake) wake(); };

  /* ---------- Bildschirm ----------
     Das nächste Bild wird erst angefordert, wenn das vorige da ist – so staut sich nie etwas. */
  async function live(my){
    let failures = 0;
    while (my === gen) {
      if (document.hidden && !recorder.active) { await sleep(400); continue; }
      if (!calcReady()) {
        hash = null;
        setMsg(S.calc.state === 'error' ? S.calc.message : S.calc.state === 'connecting' ? 'Connecting …' : 'No calculator connected. Plug in the USB cable and turn on the calculator.');
        await sleep(400); continue;
      }
      try {
        const f = await api('calcScreen', { since: hash });
        if (my !== gen) break;
        failures = 0;
        if (!f.unchanged) { draw(f); hash = f.hash; active(); }
        if (hasFrame) setMsg('');
      } catch (e) {
        if (my !== gen) break;
        hash = null;
        if (++failures > 1) setMsg(e.message);
        await sleep(Math.min(3000, 300 * failures));
        continue;
      }
      // Nach Änderungen und Tastendrücken zügig, sonst gemächlich
      await new Promise(r => { const t = setTimeout(r, Date.now() < activeUntil ? 60 : 500); wake = () => { clearTimeout(t); setTimeout(r, 40); wake = null; }; });
      wake = null;
    }
  }

  function draw({ width, height, pixels }){
    if (source.width !== width || source.height !== height) { source.width = width; source.height = height; }
    const img = ctx.createImageData(width, height), d = img.data;
    for (let i = 0, o = 0; i < width * height; i++, o += 4) {
      const v = pixels[i * 2] | (pixels[i * 2 + 1] << 8);          // RGB565
      d[o] = ((v >> 11) * 527 + 23) >> 6; d[o + 1] = (((v >> 5) & 63) * 259 + 33) >> 6; d[o + 2] = ((v & 31) * 527 + 23) >> 6; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); lastImage = img; hasFrame = true; paint();
  }
  const paint = () => renderView(source);
  // Anzeige in der echten Auflösung des Computerbildschirms (Retina)
  new ResizeObserver(() => requestAnimationFrame(() => {
    const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; paint(); }
  })).observe(canvas);

  /* ---------- Tasten ----------
     Gesammelt und nacheinander gesendet. Schlägt etwas fehl, wird der Rest verworfen – nie wiederholt. */
  function press(keys){
    if (!open) return;
    if (typing) return toast('Stop the current formula before typing again.');
    if (!calcReady()) return;
    if (queue.length > 200) return;
    queue.push(...keys); active(); flush();
  }
  function flush(){
    return flushing || (flushing = (async () => {
      while (queue.length && open) {
        const batch = queue.splice(0, 10);
        try { await api('calcKeys', { keys: batch }); active(); }
        catch (e) { queue = []; toast(e.message); }
      }
    })().finally(() => { flushing = null; if (queue.length && open) flush(); }));
  }
  const sendKeys = keys => { press(keys); return flushing || Promise.resolve(); };

  // mod: eingerastet (wie am Rechner) · held: ctrl/shift der Computertastatur wird gerade gehalten
  let held = null, tapped = false;
  const currentModifier = () => held || mod;
  function setMod(m){ mod = m; showMod(); }
  function showMod(){
    const m = currentModifier();
    pad.classList.toggle('ctrl', m === 'CTRL');
    for (const b of pad.querySelectorAll('[data-mod]')) {
      const pressed = b.dataset.mod === m || (caps && b.dataset.mod === 'SHIFT');
      b.classList.toggle('on', pressed);
      b.setAttribute('aria-pressed', String(pressed));
    }
  }

  /* ctrl und shift der Computertastatur gelten auch für das Tastenfeld: halten und klicken.
     ctrl kurz antippen rastet es ein, wie die ctrl-Taste am Rechner. */
  const HOLD = { Control: 'CTRL', Shift: 'SHIFT' };
  window.addEventListener('keydown', e => {
    if (!open || e.target === area) return;
    if (!HOLD[e.key]) { tapped = false; return; }
    if (!e.repeat) { held = HOLD[e.key]; tapped = e.key === 'Control'; showMod(); }
  }, true);
  window.addEventListener('keyup', e => {
    if (!held || HOLD[e.key] !== held) return;
    held = null;
    if (tapped && open) setMod(mod === 'CTRL' ? null : 'CTRL'); else showMod();
    tapped = false;
  }, true);
  window.addEventListener('mousedown', () => tapped = false, true);
  window.addEventListener('blur', () => { held = null; tapped = false; showMod(); });
  // ctrl/shift auf dem Tastenfeld gelten auch für die Computertastatur
  function named(name, extra){
    const m = extra || mod;
    if (mod) setMod(null);
    if (!m) return press([name]);
    const combined = m + '_' + name;
    if (COMBOS.has(combined)) return press([combined]);
    toast(m.toLowerCase() + ' + this key is unavailable.');
  }
  const COMBOS = new Set(['CTRL_ESC', 'CTRL_TAB', 'CTRL_HOME', 'CTRL_MENU', 'CTRL_CLICK', 'CTRL_ENTER', 'CTRL_VAR', 'CTRL_CATALOG', 'CTRL_SQUARE', 'CTRL_NEG', 'CTRL_E_POWER',
    'CTRL_LEFT', 'CTRL_RIGHT', 'CTRL_UP', 'CTRL_DOWN', 'CTRL_BACK_SPACE', 'CTRL_SPACE', ...'BCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map(c => 'CTRL_' + c),
    'SHIFT_LEFT', 'SHIFT_RIGHT', 'SHIFT_UP', 'SHIFT_DOWN', 'SHIFT_TAB']);

  function typeChars(text){
    for (const ch of text) {
      if (mod === 'CTRL' && (ch === ' ' || /[a-z0-9]/i.test(ch))) { named(ch === ' ' ? 'SPACE' : ch.toUpperCase()); continue; }
      const m = mod; if (m) setMod(null);
      press([{ cp: (m === 'SHIFT' ? ch.toUpperCase() : ch).codePointAt(0) }]);
    }
  }

  /* ---------- Tastenfeld ---------- */
  function onKey(def, button){
    closePick();
    const m = currentModifier(), modKey = def.main && def.main.mod;
    // „ctrl, dann shift“ ist CAPS; ctrl/shift sonst ein- und ausschalten
    if (modKey && !(m === 'CTRL' && def.ctrl)) { setMod(mod === modKey ? null : modKey); return focusKbd(); }
    let action = def.main;
    if (m === 'CTRL') action = def.ctrl;
    else if (m === 'SHIFT') action = def.shift || (def.letter ? { t: def.letter.toUpperCase() } : def.main);
    else if (caps && def.letter) action = { t: def.letter.toUpperCase() };
    if (mod) setMod(null);
    if (!action) toast('ctrl + this key is unavailable.');
    else run(action, button);
    focusKbd();
  }
  async function run(a, button){
    if (typeof a === 'string') return press([a]);
    if (a.t) return press([...a.t].map(c => ({ cp: c.codePointAt(0) })));
    if (a.mod === 'CAPS') { caps = !caps; setMod(null); return toast(caps ? 'CAPS on' : 'CAPS off'); }
    if (a.no) return toast(a.no);
    if (a.pick) return showPick(a.pick, button);
    if (a.off) { if (confirm('Turn off the calculator? Use its power button to turn it on again.')) press(['CTRL_ON']); return focusKbd(); }
    if (a.seq) for (const [i, k] of a.seq.entries()) {
      if (i) await sleep(450);                       // der Rechner muss die neue Seite erst zeigen
      await sendKeys([typeof k === 'string' ? k : { cp: k.t.codePointAt(0) }]);
    }
  }

  /* Auswahlliste (trig, π, Vorlagen …) */
  let pickBox = null;
  function closePick(){ if (pickBox) pickBox.remove(); pickBox = null; }
  function showPick(items, anchor){
    pickBox = el('div', 'pick' + (items.every(([l]) => [...l].length <= 2) ? ' grid' : ''));
    for (const [label, action] of items) {
      const b = el('button', null, esc(label));
      b.addEventListener('click', () => { closePick(); run(action, anchor); focusKbd(); });
      b.addEventListener('contextmenu', e => { e.preventDefault(); if (e.ctrlKey) b.click(); });     // Mac: ctrl+Klick
      pickBox.append(b);
    }
    pickBox.addEventListener('mousedown', e => e.preventDefault());
    document.body.append(pickBox);
    const r = anchor.getBoundingClientRect(), w = pickBox.offsetWidth, h = pickBox.offsetHeight;
    pickBox.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
    pickBox.style.top = (r.bottom + h + 6 > innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4) + 'px';
  }
  document.addEventListener('mousedown', e => { if (pickBox && !pickBox.contains(e.target) && !pad.contains(e.target)) closePick(); });
  KEYPAD.render(pad, onKey);

  /* ---------- Maus und Trackpad ---------- */
  attachMouse($('#screenbox'), canvas, {
    press, send: sendKeys,
    busy: () => queue.length > 1,
    frame: () => hasFrame && calcReady() ? lastImage : null,
    async freshFrame(){
      await sleep(160);                              // dem Rechner Zeit zum Neuzeichnen geben
      const f = await api('calcScreen', { since: null });
      if (open) { draw(f); hash = f.hash; }
      return lastImage;
    }
  });

  /* ---------- Tastatur des Computers ----------
     Zeichen kommen über das unsichtbare Textfeld (dadurch gehen auch ^, ` und Umlaute mit jeder Tastaturbelegung),
     Sondertasten über keydown. */
  const SPECIAL = { Enter: 'ENTER', Backspace: 'BACK_SPACE', Delete: 'BACK_SPACE', Escape: 'ESC', Tab: 'TAB',
    ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', Home: 'HOME' };
  kbd.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (pickBox && e.key === 'Escape') { e.preventDefault(); return closePick(); }
    const ctrl = e.ctrlKey || e.metaKey;
    if (SPECIAL[e.key]) {
      if (e.metaKey && e.key === 'Tab') return;
      e.preventDefault();
      if (!ctrl && e.key === 'Escape' && (e.shiftKey || mod === 'SHIFT')) { if (mod) setMod(null); return press(['CTRL_Y']); }
      return named(SPECIAL[e.key], ctrl ? 'CTRL' : e.shiftKey && (e.key.startsWith('Arrow') || e.key === 'Tab') ? 'SHIFT' : null);
    }
    // ctrl + Taste wirkt auf dem Rechner; von den ⌘-Kürzeln nur ⌘C/⌘X/⌘Z, ⌘Q, ⌘W usw. bleiben beim Computer
    const k = e.key.toLowerCase();
    if (!ctrl || e.altKey || k.length !== 1 || (e.metaKey && !'cxz'.includes(k))) return;
    const name = { '+': 'CTRL_PLUS', '-': 'CTRL_MINUS', '/': 'CTRL_SLASH', ' ': 'CTRL_SPACE' }[k] || 'CTRL_' + k.toUpperCase();
    if (!COMBOS.has(name) && !['CTRL_PLUS', 'CTRL_MINUS', 'CTRL_SLASH'].includes(name)) return;
    e.preventDefault(); if (mod) setMod(null); press([name]);
  });
  let composing = false;
  const take = () => { const t = kbd.value; kbd.value = ''; if (t) typeChars(t.replace(/\r?\n/g, '')); };
  kbd.addEventListener('compositionstart', () => composing = true);
  kbd.addEventListener('compositionend', () => { composing = false; take(); });
  kbd.addEventListener('input', () => { if (!composing) take(); });
  // Einfügen landet zuerst im Formelfeld, damit nichts Unbesehenes getippt wird
  kbd.addEventListener('paste', e => { e.preventDefault(); area.value = e.clipboardData.getData('text'); area.focus(); check(); });
  kbd.addEventListener('focus', () => $('#screenbox').classList.add('focus'));
  kbd.addEventListener('blur', () => $('#screenbox').classList.remove('focus'));
  $('#screenbox').addEventListener('mousedown', e => { e.preventDefault(); focusKbd(); });

  $('#mathbox').addEventListener('click', () => { press(['CTRL_M']); focusKbd(); });
  for (const t of document.querySelectorAll('#tabs button')) t.addEventListener('click', () => {
    closePick();
    for (const o of document.querySelectorAll('#tabs button')) o.classList.toggle('on', o === t);
    $('#padwrap').hidden = t.dataset.tab !== 'pad'; $('#fbox').hidden = t.dataset.tab !== 'formula';
    if (t.dataset.tab === 'pad') focusKbd(); else area.focus();
  });

  /* ---------- Formel schreiben ---------- */
  const opts = () => ({ mode: $('#fmode').value, enterAtEnd: $('#fenter').checked });
  let checkT, checkNo = 0;
  function check(){
    status();
    clearTimeout(checkT);
    checkT = setTimeout(async () => {
      const no = ++checkNo, text = area.value;
      let r = { count: 0, bad: [] };
      if (text.trim()) try { r = await api('calcCheck', { text, ...opts() }); } catch (e) {}
      if (no !== checkNo) return;
      info.classList.toggle('err', r.bad.length > 0);
      info.textContent = r.bad.length ? 'The calculator cannot type: ' + r.bad.join(' ') : r.count ? plural(r.count, 'keystroke', 'keystrokes') : '';
    }, 120);
  }
  // „Senden“ hängt nicht von der Vorschau ab – unbekannte Zeichen weist calcType selbst ab, bevor etwas getippt wird
  function status(){
    $('#fsend').disabled = typing || !area.value.trim() || !calcReady();
    $('#fstop').disabled = !typing;
  }
  async function send(){
    if ($('#fsend').disabled) return;
    typing = true; queue = []; bar.value = 0; bar.hidden = false; status(); active();
    try {
      const r = await api('calcType', { text: area.value, ...opts() });
      toast(r.stopped ? `Stopped after ${r.done} of ${r.total} keystrokes.` : 'Typed on the calculator.');
    } catch (e) { error(e); }
    typing = false; bar.hidden = true; status(); active(); focusKbd();
  }
  if (ELECTRON && window.nspire.onTyping) window.nspire.onTyping(p => { bar.max = p.total; bar.value = p.done; active(); });
  area.addEventListener('input', check);
  area.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
    if (e.key === 'Escape') focusKbd();
  });
  $('#fmode').addEventListener('change', check);
  $('#fenter').addEventListener('change', check);
  $('#fsend').addEventListener('click', send);
  $('#fstop').addEventListener('click', () => api('calcStopTyping').catch(() => {}));

  /* Gespeicherte Formeln (bleiben auf diesem Computer) */
  const saved = () => { try { return JSON.parse(localStorage.getItem('formeln')) || []; } catch { return []; } };
  const store = list => { localStorage.setItem('formeln', JSON.stringify(list)); renderSaved(); };
  function renderSaved(){
    const list = saved();
    $('#flist').replaceChildren(...list.map((f, i) => {
      const row = el('div', 'fitem', `<span class="nm">${esc(f.text.replace(/\n/g, ' ⏎ '))}</span><button class="x" title="Remove saved formula">×</button>`);
      row.title = f.text;
      row.addEventListener('click', e => {
        if (e.target.closest('.x')) return store(saved().filter((_, j) => j !== i));
        area.value = f.text; $('#fmode').value = f.mode; check(); area.focus();
      });
      return row;
    }));
    if (!list.length) $('#flist').append(el('div', 'fempty', 'No saved formulas yet.'));
  }
  $('#fsave').addEventListener('click', () => {
    const text = area.value.trim(); if (!text) return;
    store([{ text, mode: $('#fmode').value }, ...saved().filter(f => f.text !== text)].slice(0, 100));
  });

  /* ---------- Kopfzeile ---------- */
  $('#ctlback').addEventListener('click', hide);
  const png = () => {
    if (!hasFrame) throw new Error('The calculator has not sent an image yet.');
    renderBig(source);
    return big.toDataURL('image/png');
  };
  $('#shotcopy').addEventListener('click', async () => { try { await api('screenshotCopy', { png: png() }); toast('Screen image copied to the clipboard.'); } catch (e) { error(e); } focusKbd(); });
  $('#shotsave').addEventListener('click', async () => { try { const n = await api('screenshotSave', { png: png() }); if (n) toast(`Saved: ${n}`); } catch (e) { error(e); } focusKbd(); });

  let recClock = null, recBusy = false;
  function recLabel(){
    const b = $('#rec'), t = recorder.seconds;
    b.classList.toggle('on', recorder.active);
    b.textContent = recorder.active ? `■ Stop ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '● Record';
  }
  async function toggleRecording(){
    if (recBusy) return;
    recBusy = true;
    try {
      if (recorder.active) {
        clearInterval(recClock);
        const done = recorder.stop(api); recLabel();
        const name = await done;
        if (name) toast(`Recording saved: ${name}`);
      } else {
        if (!hasFrame) throw new Error('The calculator has not sent an image yet.');
        await recorder.start(api, e => { toast('Recording error: ' + e.message); toggleRecording(); });
        recClock = setInterval(recLabel, 500); recLabel(); active();
      }
    } catch (e) { error(e); recLabel(); }
    finally { recBusy = false; }
    focusKbd();
  }
  $('#rec').addEventListener('click', toggleRecording);

  document.addEventListener('visibilitychange', () => { if (open && document.hidden && !recorder.active) { queue = []; api('calcRelease').catch(() => {}); } });

  return { show, hide, get open(){ return open; }, statusChanged(){ if (!open) return; if (!calcReady()) { queue = []; setMod(null); } status(); } };
})();
