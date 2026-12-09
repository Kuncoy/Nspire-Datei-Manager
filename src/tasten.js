/* ---------- Tastenfeld wie auf dem TI-Nspire CX II-T CAS ----------
   Jede Taste hat eine Hauptfunktion und oft eine ctrl-Funktion (rot darüber).
   Funktion: 'NAME'            Taste des Rechners (siehe electron/keys.js)
             { t: 'x' }        Zeichen tippen
             { seq: [...] }    mehrere Tasten mit kurzer Pause dazwischen
             { pick: [...] }   Auswahlliste in der App: [Beschriftung, Funktion]
             { mod: 'CTRL' }   gilt für die nächste Taste
             { off: true }     Rechner ausschalten (mit Rückfrage)
             { no: 'Text' }    geht nicht über das Kabel */
'use strict';
const KEYPAD = (() => {
  const chars = s => s.split(' ').map(c => [c, { t: c }]);
  const letter = l => ({ label: l.toUpperCase(), main: { t: l }, letter: l, ctrl: l === 'a' ? null : 'CTRL_' + l.toUpperCase() });
  const digit = d => ({ label: d, main: { t: d }, ctrl: 'CTRL_' + d, dark: true });

  const TRIG = ['sin', 'cos', 'tan'].map(f => [f, { t: f + '(' }])
    .concat(['sin', 'cos', 'tan'].map(f => [f + '⁻¹', { t: 'arc' + f + '(' }]))
    .concat(['csc', 'sec', 'cot', 'sinh', 'cosh', 'tanh'].map(f => [f, { t: f + '(' }]));
  const left = [
    { label: 'esc', main: 'ESC', ctrl: 'CTRL_ESC', shift: 'CTRL_Y', red: '↶', title: 'Escape · Ctrl: undo · Shift: redo' },
    { icon: 'scratch', main: { seq: ['HOME', { t: 'a' }] }, ctrl: 'CTRL_S', red: 'save', title: 'Scratchpad · Ctrl: save document' },
    { label: 'tab', main: 'TAB', ctrl: 'CTRL_TAB', shift: 'SHIFT_TAB' }
  ];
  const right = [
    { label: '⌂ on', main: 'HOME', ctrl: { off: true }, red: 'off', title: 'Home · Ctrl: power off' },
    { label: 'doc ▾', main: 'CTRL_HOME', ctrl: 'CTRL_I', red: '+ page', title: 'Document menu · Ctrl: new page' },
    { label: 'menu', main: 'MENU', ctrl: 'CTRL_MENU', red: '☰▸', title: 'Menu · Ctrl: context menu' }
  ];
  const touch = {
    up: { label: '▲', main: 'UP', ctrl: 'CTRL_UP', shift: 'SHIFT_UP', red: '↗▦' },
    left: { label: '◀', main: 'LEFT', ctrl: 'CTRL_LEFT', shift: 'SHIFT_LEFT', red: '⇤' },
    right: { label: '▶', main: 'RIGHT', ctrl: 'CTRL_RIGHT', shift: 'SHIFT_RIGHT', red: '⇥' },
    down: { label: '▼', main: 'DOWN', ctrl: 'CTRL_DOWN', shift: 'SHIFT_DOWN', red: '▢✓' },
    click: { label: '✳︎', main: 'CLICK', ctrl: 'CTRL_CLICK', red: 'grab', title: 'Click · Ctrl: grab' }
  };

  // Fünf Spalten; eine Spalte mit zwei Tasten ist ein geteiltes Tastenpaar
  const middle = [
    [{ label: 'ctrl', main: { mod: 'CTRL' }, cls: 'ctrlkey', mod: 'CTRL' },
     { label: '⇧ shift', main: { mod: 'SHIFT' }, red: 'CAPS', ctrl: { mod: 'CAPS' }, mod: 'SHIFT' },
     null,
     { label: 'var', main: 'VAR', ctrl: 'CTRL_VAR', red: 'sto→' },
     { label: 'del', icon: 'delete', main: 'BACK_SPACE', ctrl: 'CTRL_BACK_SPACE', red: 'clear', title: 'Delete · Ctrl: clear input' }],
    [[{ label: '=', main: { t: '=' }, red: '|≠≥▸', ctrl: { pick: chars('| ≠ ≤ ≥ < > ⇒ ⇔') } },
      { label: 'trig ▸', main: { pick: TRIG }, red: '?', ctrl: { no: 'Open hints with Ctrl+trig on the calculator itself.' } }],
     digit('7'), digit('8'), digit('9'),
     [{ icon: 'template', main: 'TEMPLATE', red: ':=', ctrl: { t: ':=' }, title: 'Math templates · Ctrl: assignment' },
      { icon: 'book', main: 'CATALOG', red: '∞β°', ctrl: { pick: chars('∞ ° α β γ δ ε θ λ μ σ φ ω Δ Σ Ω') }, title: 'Catalog · Ctrl: special characters' }]],
    [[{ label: '^', main: { t: '^' }, ctrl: 'CTRL_POWER', red: 'ⁿ√x' }, { label: 'x²', main: 'SQUARE', ctrl: 'CTRL_SQUARE', red: '√', title: 'Square · Ctrl: square root' }],
     digit('4'), digit('5'), digit('6'),
     [{ label: '×', main: { t: '*' }, ctrl: { t: '"' }, red: '“a”' }, { label: '÷', main: { t: '/' }, ctrl: 'CTRL_SLASH', shift: { t: '\\' }, red: '▫⁄▫' }]],
    [[{ label: 'eˣ', main: 'E_POWER', ctrl: 'CTRL_E_POWER', red: 'ln' }, { label: '10ˣ', main: 'TEN_POWER', ctrl: 'CTRL_TEN_POWER', red: 'log' }],
     digit('1'), digit('2'), digit('3'),
     [{ label: '+', main: { t: '+' }, ctrl: 'CTRL_PLUS', red: '◐+', title: 'Plus · Ctrl: darken contrast' },
      { label: '−', main: { t: '-' }, ctrl: 'CTRL_MINUS', red: '◐−', title: 'Minus · Ctrl: lighten contrast' }]],
    [[{ label: '(', main: { t: '(' }, ctrl: 'CTRL_LEFT_PAREN', red: '[ ]' }, { label: ')', main: { t: ')' }, ctrl: 'CTRL_RIGHT_PAREN', red: '{ }' }],
     digit('0'),
     { label: '·', main: { t: '.' }, red: 'capture', ctrl: { no: 'Use the capture shortcut directly on the calculator.' }, dark: true },
     { label: '(−)', main: 'NEG', ctrl: 'CTRL_NEG', red: 'ans', dark: true },
     { label: 'enter', main: 'ENTER', ctrl: 'CTRL_ENTER', red: '≈' }]
  ];

  const alpha = [
    [{ label: 'EE', main: 'EXP' }, ...[...'abcdefg'].map(letter), { label: '?! ▸', main: { pick: chars('? ! $ ° \' % " : ; _ \\ & @') } }],
    [{ label: 'π ▸', cls: 'pi', main: { pick: [['π', { t: 'π' }], ['i', 'IMAGINARY'], ['θ', { t: 'θ' }], ['∞', { t: '∞' }], ['°', { t: '°' }]] } }, ...[...'hijklmn'].map(letter),
     { label: '⚑', main: 'FLAG', ctrl: 'CTRL_FLAG' }],
    [{ label: ',', main: { t: ',' } }, ...[...'opqrstu'].map(letter), { label: '↵', main: 'NEW_LINE' }],
    [null, letter('v'), letter('w'), { ...letter('x'), dark: true }, { ...letter('y'), dark: true }, { ...letter('z'), dark: true },
     { label: '⎵', main: { t: ' ' }, ctrl: 'CTRL_SPACE', ctrlLabel: '_', title: 'Space · Ctrl: underscore', span: 2 }]
  ];

  const ICONS = {
    scratch: '<svg viewBox="0 0 20 16"><path d="M2 15L7 1M5.5 15l5-14" stroke="currentColor" stroke-width="1.6"/><rect x="11.5" y="3" width="7" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M13 6h4M13.5 9.5h.1M16 9.5h.1M13.5 12h.1M16 12h.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    delete: '<span class="delete-label">del<svg viewBox="0 0 16 6" aria-hidden="true"><path d="M14 3H3m0 0 2-2M3 3l2 2" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></span>',
    template: '<svg viewBox="0 0 28 16"><path d="M1 4v8m7-8v8M12 1h-2v14h2m3-7h12" fill="none" stroke="currentColor" stroke-linecap="round"/><path d="M3 6h3v4H3zM19 2h4v3h-4zm0 9h4v3h-4z" fill="none" stroke="currentColor"/></svg>',
    book: '<svg viewBox="0 0 20 16"><path d="M10 3C8 1.5 5 1.5 1.5 2.5v11C5 12.500 8 12.5 10 14c2-1.5 5-1.5 8.500-.5v-11C15 1.5 12 1.5 10 3zm0 0v11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  };

  // Baut das Tastenfeld in „root“ auf; onKey bekommt die Beschreibung der gedrückten Taste
  function render(root, onKey){
    const defs = [];
    const make = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const key = (def, cls) => {
      const wrap = make('div', 'kw ' + (cls || ''));
      if (!def) return wrap;
      const red = make('span', 'red'); red.textContent = def.red || '';
      red.setAttribute('aria-hidden', 'true');
      const b = make('button', 'k' + (def.dark ? ' dark' : '') + (def.cls ? ' ' + def.cls : ''));
      const main = make('span', 'key-main');
      if (def.icon) {
        main.innerHTML = ICONS[def.icon];
        main.setAttribute('role', 'img');
        main.setAttribute('aria-label', def.title.split(' · ')[0]);
      } else main.textContent = def.label;
      b.append(main);
      if (def.ctrl) {
        b.classList.add('has-alt');
        const legend = def.ctrlLabel || def.red;
        const alternate = make('span', legend ? 'key-alt' : 'key-alt chord');
        alternate.textContent = legend || 'ctrl+' + def.label;
        b.append(alternate);
      }
      if (def.title) b.title = def.title;
      if (def.mod) { b.dataset.mod = def.mod; b.setAttribute('aria-pressed', 'false'); }
      if (def.letter) b.dataset.letter = def.letter;
      if (def.span) wrap.style.gridColumn = 'span ' + def.span;
      b.dataset.n = defs.push(def) - 1;
      wrap.append(red, b);
      return wrap;
    };
    const top = make('div', 'ktop'), l = make('div', 'kcol'), pad = make('div', 'touch'), r = make('div', 'kcol');
    left.forEach(d => l.append(key(d))); right.forEach(d => r.append(key(d)));
    const face = make('div', 'face');
    for (const [name, d] of Object.entries(touch)) {
      const w = key(d), b = w.querySelector('button');
      b.classList.add('t-' + name);
      face.append(b);
      if (name === 'click') b.prepend(w.querySelector('.red'));      // „grab“ steht in der Taste, wie beim Rechner
      else { w.className = 'tred r-' + name; pad.append(w); }
    }
    pad.append(face); top.append(l, pad, r);
    const mid = make('div', 'kmid');
    for (const row of middle) for (const cell of row) {
      if (Array.isArray(cell)) { const pair = make('div', 'pair'); cell.forEach(d => pair.append(key(d))); mid.append(pair); }
      else mid.append(key(cell));
    }
    const abc = make('div', 'kabc');
    for (const row of alpha) for (const d of row) abc.append(key(d));
    root.replaceChildren(top, mid, abc);
    root.addEventListener('mousedown', e => e.preventDefault());   // die Computertastatur bleibt beim Rechner
    const hit = e => { const b = e.target.closest('button[data-n]'); if (b) onKey(defs[b.dataset.n], b); };
    root.addEventListener('click', hit);
    // Am Mac gilt ctrl+Klick als Rechtsklick – hier ist es „ctrl und diese Taste“
    root.addEventListener('contextmenu', e => { e.preventDefault(); if (e.ctrlKey) hit(e); });
  }

  return { render, all: [...left, ...right, ...Object.values(touch), ...middle.flat(2), ...alpha.flat()].filter(Boolean) };
})();
