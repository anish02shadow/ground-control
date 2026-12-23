// What to ask the optional AI helper, and how much to trust the answer. Used only when the plain rules have no answer.
// The way of deciding, the prompts and the limits follow Skyfall (MIT, Copyright (c) 2026 Kamil Pyć,
// https://github.com/PycKamil/skyfall): first the list of what is on screen, and a picture of it only when the list isn't enough.
// Pure code: it gets the elements and the questions' answers handed in, so the tests can play both.
const R = require('./resolve');
const { norm, CLICKABLE } = R;
// One letter for each thing in the list, because the model answers with one. No small n: it starts "none".
const IDS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmopqrstuvwxyz'], NONE = 'none';
const SURE = 0.9, ROUTE = 0.8, MAYBE = 0.5;
// The names Skyfall's prompts use for each kind of thing, so a model tuned on them reads the same words here.
const ROLE = { Button: 'AXButton', SplitButton: 'AXButton', Hyperlink: 'AXLink', TabItem: 'AXRadioButton', MenuItem: 'AXMenuItem', ListItem: 'AXCell', TreeItem: 'AXRow', DataItem: 'AXCell', CheckBox: 'AXCheckBox', RadioButton: 'AXRadioButton', ComboBox: 'AXPopUpButton', Edit: 'AXTextField', Slider: 'AXSlider', Spinner: 'AXTextField', Icon: 'AXImage', Image: 'AXImage', Text: 'AXStaticText', Document: 'AXTextArea' };
const role = (e) => ROLE[e.type] || 'AXGroup';
const label = (e) => String(R.bare(e.name) || (e.cls && e.cls !== 'icon' ? e.cls.replace('_', ' ') : '') || e.alt || '').replace(/["\s]+/g, ' ').trim().slice(0, 60);

// ---- Is it worth asking? ----
const LEAD = /^(?:(?:hey|ok|okay|so|um+|uh+|now|just|please|kindly|then|and|can you|could you|would you|will you|i want you to|i want to|i need to|i need you to|go ahead and|try to|try and) )+/i;
const bareSay = (s) => String(s || '').trim().replace(/[.!?]+$/, '').replace(LEAD, '').trim();
const POINTS = /^(?:(?:double|right|left|middle)[ -]?click|click|press|tap|hit|push|select|choose|pick|tick|untick|check|uncheck|open|expand)\b/i;
const DOES = /^(?:(?:double|right|left|middle)[ -]?click|click|press|tap|hit|push|select|choose|pick|tick|untick|uncheck|open|expand|switch (?:on|off|to)|turn (?:on|off)|scroll)\b/i;
// direct: typed, said while holding the talk key, or said to Noodle by name, so it was certainly meant for the computer.
// Anything else heard has to start like a command: talk in the room must not reach the AI.
function worth(said, direct) { const s = bareSay(said), n = s.split(/\s+/).filter(Boolean).length; return n >= 2 && n <= 25 && (direct || (DOES.test(s) && n <= 14)); }

// ---- The list ----
const STOP = new Set('the a an on in at to of for and or my this that it is are be with from by up down please click press tap hit push select choose pick open button link icon tab one thing exactly right here there me i you can want go page screen'.split(' '));
const words = (s) => norm(s).split(' ').filter((w) => w && !STOP.has(w));
// Everything with a name in the window in front, the likeliest first. The rest keep their order on screen.
function candidates(els, said) {
  const want = words(said), pool = R.merge(els.filter((e) => (e.kind === 'front' || e.kind === 'popup') && !/d|o/.test(e.flags || '') && label(e) && (CLICKABLE.has(e.type) || e.type === 'Text' || e.type === 'Image') && e.w > 3 && e.h > 3));
  const near = (e) => { const k = norm(label(e)), ks = k.split(' '); return want.reduce((n, w) => n + (ks.includes(w) ? 3 : w.length > 3 && ks.some((x) => x.length > 3 && (x.startsWith(w) || w.startsWith(x))) ? 2 : w.length > 3 && ks.some((x) => R.sound(x).length > 2 && R.sound(x) === R.sound(w)) ? 1 : 0), 0) + (CLICKABLE.has(e.type) ? 0.5 : 0) + (e.kind === 'popup' ? 0.25 : 0); };
  return pool.map((e, i) => ({ e, i, s: near(e) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.e);
}
const lines = (list) => list.map((e, i) => `${IDS[i]} ${role(e)} "${label(e)}"`).join('\n');
const decidePrefix = (rows) => `<|turn>system\nYou pick the UI element for the next step of a task. Elements of the frontmost screen, one per line as id role "label":\n${rows}\nIf no listed element fits the task, answer none.\nReply with only the element id (a single letter), or none.<turn|>\n<|turn>user\n`;
const suffix = (said) => `${said}<turn|>\n<|turn>model\n`;
const verifySuffix = (said, e) => `${said}\n\nThe assistant proposes to click the element labelled "${label(e)}" (${role(e)}). Does clicking that element perform the request? Answer with one word: yes or no.<turn|>\n<|turn>model\n`;
// The same list in another order, always the same for the same list. A pick that depends on the order is a guess.
function shuffled(list) { let x = 2166136261; for (const c of list.map(label).join('|')) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; const out = list.slice(); for (let i = out.length - 1; i > 0; i--) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; const j = x % (i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; }
const twin = (a, b) => a.type === b.type && label(a) === label(b);
async function choose(ai, list, said) { // -> { e, same, p }: the likeliest one, everything that reads the same, and how likely; e is null for "none"
  const p = await ai.score(decidePrefix(lines(list)), suffix(said), [...list.map((e, i) => IDS[i]), NONE]); let best = { e: null, same: [], p: p[list.length] };
  list.forEach((e, i) => { if (list.findIndex((x) => twin(x, e)) !== i) return; const same = list.filter((x) => twin(x, e)), sum = list.reduce((n, x, j) => n + (twin(x, e) ? p[j] : 0), 0); if (sum > best.p) best = { e, same, p: sum }; });
  return best;
}
// The thing in the list the request means: { items, p, sure } or null when nothing fits. sure means it passed all three checks:
// likely enough, still the pick with the list in another order, and "yes" when asked whether clicking it does what was said.
async function pick(ai, els, said, halted = () => false) {
  const all = candidates(els, said);
  for (let from = 0; from < Math.min(all.length, IDS.length * 3); from += IDS.length) {
    const list = all.slice(from, from + IDS.length), a = await choose(ai, list, said); if (halted()) return null; if (!a.e || a.p < MAYBE) continue;
    const out = { items: a.same, p: a.p, sure: false }; if (a.p < (from ? 0.95 : SURE)) { if (from) continue; return out; }
    const b = await choose(ai, shuffled(list), said); if (halted()) return null; if (!b.e || !twin(a.e, b.e) || b.p < SURE) return from ? null : out;
    const [yes] = await ai.score(decidePrefix(lines(list)), verifySuffix(said, a.e), ['yes', 'no']); if (yes < MAYBE) continue; // it doesn't do what was said: not this one
    return { ...out, sure: yes >= SURE };
  }
  return null;
}

// ---- What kind of step is it? ----
const ROUTES = { c: 'click', p: 'press', y: 'type', s: 'scroll', o: 'open', a: 'answer', d: 'decline', k: 'ask' };
const summary = (els, said) => { let n = 0; return candidates(els, said).slice(0, 48).map((e) => `${role(e)} "${label(e)}"`).filter((l) => (n += l.length + 2) <= 1400).join('; '); };
const routePrefix = (app, screen) => `<|turn>system\nYou route one request to the Skyfall action that fulfils it.\n${app ? `Frontmost app: ${app}\n` : ''}${screen ? `Screen: ${screen}\n` : ''}Routes: click = point at an element on the screen; press = a keyboard key or shortcut (ctrl+l focuses a browser's address or search field); type = write text into a field; scroll = scroll the page up or down; open = open an app, or switch to an app the request implies (a 'show me the X' or 'show the X' request asks about something on the screen, not for an app); answer = answer a question about what is on the screen; decline = the screen cannot fulfil it; ask = unclear, ask the user.\nAnswer with exactly one of the letters: ${Object.entries(ROUTES).map(([k, v]) => `${k} = ${v}`).join(', ')}.\n<turn|>\n<|turn>user\n`;
async function route(ai, app, els, said) { const keys = Object.keys(ROUTES), p = await ai.score(routePrefix(app, summary(els, said)), suffix(said), keys), i = p.indexOf(Math.max(...p)); return p[i] >= ROUTE ? ROUTES[keys[i]] : 'ask'; }
const HOW = { press: 'press <keys>, where <keys> is a Windows shortcut like ctrl+t or a single key like 7', type: 'type <text>, the exact text to type', scroll: 'scroll up or scroll down', open: 'open <name>, the name of the app to open' };
// One plain command in words ("press ctrl+t"), which the usual rules then have to understand like anything you say.
async function command(ai, kind, app, els, said) {
  const text = await ai.tell(`You turn one request into one short command for Windows.\n${app ? `Frontmost app: ${app}\n` : ''}Screen: ${summary(els, said)}\nRequest: ${said}\nReply with one line: ${HOW[kind]}. Nothing else.`);
  const line = text.split('\n')[0].replace(/[`"*]/g, '').trim().replace(/[.!]+$/, '').slice(0, 200); if (!line) return null;
  if (kind === 'type') { const t = line.replace(/^type /i, ''), at = said.toLowerCase().indexOf(t.toLowerCase()); return t && at >= 0 ? `type ${said.slice(at, at + t.length)}` : null; } // only words you said are ever typed
  const full = new RegExp(`^${kind}\\b`, 'i').test(line) ? line : `${kind} ${line}`; return full.toLowerCase().startsWith(kind) ? full : null;
}

// ---- The picture ----
// "click exactly on the red circle" -> "red circle"
const thing = (said) => bareSay(said).replace(POINTS, '').replace(/^ ?(?:(?:exactly|right|just|directly|precisely) )*(?:(?:on|at|onto|in|over) )?(?:(?:exactly|right) )?(?:the |a |an |that |this )?/i, '').replace(/ (?:please|for me|on (?:the|my) screen|exactly)$/i, '').trim();
// The model answers with a point or a box on a 0-1000 grid, up-down first.
function point(text) { const m = String(text).match(/\[\s*(\d{1,4})\s*,\s*(\d{1,4})(?:\s*,\s*(\d{1,4})\s*,\s*(\d{1,4}))?\s*\]/); if (!m) return null; const n = m.slice(1).filter((x) => x !== undefined).map(Number); if (n.some((x) => x > 1000)) return null; return n.length === 4 ? { y: (n[0] + n[2]) / 2000, x: (n[1] + n[3]) / 2000 } : { y: n[0] / 1000, x: n[1] / 1000 }; }
// shots: the screens' pictures; frame: the window in front. -> a place on screen, on the thing that is there if it has a name.
async function look(ai, shots, frame, els, said) {
  const what = thing(said); if (!what) return null;
  const mid = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }, img = shots.find((s) => mid.x >= s.x && mid.x < s.x + s.w && mid.y >= s.y && mid.y < s.y + s.h) || shots[0]; if (!img) return null;
  const x = Math.max(frame.x, img.x), y = Math.max(frame.y, img.y), box = { x, y, w: Math.min(frame.x + frame.w, img.x + img.w) - x, h: Math.min(frame.y + frame.h, img.y + img.h) - y }; if (box.w < 40 || box.h < 40) return null;
  const p = point(await ai.look(`Point to the ${what}.`, img, { ...box, x: x - img.x, y: y - img.y })); if (!p) return null;
  const at = { x: Math.round(x + p.x * box.w), y: Math.round(y + p.y * box.h) };
  const on = els.filter((e) => (e.kind === 'front' || e.kind === 'popup') && CLICKABLE.has(e.type) && !/d|o/.test(e.flags || '') && at.x >= e.x && at.x < e.x + e.w && at.y >= e.y && at.y < e.y + e.h && e.w * e.h < box.w * box.h * 0.2).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  return { ...at, w: 0, h: 0, type: 'Spot', name: what, seen: true, ...(on && label(on) ? { on: label(on) } : {}) };
}

// ---- Things that can't be undone ----
const RISKY = /\b(?:delete|remove|erase|send|pay|buy|purchase|order|checkout|check out|submit|confirm|transfer|publish|post|uninstall|format|sign out|log out|quit|discard|overwrite|reset|unsubscribe|block|empty|shut ?down|restart|install|allow|accept|agree|grant|authorize|don ?t save|book|reply|share|donate|withdraw|deactivate|terminate|merge|deploy)\b/;
const risky = (...texts) => texts.some((t) => RISKY.test(norm(t)));
const RISKY_KEYS = /^(?:alt\+f4|(?:shift\+|ctrl\+)?(?:delete|del|backspace)|ctrl\+(?:w|q|enter|shift\+(?:w|q|delete|n))|enter|win\+(?:l|x|r)|ctrl\+alt\+.*)$/;
const riskyKeys = (combo) => String(combo).toLowerCase().split(' ').some((k) => RISKY_KEYS.test(k));
module.exports = { worth, bareSay, POINTS, candidates, lines, label, role, decidePrefix, suffix, shuffled, choose, pick, route, command, thing, point, look, risky, riskyKeys, IDS };
