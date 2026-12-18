// Finds what the person means among everything on screen. Pure code, no clicking.
// Elements come from three places and look the same here:
//   { id, kind:'front'|'popup'|'taskbar'|'desktop'|'back', type, x, y, w, h, cx, cy, flags, name, alt, cls }
// find() -> { sure, items }. sure=false is only a close guess and is never clicked without asking.
const Fuse = require('./vendor/fuse.min.cjs');
const { ICONS } = require('./icons');
const { KIND, SAME } = require('./words');
const norm = (s) => String(s || '').replace(/[×✕✖⨯╳]/g, 'x').toLowerCase().normalize('NFKD').replace(/[̀-ͯ'’`]/g, '').replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const squash = (s) => norm(s).replace(/ /g, '');
// "Settings and more (Alt+F)" is called "Settings and more". The shortcut is not part of its name.
const bare = (s) => String(s || '').replace(/\s*[([](?:(?:(?:ctrl|alt|shift|win|cmd|control|⌘|⌥|⇧)\s*\+?\s*)+[^)\]]{0,14}|[a-z0-9<>,./;'\[\]\\-]|f\d{1,2}|esc|enter|space|del|delete|tab)[)\]]\s*$/i, '').replace(/\s+(?:keyboard shortcut\b.*|(?:(?:Ctrl|Alt|Shift)\+)+\S{1,9})$/, '').trim() || String(s || '');
const CLICKABLE = new Set(['Button', 'Hyperlink', 'TabItem', 'MenuItem', 'ListItem', 'TreeItem', 'CheckBox', 'RadioButton', 'ComboBox', 'Edit', 'SplitButton', 'DataItem', 'Slider', 'Spinner', 'Icon']);
const SKIP = new Set(['Group', 'Pane', 'Document', 'Window', 'TitleBar', 'ScrollBar', 'Separator', 'Thumb', 'Table', 'List', 'Tree', 'Tab', 'ToolBar', 'StatusBar', 'DataGrid', 'Custom', 'MenuBar']);
const EDITS = new Set(['Edit', 'ComboBox', 'Document', 'Spinner']);

// ---- Saying and writing the same thing ----------------------------------------------
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const MONTHS = 'january february march april may june july august september october november december'.split(' '), DAYS = 'monday tuesday wednesday thursday friday saturday sunday'.split(' ');
const PLAIN = { okay: 'ok', colour: 'color', favourite: 'favorite', favourites: 'favorites', centre: 'center', minimise: 'minimize', maximise: 'maximize', customise: 'customize', organise: 'organize', personalise: 'personalize', cancelled: 'canceled', theatre: 'theater', grey: 'gray', catalogue: 'catalog', dialogue: 'dialog', licence: 'license', percent: '', doctor: 'dr', mister: 'mr', versus: 'vs', apps: 'apps', season: 'season', episode: 'episode' };
const short = (s) => s.split(' ').map((w) => { const n = ONES.indexOf(w); if (n >= 0) return String(n); if (MONTHS.includes(w) || DAYS.includes(w)) return w.slice(0, 3); if (PLAIN[w] !== undefined) return PLAIN[w]; return w.replace(/^(\d{1,2})(st|nd|rd|th)$/, '$1').replace(/^0+(\d)/, '$1').replace(/^[es](\d+)$/, '$1'); }).filter(Boolean).join(' ');
// How a word sounds, for names speech recognition can't spell ("Victoria" / "Wistoria").
const sound = (s) => squash(s).replace(/ph/g, 'f').replace(/ck|q|c(?=[aou])|c$/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/x/g, 'ks').replace(/wh|w/g, 'v').replace(/z/g, 's').replace(/gh/g, 'g').replace(/th/g, 't').replace(/sh/g, 's').replace(/dg|j/g, 'g').replace(/y/g, 'i').replace(/(.)\1+/g, '$1').replace(/(?!^)[aeiouh]/g, '');
const SAID = new Map(); for (const ic of ICONS) for (const w of ic.say) { const k = norm(w); if (!SAID.has(k)) SAID.set(k, []); SAID.get(k).push(ic); }
const iconsFor = (q) => { const k = norm(q).replace(/ (?:icon|button|sign|symbol|logo|image)$/, ''); const hit = SAID.get(k) || SAID.get(k.replace(/^(?:the|a) /, '')); return hit || (ICONS.some((i) => i.cls.replace('_', ' ') === k) ? ICONS.filter((i) => i.cls.replace('_', ' ') === k) : []); };
const SAMES = new Map(); for (const g of SAME) for (const w of g) { const k = norm(w); SAMES.set(k, [...new Set([...(SAMES.get(k) || []), ...g.map(norm)])]); }

// ---- Geometry ---------------------------------------------------------------------------
const area = (e) => e.w * e.h, mid = (e) => ({ x: e.cx ?? e.x + e.w / 2, y: e.cy ?? e.y + e.h / 2 }), boxMid = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (a, b, pad = 4) => a.x >= b.x - pad && a.y >= b.y - pad && a.x + a.w <= b.x + b.w + pad && a.y + a.h <= b.y + b.h + pad;
function same(a, b) { // mostly the same spot on screen
  const o = overlap(a, b); if (!o) return false;
  // A card and a different button on it are two things; a button and its own label are one.
  const two = CLICKABLE.has(a.type) && CLICKABLE.has(b.type) && norm(a.name) !== norm(b.name);
  return o >= 0.6 * (two ? Math.max(area(a), area(b)) : Math.min(area(a), area(b)));
}
const reading = (list) => { // top to bottom in rows, left to right inside a row
  const rows = []; for (const e of list.slice().sort((a, b) => boxMid(a).y - boxMid(b).y)) { const r = rows[rows.length - 1]; if (r && boxMid(e).y - r.y < Math.min(r.h, e.h) * 0.6) r.items.push(e); else rows.push({ y: boxMid(e).y, h: e.h, items: [e] }); }
  return rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x));
};
function merge(list) {
  const out = []; for (const e of list.slice().sort((a, b) => CLICKABLE.has(b.type) - CLICKABLE.has(a.type) || area(a) - area(b))) if (!out.some((o) => same(o, e))) out.push(e);
  return reading(out);
}

// ---- One name against one element: how well it fits, 0..103 --------------------------------
function fit(q, k) { // both already norm()ed
  if (!q || !k) return 0; if (k === q) return 100;
  const sq = q.replace(/ /g, ''), sk = k.replace(/ /g, ''); if (sq === sk) return 98; const a = short(q), b = short(k); if (a && (a === b || a.replace(/ /g, '') === b.replace(/ /g, ''))) return 97;
  if (sq.length < 2) return 0; // one letter or digit must be the whole name: "f" is not "Alt+F"
  if (k.startsWith(q + ' ')) return 88; if (` ${k} `.includes(` ${q} `)) return 84; if (a.length > 1 && ` ${b} `.includes(` ${a} `)) return 83;
  if (sq.length >= 4) { const words = k.split(' '); for (let i = 0; i < words.length; i++) for (let j = i + 1, s = words[i]; s.length <= sq.length; s += words[j++]) { if (s === sq) return 82; if (j >= words.length) break; } if (words.some((w) => w.length > sq.length && (w.startsWith(sq) || w.endsWith(sq)))) return 72; }
  const qs = a.split(' '), ks = new Set(b.split(' ')); if (qs.length > 1 && qs.every((w) => ks.has(w))) return 78;
  return 0;
}
const prep = (els) => els.filter((e) => e.w > 3 && e.h > 3).map((e) => ({ ...e, k: norm(bare(e.name)), k2: norm(e.name), ka: norm(bare(e.alt || '')), ki: norm(String(e.aid || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/(?:^|[ _-])(?:btn|button|id|ctl|lbl|txt)(?=$|[ _-])/gi, ' ')) }));
const KINDTAIL = new RegExp(` (?:${Object.values(KIND).map((v) => v[0]).join('|').split('|').sort((a, b) => b.length - a.length).join('|')})$`);
const KINDSET = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, v[1] ? new Set(v[1]) : null]));
const isKind = (e, kind) => !kind || !KINDSET[kind] || KINDSET[kind].has(e.type) || (kind === 'field' && EDITS.has(e.type) && /v/.test(e.flags || ''));
// Every element that fits a spoken name, best first: [{ e, s }]
function ranked(els, T, { icons = true } = {}) {
  const full = norm(T.full && !T.rel ? T.full : T.text), text = norm(T.text), want = T.kind; const out = [];
  const tries = [[full, 3], [text, 0]]; for (const w of SAMES.get(text) || []) if (w !== text) tries.push([w, -12]); for (const w of SAMES.get(full) || []) if (w !== full) tries.push([w, -11]);
  const ics = icons ? [...new Set([...iconsFor(full), ...iconsFor(text)])] : [], names = new Set(ics.flatMap((i) => i.ui.map(norm))), classes = new Set(ics.map((i) => i.cls)), looks = ics.length > 0 && !ics.some((i) => i.ui.map(norm).includes(text)); // "gear" describes a look, "settings" is a name
  for (const e of els) {
    if (SKIP.has(e.type) && !(e.type === 'Document' && want === 'field')) continue; let s = 0;
    for (const [q, plus] of tries) { if (!q) continue; let f = Math.max(fit(q, e.k), e.k2 !== e.k && fit(q, e.k2) >= 97 ? 96 : 0); if (!f && (fit(q, e.ka) >= 97 || fit(q, e.ki) >= 97)) f = 76; if (plus < 0 && f < 97) f = 0; if (f) s = Math.max(s, f + (f >= 82 ? plus : 0)); }
    if (names.size && s < 90 && (names.has(e.k) || names.has(e.k2)) && CLICKABLE.has(e.type)) s = 90;
    if (classes.size && e.cls && (classes.has(e.cls) || (e.names || []).some((c) => classes.has(c)))) s = Math.max(s, e.k && !names.has(e.k) ? 70 : looks && (e.conf || 0) > 0.78 ? 95 : 86 + Math.round((e.conf || 0.5) * 3));
    if (!s) continue; if (want && !T.kindOnly && !isKind(e, want)) s -= e.k === full ? 0 : 7; else if (want && !T.kindOnly) s += 1; if (/d/.test(e.flags || '')) s -= 2;
    out.push({ e, s });
  }
  return out.sort((a, b) => b.s - a.s);
}
const BAND = (s) => (s >= 95 ? 5 : s >= 89 ? 4 : s >= 85 ? 3 : s >= 79 ? 2 : s >= 74 ? 1 : 0);
const RANK = { popup: 0, front: 1, taskbar: 2, desktop: 3, back: 4 };
function best(list) { // the best group of equally good fits, real buttons before plain text, front window before the rest
  if (!list.length) return []; const top = BAND(list[0].s); let hit = list.filter((x) => BAND(x.s) === top);
  const r = Math.min(...hit.map((x) => RANK[x.e.kind] ?? 1)); hit = hit.filter((x) => (RANK[x.e.kind] ?? 1) === r);
  if (hit.some((x) => CLICKABLE.has(x.e.type))) hit = hit.filter((x) => CLICKABLE.has(x.e.type));
  // "episode 5" inside a short name beats the same words inside a long one, when it is clearly shorter
  if (top <= 3 && hit.length > 1) { const len = (x) => x.e.k.length || 1, min = Math.min(...hit.map(len)); const near = hit.filter((x) => len(x) <= min * 1.6); if (near.length === 1 && hit.every((x) => x === near[0] || len(x) > min * 3)) hit = near; }
  return hit.map((x) => x.e);
}

// ---- Lists: "first result", "third video", "last link" ------------------------------------------
function content(els) { const docs = els.filter((e) => e.type === 'Document' && (e.kind === 'front' || e.kind === 'popup')).sort((a, b) => area(b) - area(a)); const d = docs[0]; return d ? els.filter((e) => e !== d && inside(e, d, 12)) : els; }
function family(list) { // the group of lined-up things with the same height that fills most of the page: the actual list, not the menus around it
  const kin = (a, b) => Math.abs(a.h - b.h) < Math.max(5, a.h * 0.12) && (Math.abs(a.x - b.x) < 10 || (Math.abs(a.y - b.y) < 10 && Math.abs(a.w - b.w) < a.w * 0.5)); let top = [], score = 0;
  for (const a of list) { const g = new Set([a]); for (const x of g) for (const b of list) if (!g.has(b) && kin(x, b)) g.add(b); const s = [...g].reduce((n, e) => n + e.h * Math.min(e.w, 700), 0) * (g.size > 1 ? 1 : 0.4); if (s > score * 1.01) { score = s; top = [...g]; } }
  return top;
}
// A video says how long it is or which episode it is, in its name or on its picture.
const LASTS = /\b\d+ (?:seconds?|minutes?|hours?)\b|\bepisode \d+|\bs\d+ ?e\d+\b|^e\d+\b/i, CLOCK = /^(?:\d{1,2}:)?\d{1,2}:\d{2}$/;
function videos(pool) { const clocks = pool.filter((e) => CLOCK.test(String(e.name).trim())); const hit = pool.filter((e) => CLICKABLE.has(e.type) && e.w > 60 && (LASTS.test(e.name) || clocks.some((c) => c !== e && inside(c, e, 6) && area(e) < 500000))); const out = []; for (const e of merge(hit)) if (!out.some((o) => e.k && o.k === e.k)) out.push(e); return out.length > 1 ? out : null; }
function ofKind(els, kind) {
  let pool = els.filter((e) => e.kind === 'front' || e.kind === 'popup' || !e.kind); if (pool.some((e) => e.kind === 'popup' && CLICKABLE.has(e.type)) && ['option', 'menu', 'button', 'thing'].includes(kind)) pool = pool.filter((e) => e.kind === 'popup');
  if (kind !== 'tab' && kind !== 'menu') { const c = content(pool); if (c !== pool && ['result', 'video', 'song', 'image', 'message'].includes(kind)) pool = c; else if (c.some((e) => isKind(e, kind) && CLICKABLE.has(e.type))) pool = c; }
  let hit = pool.filter((e) => !SKIP.has(e.type) && (kind === 'thing' || !kind ? CLICKABLE.has(e.type) : isKind(e, kind)) && !/o/.test(e.flags || ''));
  if (kind === 'text') hit = hit.filter((e) => e.type === 'Text'); if (kind === 'field') hit = hit.filter((e) => EDITS.has(e.type));
  const strict = { checkbox: 'CheckBox', radio: 'RadioButton', link: 'Hyperlink', tab: 'TabItem', button: 'Button', image: 'Image', dropdown: 'ComboBox', slider: 'Slider', option: 'ListItem', file: 'ListItem', folder: 'ListItem', row: 'DataItem' }[kind]; if (strict && hit.some((e) => e.type === strict)) hit = hit.filter((e) => e.type === strict);
  if (kind === 'video') { const v = videos(pool); if (v) return v; }
  if (['result', 'video', 'song', 'message', 'image', 'thing', 'option', 'row'].includes(kind)) { const m = merge(hit); const rows = m.filter((e) => e.type === 'ListItem' || e.type === 'DataItem'); const f = family(rows.length > 2 && kind !== 'result' ? rows : m.filter((e) => kind !== 'result' || e.k === undefined || e.k.length > 11)); const links = hit.filter((e) => e.type === 'Hyperlink' && e.w > 40); return reading(f.length > 1 ? f : m).map((e) => (e.type === 'Hyperlink' ? e : links.filter((l) => inside(l, e, 4)).sort((p, q) => Math.round((p.y - q.y) / 12) || q.w - p.w)[0] || e)); } // click the title link, not the middle of the block
  return merge(hit);
}
const nth = (list, n) => (n > 0 ? list[n - 1] : list[list.length + n]);

// ---- Where: "beside X", "top right", "leftmost" ----------------------------------------------------
function distance(a, t, dir) { // from anchor a to candidate t in that direction; null = not there
  const A = boxMid(a), B = boxMid(t), gx = Math.max(a.x - (t.x + t.w), t.x - (a.x + a.w), 0), gy = Math.max(a.y - (t.y + t.h), t.y - (a.y + a.h), 0), row = Math.abs(A.y - B.y) < Math.max(a.h, t.h) / 2 + 6;
  switch (dir) {
    case 'left': return row && B.x < A.x && t.x < a.x ? gx + Math.abs(A.y - B.y) * 0.3 : null; case 'right': return row && B.x > A.x && t.x + t.w > a.x + a.w ? gx + Math.abs(A.y - B.y) * 0.3 : null;
    case 'above': return B.y < A.y && gy + 4 >= 0 && t.y < a.y ? gy + gx * 1.5 + Math.abs(A.x - B.x) * 0.15 : null; case 'below': return B.y > A.y && t.y + t.h > a.y + a.h ? gy + gx * 1.5 + Math.abs(A.x - B.x) * 0.15 : null;
    case 'row': return row ? gx : null; case 'beside': return row ? gx * 0.6 : gy * 2.5 + gx + 200;
    default: return Math.hypot(gx, gy * 1.4) + (row ? 0 : 25) + (inside(t, a) ? -20 : 0); // in, of, for
  }
}
function beside(anchors, cands, dir) { // the closest pair, and whether another pair is just as close
  const pairs = []; for (const a of anchors) for (const c of cands) { if (c === a || (overlap(a, c) > 0.5 * Math.min(area(a), area(c)) && !['in', 'of'].includes(dir))) continue; const d = distance(a, c, dir); if (d !== null) pairs.push({ a, c, d }); }
  pairs.sort((x, y) => x.d - y.d); return pairs;
}
const CORNER = { 'top left': [0, 0], 'top right': [1, 0], 'bottom left': [0, 1], 'bottom right': [1, 1], top: [null, 0], bottom: [null, 1], left: [0, null], right: [1, null], middle: [0.5, 0.5] };
function nearest(items, region, frame) { const [fx, fy] = CORNER[region] || [0.5, 0.5]; const d = (e) => Math.hypot(fx === null ? 0 : (mid(e).x - frame.x) / frame.w - fx, fy === null ? 0 : (mid(e).y - frame.y) / frame.h - fy); const s = items.map((e) => ({ e, d: d(e) })).sort((a, b) => a.d - b.d); return s.length && s[0].d < (fx === null || fy === null ? 0.5 : 0.65) ? s.filter((x) => x.d < s[0].d + 0.02).map((x) => x.e) : []; }

// ---- Colours ---------------------------------------------------------------------------------------------
const COLOR_AS = { violet: 'purple', magenta: 'pink', grey: 'gray', cyan: 'blue', teal: 'green', maroon: 'red' };
function colorName(r, g, b) { const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 510; if (d < 34) return l > 0.86 ? 'white' : l < 0.16 ? 'black' : 'gray'; const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; if (h < 14 || h >= 340) return l > 0.75 ? 'pink' : 'red'; if (h < 42) return l < 0.35 ? 'brown' : 'orange'; if (h < 70) return 'yellow'; if (h < 170) return 'green'; if (h < 255) return 'blue'; if (h < 295) return 'purple'; return 'pink'; }
const hasColor = (row, want, share) => { const w = COLOR_AS[want] || want; const c = row.split(' ').map((p) => p.split(',').map(Number)); const total = c.reduce((n, x) => n + x[3], 0); return c.filter((x) => colorName(x[0], x[1], x[2]) === w).reduce((n, x) => n + x[3], 0) > total * share; };

// ---- The whole thing ------------------------------------------------------------------------------------------
// frame: the front window's box. colors: (boxes) => Promise<string[]>, only used for "the red button".
async function find(elements, T, { frame = { x: 0, y: 0, w: 1920, h: 1080 }, colors, depth = 0 } = {}) {
  const none = { sure: false, items: [] }; if (!T) return none; let els = elements[0] && elements[0].k === undefined ? prep(elements) : elements;
  if (T.zone === 'taskbar') els = els.filter((e) => e.kind === 'taskbar'); if (T.zone === 'desktop') els = els.filter((e) => e.kind === 'desktop'); if (T.zone === 'title') els = els.filter((e) => e.kind === 'front' && e.y < frame.y + 70);
  const opts = { frame, colors, depth: depth + 1 };
  // The exact words are on a button: that is it, even if they also read like "X in Y".
  // First of all: is there something with exactly this name? "Blue Lock", "Second hand" and "Under 500" are names, not a colour, a count or a place.
  if (T.full && (T.rel || T.nth !== undefined || T.color || T.kind || T.most) && !T.region && !T.zone) { const plain = norm(T.full), names = [plain, plain.replace(KINDTAIL, '')].filter(Boolean); const hit = els.filter((e) => !SKIP.has(e.type) && names.some((q) => fit(q, e.k) >= 97)); const real = names.map((q) => hit.filter((e) => fit(q, e.k) >= 97)).find((h) => h.length) || []; if (real.length && !(T.nth !== undefined && T.text && real.some((e) => e.k === norm(T.text)))) return { sure: true, items: merge(best(real.map((e) => ({ e, s: 100 })))) }; }
  if (T.rel) { const lit = best(ranked(els, { text: T.full, full: T.full }, { icons: false }).filter((x) => x.s >= 84)); if (lit.length) return { sure: true, items: merge(lit) }; return relative(els, T, opts); }
  if (norm(T.text) && /^(?:windows|windows logo|window logo|windows key|start|start icon|start menu|windows icon)$/.test(norm(T.text)) && (T.kind === 'icon' || T.kind === 'button' || /windows/i.test(T.text))) { const st = els.filter((e) => e.kind === 'taskbar' && e.k === 'start'); if (st.length) return { sure: true, items: [st.sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]] }; }
  let list = T.text ? ranked(els, T) : []; let items;
  if (T.kind === 'field' && list.length) { const box = list.filter((x) => EDITS.has(x.e.type)); if (box.length) list = box; } // "search box" is the box, not the Search button
  if (T.nth !== undefined || (!T.text && T.kind) || T.most || (T.color && !T.text)) {
    const lit = T.full && T.nth !== undefined ? best(ranked(els, { text: T.full, full: T.full }, { icons: false }).filter((x) => x.s >= 97)) : []; if (lit.length === 1) return { sure: true, items: lit };
    if (T.text) { const good = list.filter((x) => x.s >= 74), top = good.length ? BAND(good[0].s) : 0; const need = Math.abs(T.nth || 1); let g = []; for (let b = top; b >= Math.min(top, 2) && g.length < need; b--) g = good.filter((x) => BAND(x.s) >= b).map((x) => x.e);
      if (g.some((e) => CLICKABLE.has(e.type))) g = g.filter((e) => CLICKABLE.has(e.type)); const r = Math.min(...g.map((e) => RANK[e.kind] ?? 1)); items = merge(g.filter((e) => (RANK[e.kind] ?? 1) === r)); } else items = ofKind(els, T.kind);
  } else if (T.kindOnly) { const lit = best(list.filter((x) => x.s >= 88)); items = lit.length ? merge(lit) : ofKind(els, T.kind); if (!lit.length && T.kind === 'field') { const f = items.filter((e) => /f/.test(e.flags || '')); if (f.length === 1) items = f; } } else {
    const good = list.filter((x) => x.s >= 70 && !(x.s < 74 && norm(T.text).length < 5)); items = T.region || T.color ? merge(good.filter((x) => BAND(x.s) >= Math.min(2, BAND(good[0].s))).map((x) => x.e)) : merge(best(good));
  }
  if (T.color && items.length && colors) { const rows = await colors(items); let c = items.filter((e, i) => hasColor(rows[i] || '', T.color, 0.45)); if (!c.length) c = items.filter((e, i) => hasColor(rows[i] || '', T.color, 0.12)); /* a red button before a button with some red in it */ if (c.length) items = c; else if (!T.text) items = []; }
  if (T.color && !items.length && T.text) { const lit = best(ranked(els, { text: T.full, full: T.full }, { icons: false })); if (lit.length) items = merge(lit); }
  if (T.region && items.length) items = nearest(items, T.region, frame);
  if (T.most && items.length) items = [items.slice().sort((a, b) => ({ left: a.x - b.x, right: b.x + b.w - a.x - a.w, top: a.y - b.y, bottom: b.y + b.h - a.y - a.h })[T.most])[0]];
  if (T.nth !== undefined) { const e = nth(items, T.nth); items = e ? [e] : []; }
  if (items.length) return { sure: true, items };
  return T.text && T.nth === undefined ? { sure: false, items: guesses(els, T.text) } : none;
}
function guesses(els, text) {
  const q = norm(text); if (q.length < 4) return []; const pool = els.filter((e) => !SKIP.has(e.type) && e.k && e.k.length < q.length * 4), qs = sound(q);
  const heard = qs.length > 2 ? pool.filter((e) => { const ws = e.k.split(' '), n = q.split(' ').length; return ws.some((w, i) => { const s = sound(ws.slice(i, i + n).join(' ')); return s === qs || (qs.length > 4 && s.length > 4 && s.slice(1) === qs.slice(1)); }); }) : [];
  const near = new Fuse(pool, { keys: ['k'], threshold: 0.25, ignoreLocation: true, minMatchCharLength: 3 }).search(q).slice(0, 12).map((r) => r.item).filter((e) => e.k.length < q.length * 3);
  return merge([...heard, ...near].sort((a, b) => CLICKABLE.has(b.type) - CLICKABLE.has(a.type)).slice(0, 12)).slice(0, 6);
}
async function relative(els, T, opts) {
  const to = await find(els, T.to, opts); if (!to.sure || !to.items.length) return { sure: false, items: [], missing: T.to.full || T.to.text };
  const anchors = to.items; let cands;
  if (T.text && !T.kindOnly) { const r = ranked(els, { ...T, full: T.text, rel: undefined }).filter((x) => x.s >= 74); const top = r.length ? BAND(r[0].s) : 0; cands = r.filter((x) => BAND(x.s) >= Math.min(top, 2)).map((x) => x.e); if (cands.some((e) => CLICKABLE.has(e.type))) cands = cands.filter((e) => CLICKABLE.has(e.type)); cands = merge(cands); if (!cands.length) return { sure: false, items: [], missing: T.text }; } else if (T.kind && T.kind !== 'thing') { cands = merge(els.filter((e) => !SKIP.has(e.type) && (CLICKABLE.has(e.type) || e.type === 'Image' || T.kind === 'text') && isKind(e, T.kind))); const strict = { checkbox: 'CheckBox', radio: 'RadioButton' }[T.kind]; if (strict) cands = cands.filter((e) => e.type === strict); } else cands = merge(els.filter((e) => CLICKABLE.has(e.type)));
  cands = cands.filter((c) => !anchors.some((a) => c !== a && inside(a, c) && area(c) > area(a) * 3)); // not the card that holds both
  const pairs = beside(anchors, cands, T.rel); const far = !T.text && !T.kind ? 260 : 1600;
  if (!pairs.length || pairs[0].d > far) { if (!T.text && !T.kind && anchors.length === 1) return { sure: true, items: [], point: edge(anchors[0], T.rel) }; return { sure: false, items: [], missing: T.text || T.kindWord }; }
  if (T.nth !== undefined) { const p = nth(pairs.map((x) => x.c), T.nth); return { sure: !!p, items: p ? [p] : [] }; }
  if (!T.text && !T.kind && anchors.length > 1) return { sure: true, items: merge([...new Set(anchors.map((a) => (pairs.find((p) => p.a === a) || {}).c).filter(Boolean))]) };
  const close = pairs.filter((p) => p.d <= pairs[0].d * 1.15 + 3 && p.a !== pairs[0].a && p.c !== pairs[0].c); return { sure: true, items: [...new Set([pairs[0].c, ...close.map((p) => p.c)])] };
}
function edge(a, dir) { const m = boxMid(a), g = Math.max(14, Math.min(a.h, 40) * 0.8); return dir === 'left' ? { x: a.x - g, y: m.y } : dir === 'above' ? { x: m.x, y: a.y - g } : dir === 'below' ? { x: m.x, y: a.y + a.h + g } : dir === 'in' || dir === 'of' ? m : { x: a.x + a.w + g, y: m.y }; }

// ---- Adding the other two sources -----------------------------------------------------------------------------
// Words Windows' OCR read: single words plus whole runs, so "Continue Watching" is one thing.
function wordsToElements(rows, kindAt) {
  const lines = new Map(); for (const [, line, x, y, w, h, t] of rows) { if (!lines.has(line)) lines.set(line, []); lines.get(line).push({ x: +x, y: +y, w: +w, h: +h, t }); }
  const out = []; for (const ws of lines.values()) { let run = []; const flush = () => { if (!run.length) return; const x = Math.min(...run.map((a) => a.x)), y = Math.min(...run.map((a) => a.y)); out.push({ type: 'Ocr', name: run.map((a) => a.t).join(' '), x, y, w: Math.max(...run.map((a) => a.x + a.w)) - x, h: Math.max(...run.map((a) => a.y + a.h)) - y, words: run, flags: 'e' }); run = []; }; for (const w of ws) { const p = run[run.length - 1]; if (p && w.x - p.x - p.w > Math.max(p.h, w.h) * 1.1) flush(); run.push(w); } flush(); }
  return out.map((e) => ({ ...e, kind: kindAt ? kindAt(boxMid(e)) : 'front' }));
}
// Click the words that were said, not the middle of a long line.
function onWords(e, text) { if (!e.words || e.words.length < 2) return e; const q = squash(text); for (let i = 0; i < e.words.length; i++) for (let j = i, s = ''; j < e.words.length; j++) { s += squash(e.words[j].t); if (s === q) { const g = e.words.slice(i, j + 1), x = g[0].x, y = Math.min(...g.map((a) => a.y)); return { ...e, name: g.map((a) => a.t).join(' '), x, y, w: g[g.length - 1].x + g[g.length - 1].w - x, h: Math.max(...g.map((a) => a.y + a.h)) - y, cx: undefined, cy: undefined }; } if (s.length > q.length) break; } return e; }
function combine(ui, words, icons) {
  const out = ui.map((e) => ({ ...e })); const solid = out.filter((e) => !SKIP.has(e.type));
  for (const w of words) if (!solid.some((e) => norm(e.name).includes(norm(w.name)) && overlap(e, w) > 0.5 * area(w))) out.push(w); // text the tree already has is left out
  for (const i of icons) { const host = out.filter((e) => CLICKABLE.has(e.type) || e.type === 'Image').filter((e) => { const m = boxMid(i); return m.x >= e.x && m.x <= e.x + e.w && m.y >= e.y && m.y <= e.y + e.h && area(e) < Math.max(area(i) * 14, 2600); }).sort((a, b) => area(a) - area(b))[0]; if (host) { if (!(host.conf > i.conf)) { host.cls = i.cls; host.names = i.names; host.conf = i.conf; } } else out.push({ ...i, type: 'Icon', name: '', flags: 'e' }); }
  return out;
}

// ---- App names -----------------------------------------------------------------------------------------------------
const ALIAS = { vscode: 'visualstudiocode', vs: 'visualstudiocode', vscodes: 'visualstudiocode', explorer: 'fileexplorer', files: 'fileexplorer', file: 'fileexplorer', filemanager: 'fileexplorer', fileexplorer: 'fileexplorer', windowsexplorer: 'fileexplorer', chrome: 'googlechrome', crome: 'googlechrome', edge: 'microsoftedge', microsoftword: 'word', msword: 'word', ppt: 'powerpoint', powerpoint: 'powerpoint', excel: 'excel', cloud: 'claude', clod: 'claude', clawed: 'claude', whatsup: 'whatsapp', whatsapp: 'whatsapp', chatgpt: 'chatgpt', terminal: 'windowsterminal', cmd: 'commandprompt', calc: 'calculator', vlc: 'vlcmediaplayer', controlpanel: 'controlpanel', ytmusic: 'youtubemusic', teams: 'microsoftteams', crunchyrole: 'crunchyroll', store: 'microsoftstore', playstore: 'microsoftstore', snipandsketch: 'snipsketch', mspaint: 'paint', browser: 'googlechrome', camera: 'camera' };
function app(names, said) {
  let q = squash(norm(said).replace(/ (app|application|program|software|window)$/, '')); if (q.length < 2) return null; const list = [...new Set(names)].map((name) => ({ name, k: squash(name) })); const exact = (k) => list.find((x) => x.k === k);
  const hit = exact(q) || (ALIAS[q] && (exact(ALIAS[q]) || list.find((x) => x.k.startsWith(ALIAS[q])))) || (q.length > 3 && list.filter((x) => x.k.startsWith(q)).sort((a, b) => a.k.length - b.k.length)[0]); if (hit) return hit.name; if (q.length < 6) return null;
  const f = new Fuse(list, { keys: ['k'], threshold: 0.25 }).search(q)[0]; return f && Math.abs(f.item.k.length - q.length) <= 2 ? f.item.name : null;
}
const looksLike = (T) => iconsFor(T.text || '').length > 0 && !iconsFor(T.text).some((i) => i.ui.map(norm).includes(norm(T.text)));
module.exports = { looksLike, find, prep, ranked, best, merge, reading, combine, wordsToElements, onWords, app, norm, squash, bare, fit, sound, mid, boxMid, inside, isKind, colorName, content, CLICKABLE, SKIP, EDITS };
