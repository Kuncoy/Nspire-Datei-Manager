/* ---------- Seitensortierer: Seiten und Probleme eines .tns-Dokuments ordnen ----------
   Nutzt die Hilfen aus index.html ($, el, esc, api, toast, error, dialog, kl, S, IS_MAC, load, updateToolbar).
   Gespeichert wird erst mit „Sichern“; vorher legt die App eine Sicherung des Originals an. */
'use strict';
const SORT = (() => {
  const view = $('#sorter'), body = $('#srtbody'), list = $('#srtlist'), info = $('#srtinfo');
  const APPS = {
    'Calculator': ['×÷', '#6b6f9e'], 'Graphs': ['ƒ', '#2f8fe0'], 'Geometry': ['△', '#2b5cab'],
    'Lists & Spreadsheet': ['▦', '#0f9c8c'], 'Data & Statistics': ['▮▮', '#c23a98'], 'Notes': ['≡', '#ec8424'],
    'Python': ['Py', '#3a76b8'], 'PythonShell': ['>>>', '#3a76b8'], 'Program Editor': ['{ }', '#7a7f87'],
    'Question': ['?', '#8e5bd0'], 'Vernier DataQuest': ['◔', '#6ea728'], 'ScriptApp': ['Lua', '#7a7f87'], 'Empty': ['·', '#a1a1a6']
  };
  const APP_NAME = { PythonShell: 'Python Shell', ScriptApp: 'Widget', Empty: 'Blank Page' };
  const appName = a => APP_NAME[a] || a;

  let open = false, doc = null, probs = [], sel = new Set(), anchor = null, hist = [], pos = -1, saved = '', busy = false;
  let drag = null, nextId = 1;

  /* ---------- Zustand ---------- */
  // probs: [{ id, name, orig, pages: [{ id: "p:c", src: [p, c], apps, text }] }]
  function fromDoc(d){
    doc = d;
    probs = d.problems.map((p, i) => ({ id: nextId++, name: /^Problem \d+$/.test(p.name) ? '' : p.name, orig: i,
      pages: p.pages.map((g, j) => ({ id: i + ':' + j, src: [i, j], apps: g.apps, text: g.text })) }));
    sel.clear(); anchor = null;
    hist = []; pos = -1; snapshot(); saved = planKey();
  }
  const plan = () => probs.filter(p => p.pages.length).map(p => ({ name: p.name.trim(), pages: p.pages.map(g => g.src) }));
  const planKey = () => JSON.stringify(plan());
  const dirty = () => !!doc && planKey() !== saved;
  const allPages = () => probs.flatMap(p => p.pages);
  const pageById = id => { for (const p of probs) { const i = p.pages.findIndex(g => g.id === id); if (i >= 0) return { p, i, g: p.pages[i] }; } return null; };
  // Aus welchem alten Problem ein neues Problem Kopf und Variablen bekommt: das, aus dem die meisten Seiten stammen
  function baseOf(p){
    const n = new Map(); for (const g of p.pages) n.set(g.src[0], (n.get(g.src[0]) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? p.orig;
  }
  const origName = i => (doc.problems[i] && !/^Problem \d+$/.test(doc.problems[i].name)) ? `“${doc.problems[i].name}”` : `Problem ${i + 1}`;

  /* ---------- Rückgängig ---------- */
  function snapshot(){
    hist = hist.slice(0, pos + 1);
    hist.push(JSON.stringify(probs.map(p => ({ ...p, pages: p.pages.map(g => g.id) }))));
    if (hist.length > 200) hist.shift();
    pos = hist.length - 1;
  }
  function restore(k){
    const map = new Map(allPagesEver.map(g => [g.id, g]));
    probs = JSON.parse(hist[k]).map(p => ({ ...p, pages: p.pages.map(id => map.get(id)) }));
    pos = k;
    for (const id of [...sel]) if (!pageById(id)) sel.delete(id);
    render();
  }
  let allPagesEver = [];
  function change(fn){ fn(); snapshot(); render(); }
  const undo = () => { if (pos > 0) restore(pos - 1); };
  const redo = () => { if (pos < hist.length - 1) restore(pos + 1); };

  /* ---------- Öffnen, Schließen, Sichern ---------- */
  async function show(path){
    if (open && doc && doc.path === path) return;
    if (open && !await askSave()) return;
    setBusy('Reading document …');
    open = true; document.body.classList.add('srt'); view.hidden = false; updateToolbar();
    list.replaceChildren(); $('#srttitle').textContent = base(path); $('#srtwhere').textContent = '';
    try {
      const d = await api('docOpen', { path });
      allPagesEver = [];
      fromDoc(d);
      allPagesEver = allPages();
      render();
    } catch (e) { open = false; hideView(); setBusy(''); return error(e); }
    setBusy('');
    body.focus({ preventScroll: true });
  }
  function hideView(){ document.body.classList.remove('srt'); view.hidden = true; updateToolbar(); }
  async function hide(){
    if (!open || busy) return;
    if (!await askSave()) return;
    if (doc) api('docClose', { token: doc.token }).catch(() => {});
    open = false; doc = null; probs = []; hideView(); load(true);
  }
  // true: weiter (gesichert oder verworfen), false: abbrechen
  async function askSave(){
    if (!dirty()) return true;
    const r = await dialog({ title: 'Save changes?', html: `Save the new order in “${esc(doc.name)}”?`,
      buttons: [{ label: 'Discard', value: 'drop' }, { label: 'Cancel', value: false }, { label: 'Save', value: 'save', primary: true }] });
    if (r === 'drop') return true;
    if (r === 'save') return save(false);
    return false;
  }
  async function save(asCopy){
    if (!doc || busy) return false;
    if (!asCopy && !dirty()) { toast('There are no changes to save.'); return true; }
    const pl = plan();
    if (!pl.length) { await error(new Error('A document needs at least one page.')); return false; }
    const empty = probs.filter(p => !p.pages.length).length;
    setBusy(asCopy ? 'Saving a copy …' : doc.onCalc ? 'Saving to the calculator …' : 'Saving …');
    try {
      const r = await api('docSave', { token: doc.token, path: doc.path, plan: pl, asCopy });
      const where = r.onCalc ? ' to the calculator' : '';
      fromDoc(r); allPagesEver = allPages(); render();
      toast(asCopy ? `Saved a copy of “${r.name}”${where}.` : `Saved “${r.name}”${where}. The original is in Backups.`);
      if (empty) setTimeout(() => toast(plural(empty, 'empty problem was', 'empty problems were') + ' skipped.'), 2700);
      return true;
    } catch (e) { await error(e); return false; }
    finally { setBusy(''); }
  }
  function setBusy(text){
    busy = !!text;
    $('#srtbusy').hidden = !text; $('#srtbusy span').textContent = text || '';
    view.querySelectorAll('#sorthdr button').forEach(b => { if (b.id !== 'srtback') b.disabled = busy || (b.dataset.need && !need(b.dataset.need)); });
  }
  const need = what => what === 'undo' ? pos > 0 : what === 'redo' ? pos < hist.length - 1 : what === 'save' ? dirty() : what === 'sel' ? sel.size > 0 : true;

  /* ---------- Anzeige ---------- */
  function badge(a){ const [g, c] = APPS[a] || [a.slice(0, 2), '#7a7f87']; return `<span class="app" style="background:${c}" title="${esc(appName(a))}">${esc(g)}</span>`; }
  function render(){
    if (!doc) return;
    $('#srttitle').textContent = doc.name;
    $('#srtwhere').textContent = doc.onCalc ? 'on the calculator' : 'on the computer';
    const keepScroll = body.scrollTop;
    list.replaceChildren();
    probs.forEach((p, pi) => {
      const sec = el('section', 'prb'); sec.dataset.pid = p.id;
      const b = baseOf(p);
      sec.innerHTML = `<div class="phd" draggable="true" title="Drag to move the problem"><span class="grip">⋮⋮</span>
        <span class="pname" title="Click to rename">${esc(p.name || 'Problem ' + (pi + 1))}</span>
        <span class="pcount">${plural(p.pages.length, 'page', 'pages')}</span>
        <button class="pdel" title="Remove this problem and its pages">Remove Problem</button></div><div class="pgrid"></div>`;
      const grid = sec.querySelector('.pgrid');
      if (!p.pages.length) grid.appendChild(el('div', 'pempty', 'Drop pages here'));
      p.pages.forEach((g, gi) => {
        const t = el('div', 'tile' + (sel.has(g.id) ? ' sel' : ''));
        t.draggable = true; t.dataset.id = g.id; t.tabIndex = -1;
        const guest = g.src[0] !== b;
        const moved = g.src[0] !== pi || g.src[1] !== gi;
        t.title = `Previously page ${g.src[0] + 1}.${g.src[1] + 1}` + (guest ? `\nFrom ${origName(g.src[0])}. Its variables stay there.` : '');
        t.innerHTML = `<div class="th">${g.apps.map(badge).join('')}<span>${esc(g.apps.map(appName).join(' + '))}</span></div>
          <div class="tx">${esc(g.text || '')}</div>${guest ? '<span class="guest">⚠ Variables</span>' : ''}<span class="tn${moved ? ' mv' : ''}">${pi + 1}.${gi + 1}</span>`;
        grid.appendChild(t);
      });
      list.appendChild(sec);
    });
    const zone = el('div', '', '+ New Problem <small>Click or drop pages here</small>'); zone.id = 'srtnewzone';
    list.appendChild(zone);
    body.scrollTop = keepScroll;
    renderInfo();
  }
  function renderInfo(){
    const n = allPages().length, guests = probs.reduce((k, p) => { const b = baseOf(p); return k + p.pages.filter(g => g.src[0] !== b).length; }, 0);
    const parts = [`${plural(probs.filter(p => p.pages.length).length, 'problem', 'problems')} · ${plural(n, 'page', 'pages')}`];
    if (sel.size) parts.push(`${sel.size} selected`);
    parts.push(dirty() ? '<b>Unsaved changes</b>' : 'Saved');
    let html = parts.map(x => `<span>${x}</span>`).join('');
    if (doc.onCalc) html += '<span>Close the document on the calculator before saving it here.</span>';
    if (guests) html += `<span class="warn">⚠ ${plural(guests, 'page came', 'pages came')} from another problem. Variables stay in the original problem. You may need to recalculate.</span>`;
    info.innerHTML = html;
    setBusy(busy ? $('#srtbusy span').textContent : '');
  }
  function updateSel(){
    list.querySelectorAll('.tile').forEach(t => t.classList.toggle('sel', sel.has(t.dataset.id)));
    renderInfo();
  }

  /* ---------- Bearbeiten ---------- */
  // Ausgewählte Seiten (in Dokumentreihenfolge) an Stelle idx von Problem pid setzen
  function movePages(ids, pid, idx){
    const set = new Set(ids), moving = allPages().filter(g => set.has(g.id));
    if (!moving.length) return;
    const target = probs.find(p => p.id === pid); if (!target) return;
    // Index um die Seiten verringern, die vor idx im Zielproblem stehen und mitwandern
    const before = target.pages.slice(0, idx).filter(g => set.has(g.id)).length;
    change(() => {
      for (const p of probs) p.pages = p.pages.filter(g => !set.has(g.id));
      target.pages.splice(Math.max(0, idx - before), 0, ...moving);
    });
    sel = new Set(ids);
    updateSel();
  }
  function newProblem(ids){
    const p = { id: nextId++, name: '', orig: null, pages: [] };
    change(() => { probs.push(p); });
    if (ids && ids.length) movePages(ids, p.id, 0);
    list.querySelector(`[data-pid="${p.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return p;
  }
  function removePages(ids){
    if (!ids.length) return;
    const set = new Set(ids);
    change(() => { for (const p of probs) p.pages = p.pages.filter(g => !set.has(g.id)); });
    sel.clear(); updateSel();
    toast(`${plural(ids.length, 'page', 'pages')} removed. Undo with ${kl('⌘Z')}.`);
  }
  function removeProblem(pid){
    const p = probs.find(x => x.id === pid); if (!p) return;
    change(() => { probs = probs.filter(x => x !== p); });
    for (const g of p.pages) sel.delete(g.id);
    updateSel();
    toast(`Problem with ${plural(p.pages.length, 'page', 'pages')} removed. Undo with ${kl('⌘Z')}.`);
  }
  function moveProblem(pid, idx){
    const i = probs.findIndex(p => p.id === pid); if (i < 0) return;
    if (idx === i || idx === i + 1) return;
    change(() => { const [p] = probs.splice(i, 1); probs.splice(idx > i ? idx - 1 : idx, 0, p); });
  }
  // Mit ⌥ und den Pfeiltasten: Auswahl um eine Stelle verschieben (auch über Problemgrenzen)
  function nudge(dir){
    if (!sel.size) return;
    const ids = allPages().filter(g => sel.has(g.id)).map(g => g.id);
    const first = pageById(ids[0]), last = pageById(ids[ids.length - 1]);
    const pi = probs.indexOf(dir < 0 ? first.p : last.p);
    if (dir < 0) {
      if (first.i > 0) return movePages(ids, first.p.id, first.i - 1);
      if (pi > 0) return movePages(ids, probs[pi - 1].id, probs[pi - 1].pages.length);
    } else {
      const after = last.i + 2;
      if (last.i < last.p.pages.length - 1) return movePages(ids, last.p.id, after);
      if (pi < probs.length - 1) return movePages(ids, probs[pi + 1].id, 0);
    }
  }
  function rename(pid){
    const sec = list.querySelector(`[data-pid="${pid}"]`), p = probs.find(x => x.id === pid);
    if (!sec || !p) return;
    const span = sec.querySelector('.pname'), inp = el('input', 'pin');
    inp.value = p.name; inp.placeholder = 'Problem ' + (probs.indexOf(p) + 1); inp.maxLength = 60; inp.spellcheck = false;
    span.replaceWith(inp); inp.focus(); inp.select();
    sec.querySelector('.phd').draggable = false;
    let done = false;
    const finish = ok => {
      if (done) return; done = true;
      const v = inp.value.replace(/\s+/g, ' ').trim();
      if (ok && v !== p.name) change(() => { p.name = v; }); else render();
      body.focus({ preventScroll: true });
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('mousedown', e => e.stopPropagation());
  }

  /* ---------- Maus: Auswahl, Kontextmenü ---------- */
  list.addEventListener('mousedown', e => {
    const t = e.target.closest('.tile');
    if (!t) { if (!e.target.closest('.phd') && e.button === 0) { sel.clear(); updateSel(); } return; }
    body.focus({ preventScroll: true });
    const id = t.dataset.id, order = allPages().map(g => g.id);
    if (e.button === 2) { if (!sel.has(id)) { sel = new Set([id]); anchor = id; updateSel(); } return; }
    if (e.shiftKey && anchor && order.includes(anchor)) {
      const a = order.indexOf(anchor), b = order.indexOf(id);
      if (!(e.metaKey || e.ctrlKey)) sel.clear();
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(order[i]);
    } else if (e.metaKey || e.ctrlKey) { sel.has(id) ? sel.delete(id) : sel.add(id); anchor = id; }
    else if (!sel.has(id)) { sel = new Set([id]); anchor = id; }
    updateSel();
  });
  list.addEventListener('click', e => {
    const t = e.target.closest('.tile');
    if (t && !e.shiftKey && !e.metaKey && !e.ctrlKey && sel.size > 1 && !drag) { sel = new Set([t.dataset.id]); anchor = t.dataset.id; updateSel(); }
    const sec = e.target.closest('.prb');
    if (e.target.closest('.pname') && sec) rename(+sec.dataset.pid);
    if (e.target.closest('.pdel') && sec) removeProblem(+sec.dataset.pid);
    if (e.target.closest('#srtnewzone')) newProblem();
  });
  function sortMenu(items, x, y){
    closeMenu();
    const m = el('div', 'menu');
    for (const it of items) {
      if (it === '-') { m.appendChild(el('div', 'msep')); continue; }
      const mi = el('div', 'mi' + (it.off ? ' dis' : ''), `<span>${esc(it.label)}</span><span class="k">${esc(kl(it.key || ''))}</span>`);
      mi.addEventListener('mouseup', ev => { ev.stopPropagation(); if (it.off) return; closeMenu(); it.run(); });
      m.appendChild(mi);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
    m.addEventListener('mousedown', ev => ev.stopPropagation());
    openMenu = { el: m };
  }
  view.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    if (busy || e.target.closest('input')) return;
    const t = e.target.closest('.tile'), sec = e.target.closest('.prb');
    if (t) {
      const ids = allPages().filter(g => sel.has(g.id)).map(g => g.id), cur = pageById(ids[0]).p;
      const n = ids.length === 1 ? 'Page' : 'Pages';
      const items = [{ label: `Move ${n} to New Problem`, run: () => newProblem(ids) }, '-'];
      probs.forEach((p, i) => { if (p !== cur || ids.some(id => pageById(id).p !== p)) items.push({ label: `Move to End of ${p.name || 'Problem ' + (i + 1)}`, run: () => movePages(ids, p.id, p.pages.length) }); });
      items.push('-', { label: 'Move One Step Earlier', key: '⌥←', run: () => nudge(-1) }, { label: 'Move One Step Later', key: '⌥→', run: () => nudge(1) },
        '-', { label: `Remove ${n}`, key: '⌫', run: () => removePages(ids) });
      return sortMenu(items, e.clientX, e.clientY);
    }
    if (sec) {
      const pid = +sec.dataset.pid, i = probs.findIndex(p => p.id === pid);
      return sortMenu([{ label: 'Rename', run: () => rename(pid) }, '-',
        { label: 'Move Up', off: i === 0, run: () => moveProblem(pid, i - 1) }, { label: 'Move Down', off: i === probs.length - 1, run: () => moveProblem(pid, i + 2) },
        '-', { label: 'Remove Problem', run: () => removeProblem(pid) }], e.clientX, e.clientY);
    }
    sortMenu([{ label: 'New Problem', run: () => newProblem() }, { label: 'Select All Pages', key: '⌘A', run: selectAll }], e.clientX, e.clientY);
  });
  function selectAll(){ sel = new Set(allPages().map(g => g.id)); updateSel(); }

  /* ---------- Ziehen & Ablegen ---------- */
  const clearIns = () => list.querySelectorAll('.ins-before,.ins-after,.drop').forEach(x => x.classList.remove('ins-before', 'ins-after', 'drop'));
  list.addEventListener('dragstart', e => {
    if (busy) return e.preventDefault();
    const t = e.target.closest && e.target.closest('.tile');
    if (t) {
      if (!sel.has(t.dataset.id)) { sel = new Set([t.dataset.id]); anchor = t.dataset.id; updateSel(); }
      drag = { kind: 'pages', ids: allPages().filter(g => sel.has(g.id)).map(g => g.id) };
      list.querySelectorAll('.tile.sel').forEach(x => x.classList.add('dragging'));
    } else if (e.target.closest && e.target.closest('.phd')) {
      const sec = e.target.closest('.prb');
      drag = { kind: 'prob', pid: +sec.dataset.pid };
      sec.classList.add('dragging');
    } else return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', 'nspire-seiten');
  });
  list.addEventListener('dragend', () => { drag = null; clearIns(); list.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
  // Wohin würde jetzt abgelegt? { pid, idx, mark, cls } oder { newProb } oder { probIdx }
  function target(e){
    if (!drag) return null;
    if (drag.kind === 'pages') {
      if (e.target.closest('#srtnewzone')) return { newProb: true, mark: $('#srtnewzone'), cls: 'drop' };
      const sec = e.target.closest('.prb'); if (!sec) return null;
      const p = probs.find(x => x.id === +sec.dataset.pid);
      const t = e.target.closest('.tile');
      if (t) {
        const i = p.pages.findIndex(g => g.id === t.dataset.id), r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
        return { pid: p.id, idx: i + (after ? 1 : 0), mark: t, cls: after ? 'ins-after' : 'ins-before' };
      }
      // Freie Fläche im Problem: hinter die nächstgelegene Kachel davor (oder ans Ende)
      const tiles = [...sec.querySelectorAll('.tile')];
      let idx = p.pages.length;
      for (let i = 0; i < tiles.length; i++) {
        const r = tiles[i].getBoundingClientRect();
        if (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2)) { idx = i; break; }
      }
      return { pid: p.id, idx, mark: idx < tiles.length ? tiles[idx] : tiles[tiles.length - 1] || sec.querySelector('.pgrid'), cls: idx < tiles.length ? 'ins-before' : tiles.length ? 'ins-after' : 'drop' };
    }
    const sec = e.target.closest('.prb');
    if (!sec) return e.target.closest('#srtnewzone') ? { probIdx: probs.length, mark: list.querySelector('.prb:last-of-type'), cls: 'ins-after' } : null;
    const i = probs.findIndex(x => x.id === +sec.dataset.pid), r = sec.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    return { probIdx: i + (after ? 1 : 0), mark: sec, cls: after ? 'ins-after' : 'ins-before' };
  }
  list.addEventListener('dragover', e => {
    const t = target(e); clearIns();
    if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    if (t.mark) t.mark.classList.add(t.cls);
    // Beim Ziehen an den Rand mitrollen
    const r = body.getBoundingClientRect();
    if (e.clientY < r.top + 40) body.scrollTop -= 14; else if (e.clientY > r.bottom - 40) body.scrollTop += 14;
  });
  list.addEventListener('drop', e => {
    const t = target(e), d = drag; clearIns();
    if (!t || !d) return;
    e.preventDefault(); e.stopPropagation();
    if (d.kind === 'pages') { if (t.newProb) newProblem(d.ids); else movePages(d.ids, t.pid, t.idx); }
    else moveProblem(d.pid, t.probIdx);
    drag = null;
  });

  /* ---------- Tastatur ---------- */
  view.addEventListener('keydown', e => {
    if (!open || document.querySelector('.modal') || e.target.closest('input')) return;
    const m = IS_MAC ? e.metaKey : e.ctrlKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const handled = () => { e.preventDefault(); e.stopPropagation(); };
    if (m && k === 'z') { handled(); return e.shiftKey ? redo() : undo(); }
    if (m && k === 'y') { handled(); return redo(); }
    if (m && k === 's') { handled(); return save(e.shiftKey); }
    if (m && k === 'a') { handled(); return selectAll(); }
    if (busy) return;
    if (k === 'Escape') { handled(); if (openMenu) return closeMenu(); if (sel.size) { sel.clear(); return updateSel(); } return hide(); }
    if ((k === 'Backspace' || k === 'Delete') && sel.size) { handled(); return removePages(allPages().filter(g => sel.has(g.id)).map(g => g.id)); }
    if (e.altKey && (k === 'ArrowLeft' || k === 'ArrowUp')) { handled(); return nudge(-1); }
    if (e.altKey && (k === 'ArrowRight' || k === 'ArrowDown')) { handled(); return nudge(1); }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)) {
      handled();
      const order = allPages().map(g => g.id); if (!order.length) return;
      let i = anchor && order.includes(anchor) ? order.indexOf(anchor) : -1;
      if (k === 'ArrowLeft') i = Math.max(0, i - 1);
      else if (k === 'ArrowRight') i = Math.min(order.length - 1, i + 1);
      else if (k === 'Home') i = 0;
      else if (k === 'End') i = order.length - 1;
      else {
        // ↑/↓: erste Seite im vorigen/nächsten Problem
        const cur = i >= 0 ? probs.indexOf(pageById(order[i]).p) : -1, step = k === 'ArrowUp' ? -1 : 1;
        for (let j = cur + step; j >= 0 && j < probs.length; j += step) if (probs[j].pages.length) { i = order.indexOf(probs[j].pages[0].id); break; }
        if (i < 0) i = 0;
      }
      const id = order[i];
      if (e.shiftKey) sel.add(id); else sel = new Set([id]);
      anchor = id; updateSel();
      list.querySelector(`.tile[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  });

  /* ---------- Knöpfe ---------- */
  $('#srtback').addEventListener('click', () => hide());
  $('#srtundo').addEventListener('click', undo);
  $('#srtredo').addEventListener('click', redo);
  $('#srtnew').addEventListener('click', () => newProblem(sel.size ? allPages().filter(g => sel.has(g.id)).map(g => g.id) : null));
  $('#srtdel').addEventListener('click', () => removePages(allPages().filter(g => sel.has(g.id)).map(g => g.id)));
  $('#srtcopy').addEventListener('click', () => save(true));
  $('#srtsave').addEventListener('click', () => save(false));
  $('#srtbackups').addEventListener('click', () => api('docBackups').catch(error));

  return {
    show, hide, save, undo, redo, selectAll,
    get open(){ return open; },
    get busy(){ return busy; },
    canSave: () => open && dirty() && !busy,
    canUndo: () => open && pos > 0 && !busy,
    canRedo: () => open && pos < hist.length - 1 && !busy,
    canCopy: () => open && !!doc && !busy,
    // Ist die Datei auf dem Rechner und dieser weg, lässt sich nur eine Kopie sichern – aber nicht dort
    statusChanged(){ if (open && doc && doc.onCalc && !calcReady()) toast('Calculator disconnected. Reconnect it to save changes.'); }
  };
})();
