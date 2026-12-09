// Tasten des TI-Nspire CX II und die Übersetzung von Text in Tastendrücke.
//
// Die Tastencodes stammen aus keysnsp.h von libticalcs (TILP/tilibs, GPL-2.0-or-later).
// Diese Datei steht unter GPL-3.0-or-later.
'use strict';

// Ein Code besteht aus drei Bytes: Zeichen, Taste, Zusatz (0x04/0x03/0x07 für ctrl/shift)
const KEYS = {
  ESC: 0x1B9600, CTRL_ESC: 0x00EF00, TAB: 0x099500, SHIFT_TAB: 0x7C9500, CTRL_TAB: 0x00ED00,
  HOME: 0x00FD00, CTRL_HOME: 0x00FE00, CTRL_ON: 0x00F000,     // CTRL_HOME = Taste „doc“, CTRL_ON = ausschalten
  MENU: 0x003600, CTRL_MENU: 0x00CE00, CLICK: 0x00AD00, CTRL_CLICK: 0x00AC00,
  LEFT: 0x000700, RIGHT: 0x002700, UP: 0x001700, DOWN: 0x003700,
  SHIFT_LEFT: 0x00F100, SHIFT_RIGHT: 0x00F200, SHIFT_UP: 0x00F300, SHIFT_DOWN: 0x00F400,
  CTRL_LEFT: 0x00DA00, CTRL_RIGHT: 0x00DB00, CTRL_UP: 0x00DC00, CTRL_DOWN: 0x00DD00,
  // CTRL_BACK_SPACE ohne Zusatz-Byte: mit 0x04 (wie in keysnsp.h) bleibt „ctrl“ auf dem Rechner eingerastet
  ENTER: 0x0D1000, CTRL_ENTER: 0x00A600, BACK_SPACE: 0x081500, CTRL_BACK_SPACE: 0x00E300, NEW_LINE: 0x000A00,
  VAR: 0x00AF00, CTRL_VAR: 0x00A800, CATALOG: 0x009100, CTRL_CATALOG: 0x00EE00,
  TEMPLATE: 0x00E100,                                            // öffnet die Vorlagen-Auswahl
  SQUARE: 0x009300, CTRL_SQUARE: 0x009200, CTRL_SLASH: 0x00E200, CTRL_POWER: 0x00EB00, NEG: 0xB13000, CTRL_NEG: 0x00AE00,
  E_POWER: 0x00CA00, CTRL_E_POWER: 0x00A900, TEN_POWER: 0x00EC00, CTRL_TEN_POWER: 0x009400, EXP: 0x00A400,
  CTRL_LEFT_PAREN: 0x00E700, CTRL_RIGHT_PAREN: 0x00E500, IMAGINARY: 0x00A200, FLAG: 0x00A700, CTRL_FLAG: 0x00F800, CTRL_SPACE: 0x00CD00,
  CTRL_PLUS: 0x00DF00, CTRL_MINUS: 0x00E000,
  CTRL_0: 0x00D000, CTRL_1: 0x00D100, CTRL_2: 0x00D200, CTRL_3: 0x00D300, CTRL_4: 0x00D400,
  CTRL_5: 0x00D500, CTRL_6: 0x00D600, CTRL_7: 0x00D700, CTRL_8: 0x00D800, CTRL_9: 0x00D900,
  CTRL_B: 0x02B100, CTRL_C: 0x03B200, CTRL_D: 0x04B300, CTRL_E: 0x05B400, CTRL_F: 0x06B500, CTRL_G: 0x07B600,
  CTRL_H: 0x08B700, CTRL_I: 0x09B800, CTRL_J: 0x0AB900, CTRL_K: 0x0BBA00, CTRL_L: 0x0CBB00, CTRL_M: 0x0DBC00,
  CTRL_N: 0x0EBD00, CTRL_O: 0x0FBE00, CTRL_P: 0x10BF00, CTRL_Q: 0x11C000, CTRL_R: 0x12C100, CTRL_S: 0x13C200,
  CTRL_T: 0x14C300, CTRL_U: 0x15C400, CTRL_V: 0x16C500, CTRL_W: 0x17C600, CTRL_X: 0x18C700, CTRL_Y: 0x19C800,
  CTRL_Z: 0x1AC900
};

// Ein Tastendruck ist entweder ein Tastenname (siehe oben) oder { cp: Unicode-Nummer } für ein beliebiges Zeichen
const isTypable = cp => cp >= 0x20 && cp <= 0xFFFD && !(cp >= 0x7F && cp < 0xA0) && !(cp >= 0xD800 && cp <= 0xF8FF) && cp !== 0xFEFF && !(cp >= 0x200B && cp <= 0x200F) && !(cp >= 0xFE00 && cp <= 0xFE0F);

function charStroke(ch){
  if (ch === '\n') return 'ENTER';
  if (ch === '\t') return 'TAB';
  const cp = ch.codePointAt(0);
  return isTypable(cp) ? { cp } : null;
}

/* ---------- Mathematik-Modus ----------
   Auf dem Rechner öffnet „^“ ein Hochstell-Feld, in dem alles Weitere landet, bis man es mit → verlässt.
   Deshalb wird nach jedem Exponenten ein → eingefügt. Klammern schließt der Rechner selbst;
   ein getipptes „)“ springt nur darüber hinweg. */
const REPLACE = [[/[·×⋅∙]/g, '*'], [/÷/g, '/'], [/[−–]/g, '-'], [/²/g, '^2'], [/³/g, '^3'], [/\*\*/g, '^'],
  [/√\s*\(/g, 'sqrt('], [/√\s*([\p{L}\p{N}.]+)/gu, 'sqrt($1)']];

const isIdent = ch => /[\p{L}\p{N}_.]/u.test(ch || '');
// Ende der Klammergruppe, die bei i beginnt (hinter der schließenden Klammer), sonst Textende
function groupEnd(s, i){
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(') depth++;
    else if (s[j] === ')' && --depth === 0) return j + 1;
  }
  return s.length;
}
// Wie weit reicht der Exponent, der bei i beginnt? Vorzeichen, Zahl/Name/Funktion/Klammer und weitere Potenzen
function operandEnd(s, i){
  let j = i;
  while (s[j] === '-' || s[j] === '+') j++;
  if (s[j] === '(') j = groupEnd(s, j);
  else if (isIdent(s[j])) {
    // Zahl: nur Ziffern und Punkt („2x“ ist 2 und danach x); Name: Buchstaben und Ziffern
    const re = /[0-9.]/.test(s[j]) ? /[0-9.]/ : /[\p{L}\p{N}_]/u;
    while (j < s.length && re.test(s[j])) j++;
    if (s[j] === '(') j = groupEnd(s, j);
  } else if (j < s.length) j++;
  if (s[j] === '^') j = operandEnd(s, j + 1);
  return j;
}

const BEFORE_SIGN = new Set(['', '(', '[', '{', ',', ';', '=', '+', '-', '*', '/', '^', '<', '>', '≤', '≥', '≠', '|', ':', '→']);

function mathLine(line, out){
  for (const [re, to] of REPLACE) line = line.replace(re, to);
  const s = [...line.trim()];
  const walk = (from, to, prev) => {
    for (let i = from; i < to; i++) {
      const ch = s[i];
      if (ch === '^') {
        let a = i + 1; while (s[a] === ' ') a++;
        const end = Math.min(operandEnd(s, a), to);
        out.push({ cp: 94 });
        if (end > a) {
          // „x^(n+1)“: die äußeren Klammern braucht das Hochstell-Feld nicht
          const wrapped = s[a] === '(' && s[end - 1] === ')' && groupEnd(s, a) === end && end - a > 2;
          walk(wrapped ? a + 1 : a, wrapped ? end - 1 : end, '^');
          out.push('RIGHT');
          prev = 'x'; i = end - 1;
        } else prev = '^';
        continue;
      }
      // Vorzeichen ist auf dem Rechner eine eigene Taste – „−“ am Anfang würde „Ans −“ ergeben
      if (ch === '-' && BEFORE_SIGN.has(prev) && !(prev === '-')) { out.push('NEG'); prev = '-'; continue; }
      out.push(charStroke(ch) || { bad: ch });
      if (ch !== ' ') prev = ch;
    }
  };
  walk(0, s.length, '');
}

// Text → Liste von Tastendrücken. mode: 'math' (Rechnung/Formel) oder 'text' (genau so tippen).
// bad enthält Zeichen, die der Rechner nicht tippen kann – dann darf nichts gesendet werden.
function textToStrokes(text, { mode = 'math', enterAtEnd = false } = {}){
  const lines = String(text).replace(/\r\n?/g, '\n').normalize('NFC').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out = [];
  lines.forEach((line, n) => {
    if (n) out.push('ENTER');
    if (mode === 'math') mathLine(line, out);
    else for (const ch of line) out.push(charStroke(ch) || { bad: ch });
  });
  if (enterAtEnd && out.length) out.push('ENTER');
  const bad = [...new Set(out.filter(k => k && k.bad !== undefined).map(k => k.bad))];
  return { strokes: bad.length ? [] : out, bad };
}

// Prüft einen Tastendruck, der von der Oberfläche kommt
function checkStroke(k){
  if (typeof k === 'string') {
    if (!Object.prototype.hasOwnProperty.call(KEYS, k)) throw new Error('Unknown key: ' + k);
    return k;
  }
  if (k && Number.isInteger(k.cp) && isTypable(k.cp)) return { cp: k.cp };
  throw new Error('The calculator cannot type this character.');
}

module.exports = { KEYS, textToStrokes, charStroke, checkStroke };
