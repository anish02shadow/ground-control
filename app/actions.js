// Carries out what parse.js understood. Finds the target, does the one action, says what it did.
// It never checks the result afterwards: the person is watching the screen.
// The way in is submit() near the end: queue -> runJob -> doOne -> act -> DO[id]. DO, under "Each action", lists every action.
// docs/actions.md has an index of the sections and functions.
const os = require('os'), { spawn } = require('child_process');
const registry = require('../lib/commands');
const { comboToVks } = require('../lib/win');
const helper = require('./helper'), detect = require('./detect'), R = require('./resolve'), P = require('./parse'), mine = require('./mine');
const brain = require('./brain'), smart = require('./smart'); // the optional AI helper: off unless you download it and turn it on
const { SITES, FOLDERS, MARKS } = require('./words');
let activity = null;
const setActivity = (f) => { activity = f; };
const ask = (...a) => { if (activity) activity(a[0], a.slice(1)); return helper.ask(...a); }, { norm, squash, mid, CLICKABLE } = R; // looked up on every call, so the tests can put a pretend screen behind it
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let halt = false; // "stop": ends the running command at its next step
const nap = async (ms) => { for (let end = Date.now() + ms; !halt && Date.now() < end;) await sleep(Math.min(60, Math.max(1, end - Date.now()))); };
const ok = (message, more) => ({ ok: true, message, ...more }), no = (message, more) => ({ ok: false, message, ...more });
const ROW = (rows, k) => rows.find((r) => r[0] === k);
// The caption on screen. A line is plain text, or what was heard and what happened as "said \x1d result \x1d ok|bad", which the helper draws in two colours.
const line = (l) => l.split('\x1d').map((p, i) => i === 2 ? p : p.replace(/\s+/g, ' ').trim().slice(0, 110)).join('\x1d');
const say = (m) => process.env.NOODLE_EMBEDDED === '1' ? Promise.resolve() :
  ask('say', String(m).split('\n').map(line).filter((l) => l.replace(/\x1d/g, '')).slice(0, 9).join('\x1f')).catch(() => {});

// System commands from lib/commands that voice may run. Any other id is refused.
const ALLOWED = new Set(['set_volume', 'set_brightness', 'get_brightness', 'get_volume', 'mute', 'unmute', 'mute_toggle', 'lock_screen', 'save_screenshot', 'now_playing', 'get_date_time', 'get_battery', 'set_bluetooth', 'set_wifi', 'set_dark_mode', 'open_app', 'open_url', 'list_installed_apps',
  'set_do_not_disturb', 'keep_awake', 'stop_keep_awake', 'set_battery_saver', 'set_power_plan', 'mute_mic', 'unmute_mic', 'set_audio_output', 'list_audio_devices', 'open_settings_page', 'turn_off_display', 'lock_and_screen_off', 'cancel_shutdown',
  'disk_space', 'memory_usage', 'cpu_usage', 'top_processes', 'uptime', 'network_status', 'public_ip', 'system_summary', 'temperatures', 'battery_health', 'start_screen_recording', 'stop_screen_recording',
  // These change or delete something, so Windows does them only after a spoken "yes" (see confirm below).
  'shutdown', 'restart', 'sleep', 'hibernate', 'sign_out', 'empty_recycle_bin', 'clear_temp_files']);
// System commands that are only a Windows shortcut, so they press keys and need no entry in ALLOWED.
const SHORTCUT = { show_desktop: 'win+d', restore_minimized: 'win+shift+m', snap_left: 'win+left', snap_right: 'win+right', move_window_next_monitor: 'win+shift+right', new_virtual_desktop: 'win+ctrl+d', next_virtual_desktop: 'win+ctrl+right', previous_virtual_desktop: 'win+ctrl+left', close_virtual_desktop: 'win+ctrl+f4' };
// Runs one system command. sure: the person already said "yes". Without it, a tier 3 command only asks.
async function run(id, args, sure) {
  if (!ALLOWED.has(id)) return no('Not allowed in this test');
  let r = await registry.run(id, args || {}, { source: 'voice-test' });
  if (r.needsConfirmation) { if (!sure) return confirmStep(r.message.replace(/^Confirm: /, '').replace(/\.$/, '').toLowerCase(), { id: 'run', cmd: id, args }); r = await registry.run(id, {}, { source: 'voice-test', confirmId: r.confirmId }); }
  return { ...r, ok: r.ok, message: r.ok ? r.message : r.error };
}
// Asked out loud before it happens: the next "yes" within 20 seconds does it, anything else drops it.
let pending = null;
const confirmStep = (what, then) => { pending = { then, what, until: Date.now() + 20000 }; return ok(`Say "yes" to ${what}, or "cancel"`, { asked: true }); };

// ---- Which app is in front ------------------------------------------------------------------------
// Shortcuts mean different things in different apps, so some only run in the apps they are for.
const IDES = ['code', 'code - insiders', 'cursor', 'windsurf', 'vscodium', 'codium', 'trae', 'kiro'], SHELLS = ['windowsterminal', 'wt', 'cmd', 'powershell', 'pwsh', 'conhost', 'openconsole', 'mintty', 'bash', 'wsl', 'alacritty', 'wezterm-gui', 'tabby', 'hyper', 'warp'];
const GROUPS = { ide: new Set(IDES), shell: new Set(SHELLS), terminal: new Set([...SHELLS, ...IDES]), explorer: new Set(['explorer']), office: new Set(['winword', 'wordpad', 'outlook', 'olk', 'onenote', 'powerpnt']), lines: new Set([...IDES, 'notepad', 'notepad++', 'sublime_text']) };
const GROUP_NAME = { ide: 'VS Code', shell: 'a terminal', terminal: 'a terminal or VS Code', explorer: 'File Explorer', office: 'Word or Outlook', lines: 'VS Code or Notepad', browser: 'a browser' };
GROUPS.browser = new Set(['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc']);
async function inGroup(g) { const w = await target().catch(() => null); if (!w) return { w, yes: false }; const not = g[0] === '!', set = GROUPS[not ? g.slice(1) : g]; return { w, yes: not ? !set.has(w.proc) : set.has(w.proc) }; }
const elsewhere = (g) => no(g[0] === '!' ? 'That does not work in this app' : `That one is for ${GROUP_NAME[g]}. Click into it first, then say it again`);
// In VS Code the keys must go to its terminal, not the file: the command palette moves there, and it is safe to run twice.
async function toTerminal(w) { if (!GROUPS.ide.has(w.proc)) return; if (/terminal/i.test((await focused()).name || '')) return; await keys('ctrl+shift+p'); await nap(350); await write('Terminal: Focus Terminal'); await nap(300); await keys('enter'); await nap(500); }
async function pressAll(combo, times, label) { const parts = String(combo).split(' '); for (let i = 0; i < parts.length; i++) { const r = await keys(parts[i], i === parts.length - 1 ? times : 1, label); if (i < parts.length - 1) await nap(60); else return r; } }
async function shortcut(c, o = {}) { if (c.in) { const g = await inGroup(c.in); if (!g.yes) return c.else ? act(c.else, o) : elsewhere(c.in); if (c.term) await toTerminal(g.w); } return pressAll(c.combo, c.times, c.say); }
async function keyType(c, o = {}) { // "go to line 40": the shortcut, the words, then Enter
  if (c.in) { const g = await inGroup(c.in); if (!g.yes) return c.else ? act(c.else, o) : elsewhere(c.in); }
  await pressAll(c.combo); await nap(c.wait ? 350 : 300); await write(c.text); if (c.enter) { await nap(c.wait || 250); await keys('enter'); } return ok(c.say || `Typed ${c.text}`);
}
// A command for the terminal in front: typed, then Enter. Ones that delete, publish or rewrite history are said back first.
async function shell(c, o = {}) {
  const w = await target().catch(() => null);
  if (!w || !GROUPS.terminal.has(w.proc)) return no('Click into a terminal (or VS Code) first, then say it again');
  if (c.risky && !o.sure) return confirmStep(`run "${c.cmd}"`, c);
  await toTerminal(w);
  if (c.again) { await keys('up'); await nap(120); await keys('enter'); return ok('Ran the last command again'); }
  const text = c.clear ? (/mintty|bash|wsl/.test(w.proc) ? 'clear' : 'cls') : c.cmd;
  await write(text); await nap(120); await keys('enter'); return ok(c.clear ? 'Cleared the terminal' : `Ran: ${text}`);
}

// ---- Small helpers: timers, sums, the date -------------------------------------------------------------
const timers = [];
const span = (secs) => { const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), x = Math.round(secs % 60); return [h && `${h} hour${h > 1 ? 's' : ''}`, m && `${m} minute${m > 1 ? 's' : ''}`, x && `${x} second${x > 1 ? 's' : ''}`].filter(Boolean).join(' ') || '0 seconds'; };
function ring(t) {
  const words = `Time's up${t.what ? `: ${t.what}` : ''}`; let n = 0; const again = () => { say(words); if (++n < 3) setTimeout(again, 4000).unref(); }; again();
  if (process.platform === 'win32') spawn('powershell.exe', ['-NoProfile', '-Command', '1..3 | % { [console]::beep(988,250); Start-Sleep -Milliseconds 120 }'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
}
function timer(c) {
  if (c.cancel) { const n = timers.length; for (const t of timers.splice(0)) clearTimeout(t.h); return ok(n ? `Cancelled ${n} timer${n > 1 ? 's' : ''}` : 'No timer is running'); }
  if (c.left) return ok(timers.length ? timers.map((t) => `${t.what || 'Timer'}: ${span(Math.max(0, Math.round((t.end - Date.now()) / 1000)))} left`).join('\n') : 'No timer is running');
  const t = { end: Date.now() + c.secs * 1000, what: c.what }; t.h = setTimeout(() => { timers.splice(timers.indexOf(t), 1); ring(t); }, c.secs * 1000); t.h.unref(); timers.push(t);
  return ok(`Timer set for ${span(c.secs)}${c.what ? `: ${c.what}` : ''}`);
}
const nice = (n) => { const [whole, part] = String(Math.round(n * 1e6) / 1e6).split('.'); return whole.replace(/\B(?=(?:\d{3})+$)/g, ',') + (part ? `.${part}` : ''); };
function calc({ a, op, b }) {
  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  if (op === '%') return ok(`${nice(a)}% of ${nice(b)} is ${nice((a / 100) * b)}`);
  if (op === '/' && b === 0) return no("Can't divide by zero");
  const r = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[op]; return ok(`${nice(a)} ${SIGN[op]} ${nice(b)} = ${nice(r)}`);
}
async function stamp(c) { const d = new Date(); const text = c.what === 'time' ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }); await target().catch(() => {}); await write(text); return ok(`Typed ${text}`); }

// ---- The window and the keyboard -------------------------------------------------------
async function target(look) { const w = ROW(await ask('target', look ? 'look' : ''), 'window'); return { id: w[1], proc: w[2].toLowerCase(), title: w[3], x: +w[4], y: +w[5], w: +w[6], h: +w[7], inside: w[8] === '1', mx: +w[9], my: +w[10] }; }
const BROWSERS = new Set(['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc']);
const focused = async () => { const f = ROW(await ask('focused').catch(() => []), 'focused'); return f ? { type: f[1], editable: f[2] === '1', name: f[3] } : { editable: false }; };
async function keys(combo, times = 1, label) { // combo like "ctrl+shift+n"
  if (combo === 'ctrl+alt+delete') return no('Windows only accepts Ctrl+Alt+Delete from the real keyboard');
  if (!/^(win|alt\+tab|printscreen|volume|media)/.test(combo)) await target().catch(() => {}); // keys go to the app, not to our own page
  const list = combo.split('+'), last = list[list.length - 1];
  await ask('keys', comboToVks([...list.slice(0, -1), { '?': '/', ':': ';', '"': "'", _: '-', '!': '1', '@': '2', '#': '3' }[last] || last].join('+')).join(','), Math.min(100, Math.max(1, times))); return ok(label || `Pressed ${combo}${times > 1 ? ` ${times} times` : ''}`);
}
const write = (text) => ask('type', Buffer.from(text, 'utf8').toString('base64'));

// ---- Seeing: the tree first, words and icons only when the tree isn't enough ------------------
function elements(rows) {
  const wins = rows.filter((r) => r[0] === 'win').map((r) => ({ i: r[1], id: r[2], kind: r[3], proc: r[4].toLowerCase(), title: r[5], x: +r[6], y: +r[7], w: +r[8], h: +r[9] })), by = new Map(wins.map((w) => [w.i, w]));
  const els = rows.filter((r) => r[0] === 'el').map((r) => { const w = by.get(r[2]) || {}; return { id: r[1], kind: w.kind, proc: w.proc, type: r[3], x: +r[4], y: +r[5], w: +r[6], h: +r[7], cx: +r[8], cy: +r[9], flags: r[10].includes('e') ? r[10] : r[10] + 'd', name: r[11] || '', alt: r[12] || '', aid: r[13] || '' }; });
  return { wins, els };
}
// One look at the screen. ui() reads the windows' own elements (quick), all() adds words and icons from the picture (slow).
class View {
  constructor(mode) { this.mode = mode || 'front'; }
  async ui() { // popups and browsers can still be filling in, so a nearly empty first answer gets a second look
    if (!this.seen) {
      let v = elements(await ask('scan', this.mode)); // a browser shows only its own buttons until the page has woken up
      const thin = () => { const f = v.els.filter((e) => e.kind === 'front'), w = v.wins.find((x) => x.kind === 'front'); return f.length < 12 || (w && BROWSERS.has(w.proc) && f.filter((e) => e.y > w.y + 125 && e.x > w.x + 60 && e.type !== 'Document' && e.type !== 'Pane').length < 4); };
      for (let i = 0; i < 4 && thin(); i++) { await sleep(350); const n = v.els.length; v = elements(await ask('scan', this.mode)); if (i > 0 && v.els.length === n) break; } this.seen = v; const f = v.wins.find((w) => w.kind === 'front') || v.wins[0]; this.frame = f ? { x: f.x, y: f.y, w: f.w, h: f.h } : { x: 0, y: 0, w: 1920, h: 1080 }; this.front = f || {}; } return this.seen.els;
  }
  async shot() { return (this.img ||= (async () => (await ask('see', os.tmpdir())).filter((r) => r[0] === 'img').map((r) => ({ file: r[1], x: +r[2], y: +r[3], w: +r[4], h: +r[5] })))()); }
  kindAt(p) { for (const w of this.seen.wins) if (p.x >= w.x && p.x < w.x + w.w && p.y >= w.y && p.y < w.y + w.h) return w.kind; return 'back'; }
  async all() { // tree + words + icons, merged into one list
    if (this.merged) return this.merged; const ui = await this.ui(), imgs = await this.shot(); const at = (p) => this.kindAt(p);
    const [words, icons] = await Promise.all([ask('words').catch(() => []), Promise.all(imgs.map((i) => detect.icons(i, ui.filter((e) => !e.name.trim() && CLICKABLE.has(e.type) && e.kind !== 'back' && e.w < 90 && e.h < 90 && e.w > 10 && e.h > 10)).catch(() => []))).then((x) => x.flat())]);
    return (this.merged = R.combine(ui, R.wordsToElements(words.filter((r) => r[0] === 'word'), at), icons.map((i) => ({ ...i, kind: at({ x: i.x + i.w / 2, y: i.y + i.h / 2 }) }))));
  }
  opts() { return { frame: this.frame, colors: async (items) => { await this.shot(); return (await ask('colors', items.map((e) => [e.x, e.y, e.w, e.h].join(',')).join(';'))).filter((r) => r[0] === 'color').map((r) => r[1]); } }; }
  async find(T, deep = true) {
    const els = R.prep(await this.ui()); let f = await R.find(els, T, this.opts()); if (f.sure && !f.point && !(deep && f.items.length > 1 && R.looksLike(T))) return f; if (!deep) return f; // several "trash can" buttons by name: look at the pictures too
    const g = await R.find(R.prep(await this.all()), T, this.opts()); if (g.sure) return { ...g, items: g.items.map((e) => R.onWords(e, T.text || '')) };
    if (f.sure) return f; const wide = this.mode === 'front' ? await new View('all').find(T, false).catch(() => null) : null; return wide && wide.sure ? wide : { ...g, items: g.items.length ? g.items : f.items };
  }
}

// ---- Numbers and the grid -------------------------------------------------------------------------
let shown = null; // { items, act, at, guess }
async function clear() { if (shown) { shown = null; await ask('marks', '').catch(() => {}); } }
async function number(items, act, guess) { shown = { items, act, at: Date.now(), guess }; await ask('marks', items.map((e, i) => `${Math.round(CLICKABLE.has(e.type) && e.w > 70 ? e.x + 16 : e.x + e.w / 2)},${Math.round(e.y + Math.min(e.h / 2, 18))},${i + 1}`).join(';')); }
const showing = () => shown && Date.now() - shown.at < 60000;
async function grid(r, act) { const items = []; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) items.push({ x: r.x + (r.w * i) / 3, y: r.y + (r.h * j) / 3, w: r.w / 3, h: r.h / 3, type: 'Cell', name: 'cell' }); shown = { items, act, at: Date.now(), grid: r }; await ask('marks', items.map((e, i) => `${Math.round(e.x + e.w / 2)},${Math.round(e.y + e.h / 2)},${i + 1}`).join(';') + '|' + items.map((e) => [e.x, e.y, e.w, e.h].map(Math.round).join(',')).join(';')); }

// ---- From a target to a point -------------------------------------------------------------------------
const label = (e) => (R.bare(e.name) || (e.cls && e.cls !== 'icon' ? e.cls.replace('_', ' ') + ' icon' : '') || e.alt || e.type.toLowerCase()).slice(0, 60);
async function area(of) { if (/screen|display|monitor|desktop/.test(of || '')) { const s = (await ask('screens')).filter((r) => r[0] === 'screen'); const p = s.find((r) => r[5] === '1') || s[0]; return { x: +p[1], y: +p[2], w: +p[3], h: +p[4] }; } return target(true).catch(() => area('screen')); }
const spot = (p, r) => ({ x: Math.round(r.x + r.w * p.x), y: Math.round(r.y + r.h * p.y), w: 0, h: 0, name: 'that spot', type: 'Spot' });
async function locate(T, act, o = {}) { // calls act(element) when there is exactly one meaning; otherwise shows numbers
  if (!T) return no('Tell me what to click');
  if (T.here) { const c = ROW(await ask('cursor'), 'cursor'); return act({ cx: +c[1], cy: +c[2], x: +c[1], y: +c[2], w: 0, h: 0, name: 'here', type: 'Spot' }); }
  if (T.place) return act(spot(T.place, await area(T.place.of))); if (T.xy) return act({ x: T.xy[0], y: T.xy[1], w: 0, h: 0, name: T.xy.join(', '), type: 'Spot' });
  if (T.off) return locate(T.to, (e) => { const m = mid(e), d = T.px; const x = /left/.test(T.off) ? e.x - d : /right/.test(T.off) ? e.x + e.w + d : m.x, y = /above|over|up/.test(T.off) ? e.y - d : /below|under|down/.test(T.off) ? e.y + e.h + d : m.y; return act({ x, y, w: 0, h: 0, name: `${d} pixels ${T.off} ${label(e)}`, type: 'Spot' }); }, o);
  if (T.zone === 'desktop') await keys('win+d').then(() => sleep(500));
  const view = new View(T.zone === 'desktop' ? 'all' : 'front'); let f = await view.find(T, !o.quick);
  if (!f.sure) for (const alt of o.alts || []) { const g = await view.find(alt, false); if (g.sure && g.items.length) { f = g; break; } } // another way the speech was heard is exactly on screen
  if (f.sure && f.point) return act({ x: f.point.x, y: f.point.y, w: 0, h: 0, name: `beside ${T.to.full || ''}`, type: 'Spot' });
  if (f.sure && f.items.length === 1) return act(f.items[0]);
  if (f.sure && f.items.length > 1) { const items = f.items.slice(0, 40); await number(items, act); return ok(`${items.length} matches: say a number`, { asked: true }); }
  if (T.placeElse) return act(spot(T.placeElse, await area(T.placeElse.of))); if (o.else) return o.else(view);
  // Only a guess, or nothing at all: the AI helper gets a go, if it is on. "Third video" and the desktop stay with the rules.
  const ai = () => (o.think === false || (o.exact && o.quick) || T.nth !== undefined || T.zone === 'desktop' ? null : aiPick(o.said || `click ${T.full || T.text}`, act, view));
  if (f.items.length && !o.exact) { const r = await ai(); if (r) return r; const items = f.items.slice(0, 6); await number(items, act, true); return ok(items.length > 1 ? 'Not sure. Did you mean one of these? Say the number' : `Not sure. Did you mean "${label(items[0])}"? Say "yes"`, { asked: true, ...(items.length === 1 && T.text && !T.kindOnly ? { suggest: { from: T.text, to: label(items[0]) } } : {}) }); }
  if (!o.again && !halt && T.text && !T.rel && T.nth === undefined && !T.region && !T.kindOnly && T.zone !== 'desktop') { // scrolled out of sight, or the page is still loading: one more look
    const hid = R.prep(elements(await ask('scan', 'hidden').catch(() => [])).els), r = R.ranked(hid, T, { icons: false }).filter((x) => x.s >= 90);
    if (r.length === 1 && /o/.test(r[0].e.flags || '') && (await ask('into', r[0].e.id).then(() => true, () => false))) { await nap(400); return locate(T, act, { ...o, again: true }); }
    if (!r.length) { await nap(700); return locate(T, act, { ...o, again: true }); }
  }
  if (!f.items.length || o.exact) { const r = await ai(); if (r) return r; }
  const what = T.full || T.text, near = T.text && !T.kindOnly ? closest((view.seen && view.seen.els) || [], T.text) : null;
  return no(f.missing && norm(f.missing) !== norm(what) ? `Can't see "${f.missing}" on screen` : `Can't see "${what}" on screen`, near ? { suggest: { from: T.text, to: near } } : {});
}
// The name on screen closest to one that wasn't found ("Archieve" -> "Archive"), so the window can offer it as a one-tap fix.
// Plain letter-by-letter distance: it only suggests, the person decides.
function edits(a, b) { const d = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } } return d[b.length]; }
function closest(els, text) {
  const want = norm(text); if (want.length < 3) return null; let best = null;
  for (const e of els) {
    if (e.kind !== 'front' && e.kind !== 'popup') continue; if (!CLICKABLE.has(e.type)) continue;
    const name = R.bare(e.name).trim(), k = norm(name); if (!k || k === want || k.length > 40) continue;
    const d = edits(want, k), score = 1 - d / Math.max(want.length, k.length);
    if (score >= 0.6 && (!best || score > best.score)) best = { name, score };
  }
  return best ? best.name : null;
}
const at = (e) => { const m = mid(e); return [Math.round(m.x), Math.round(m.y)]; };
const clicker = (c) => async (e) => {
  await clear(); if (e.kind === 'front' || e.type === 'Spot') await target().catch(() => {});
  if (c.hold) { await ask('move', ...at(e)); await ask('mouse', 'down'); await nap(c.hold * 1000); await ask('mouse', 'up'); return ok(`Held "${label(e)}"`); }
  await ask('click', ...at(e), c.button || 'left', c.count || 1); const how = c.button === 'right' ? 'Right-clicked' : c.button === 'middle' ? 'Opened in the background:' : c.count === 2 ? 'Double-clicked' : 'Clicked';
  return ok(e.type === 'Spot' ? `${how} ${e.name}` : `${how} "${label(e)}"`);
};
// The first of several names that is on screen. Only exact names, so it can't hit something else.
async function named(names, { icon = [], view = new View(), deep = true, skip, partial } = {}) {
  const look = (els) => { for (const n of names) { const q = norm(n); const hit = els.filter((e) => (CLICKABLE.has(e.type) || e.type === 'Ocr') && e.kind !== 'taskbar' && e.kind !== 'back' && (e.k === q || e.k2 === q || (partial && q.length > 5 && e.k.startsWith(q + ' '))) && !(skip && skip(e))); if (hit.length) return R.merge(hit); } const ic = els.filter((e) => e.cls && (icon.includes(e.cls) || (e.names || []).some((c) => icon.includes(c))) && e.conf > 0.8 && e.kind === 'front' && !(skip && skip(e))); return ic.length ? R.merge(ic) : null; };
  return look(R.prep(await view.ui())) || (deep ? look(R.prep(await view.all())) : null);
}

// ---- The AI helper: only when the rules have no answer ------------------------------------------------------------
// Never on by itself (app/brain.js), and it only ever chooses: the click, the "yes" questions and everything else are the
// usual ones. It gets the names on screen first, and a picture of the window only when none of those fits.
const nameOf = (e) => smart.label(e) || label(e);
// Ask first: when it can't be undone, when it was found in the picture, or when it isn't sure. "Yes" does it.
async function askFirst(e, act, why) { await number([e], act, true); return ok(`${why} Say "yes"`, { asked: true, ai: true }); }
// Thinking takes a moment and the screen may have changed: the same thing has to be there still.
async function still(e) { const same = R.prep(await new View().ui()).filter((x) => x.type === e.type && x.name === e.name && x.kind === e.kind).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0]; return same && Math.hypot(same.x - e.x, same.y - e.y) < 60 ? same : null; }
const moved = () => no("The screen changed while I was thinking, so I didn't click. Say it again");
const again = (act) => async (e) => { if (e.type === 'Spot') return act(e); const n = await still(e); if (!n) { await clear(); return moved(); } return act(n); };
// Finds what the words mean and does act on it. null: it has no answer either, so the usual "Can't see it" follows.
async function aiPick(said, act, view = new View()) {
  if (!brain.active()) return null; const stopped = () => halt;
  try {
    const els = R.prep(await view.ui()); say(`${said}\x1dThinking…\x1dok`); const got = await smart.pick(brain, els, said, stopped); if (halt) return no('Stopped');
    if (got && got.items.length > 1) { await number(got.items.slice(0, 40), again(act)); return ok(`${got.items.length} matches: say a number`, { asked: true, ai: true }); }
    if (got) {
      const e = got.items[0], name = nameOf(e); if (smart.risky(name, said)) return askFirst(e, again(act), `Click "${name}"?`); if (!got.sure) return askFirst(e, again(act), `Did you mean "${name}"?`);
      const n = await still(e); if (halt) return no('Stopped'); if (!n) return moved(); const r = await act(n); return { ...r, ai: true };
    }
    if (!brain.sees() || !smart.POINTS.test(smart.bareSay(said))) return null; // only "click ..." and the like can mean a place in the picture
    const shots = await view.shot(); say(`${said}\x1dLooking at the screen…\x1dok`); const w = await target(true), frame = { x: w.x, y: w.y, w: w.w, h: w.h }, p = await smart.look(brain, shots, frame, els, said); if (halt) return no('Stopped'); if (!p) return null;
    return askFirst(p, async (e) => { const now = await target(true).catch(() => null); if (!now || now.id !== w.id || now.x !== w.x || now.y !== w.y || now.w !== w.w || now.h !== w.h) { await clear(); return moved(); } return act(e); }, p.on ? `Is it "${p.on}", at the number?` : 'Is it where the number is?');
  } catch { return null; } // it stopped or took too long: as if it wasn't there
}
// Words no rule understood, that were meant for the computer (smart.worth). One step only, never a chain of them.
async function think(c) {
  const none = no('Not a command, did nothing', { matched: false }); if (!brain.active()) return none; const said = c.text, view = new View();
  try {
    const way = (smart.bareSay(said).match(/^(double|right|middle)[ -]?click/i) || [])[1], act = clicker(way && way.toLowerCase() === 'double' ? { count: 2 } : way ? { button: way.toLowerCase() } : {});
    const points = smart.POINTS.test(smart.bareSay(said)); let kind = 'click';
    if (!points) { const els = R.prep(await view.ui()), app = view.front && view.front.title ? appOf({ title: view.front.title, proc: view.front.proc || '' }) : ''; say(`${said}\x1dThinking…\x1dok`); kind = await smart.route(brain, app, els, said); if (halt) return no('Stopped');
      if (['press', 'type', 'scroll', 'open'].includes(kind)) {
        const line = await smart.command(brain, kind, app, els, said), cmds = line && P.parse(line); if (halt) return no('Stopped'); if (!cmds || cmds.length !== 1 || !AI_MAY[kind].includes(cmds[0].id)) return none;
        const x = cmds[0]; if (kind === 'type') { const f = await focused(); if (!f.editable || /pass ?(?:word|code|phrase)|\bpin\b|secret/i.test(f.name || '')) return none; }
        if (kind === 'press' ? smart.riskyKeys(x.combo) || smart.risky(said) : smart.risky(said, line)) return confirmStep(line, x);
        const r = await act_(x); return { ...r, ai: true };
      }
      if (kind !== 'click') return none; }
    return (await aiPick(said, act, view)) || (points ? no("Can't see that on screen") : none);
  } catch { return none; }
}
const AI_MAY = { press: ['key'], type: ['type'], scroll: ['scroll', 'edge'], open: ['open', 'switch', 'goto'] }; // what each kind may turn into; anything else is dropped
const act_ = (c) => act(c, { think: false });

// ---- Apps and windows ---------------------------------------------------------------------------------------
let apps = [];
const windows = async () => (await ask('windows')).filter((r) => r[0] === 'win').map((r) => ({ id: r[1], proc: r[2], title: r[3] }));
const parts = (w) => w.title.split(/ [-–—] /).map((t) => t.trim()).filter(Boolean);
// The app a window belongs to: "flights - Google Chrome" is Chrome, not "flights".
function appOf(w) { const p = parts(w), known = (t) => t && apps.some((a) => squash(a) === squash(t)); return known(p[p.length - 1]) ? p[p.length - 1] : known(p[0]) ? p[0] : p[p.length - 1] || w.proc; }
async function windowsOf(said) { const all = (await windows()).map((w) => ({ ...w, app: appOf(w) })); let name = R.app(all.map((w) => w.app), said); if (name) return { name, list: all.filter((w) => w.app === name) }; name = R.app(all.map((w) => w.proc), said); return name ? { name, list: all.filter((w) => w.proc === name) } : { name: null, list: [] }; }
async function focus(w, name) { await ask('focus', w.id); return ok(`Switched to ${name}`); }
async function openApp(name) {
  const has = async () => (await windows()).find((w) => squash(appOf(w)) === squash(name)); const w = await has(); if (w) return focus(w, name);
  const r = await run('open_app', { name }); if (!r.ok) return r; // wait until it is in front, so "type hello" goes there
  for (let i = 0; i < 24 && !halt; i++) { await sleep(300); const n = await has(); if (n) { await sleep(200); await focus(n, name).catch(() => {}); return ok(`Opened ${name}`); } } return ok(`Started ${name}`);
}
const site = (said) => SITES[norm(said).replace(/ (?:website|site|web|page)$/, '')] || SITES[norm(said)];
// In a browser the address goes into that browser; anywhere else the default browser opens it.
async function visit(u, fresh) { const w = await target().catch(() => ({})); if (!BROWSERS.has(w.proc)) return url(u); await keys(fresh ? 'ctrl+t' : 'ctrl+l'); await sleep(fresh ? 350 : 90); await write(u); await keys('enter'); return ok(`Opened ${u.replace(/^https?:\/\/(?:www\.)?/, '').slice(0, 60)}`); }
const url = (u) => run('open_url', { url: u }).then((r) => (r.ok ? ok(`Opened ${u.replace(/^https?:\/\/(?:www\.)?/, '').slice(0, 60)}`) : r));
const folder = (name) => { spawn('explorer.exe', [FOLDERS[name]], { detached: true, stdio: 'ignore' }).unref(); return ok(`Opened ${name}`); };
async function openTitle(said) { const pairs = (await windows()).flatMap((w) => parts(w).map((t) => [t, w])); const hit = R.app(pairs.map((p) => p[0]), said); return hit ? focus(pairs.find((p) => p[0] === hit)[1], hit) : null; }
const exactOnScreen = async (T, view = new View()) => { if (!T || (T.text && norm(T.text).length < 2)) return null; const els = R.prep(await view.ui()).filter((e) => e.kind === 'front' || e.kind === 'popup'); const f = T.nth !== undefined || T.rel || T.region ? await R.find(els, T, view.opts()) : null; if (f) return f.sure && f.items.length ? f.items : null; const hit = R.ranked(els, T, { icons: false }).filter((x) => x.s >= 95 && CLICKABLE.has(x.e.type)).map((x) => x.e); return hit.length ? R.merge(hit) : null; };
const opener = (e) => clicker({ count: /^(ListItem|DataItem)$/.test(e.type) && /explorer/.test(e.proc || '') ? 2 : 1 })(e); // files and desktop icons need a double click
const each = async (items, act) => { if (items.length === 1 || (items.every((e) => /explorer/.test(e.proc || '') && e.k === items[0].k) && items.some((e) => e.type === 'TreeItem'))) return act(items[0]); /* the same folder in the list and the side pane */ await number(items.slice(0, 40), act); return ok(`${items.length} matches: say a number`, { asked: true }); };
async function open(c) { const { name, target: T } = c;
  const key = norm(name).replace(/ (?:folder|app)$/, ''); const a = !T || T.nth === undefined && !T.rel && !T.region ? R.app(apps, name) : null; const exact = a && squash(a) === squash(name);
  if (exact) return openApp(a); const on = await exactOnScreen(T); if (on) return each(on, opener); if (c.settings) return run('open_settings_page', { page: c.settings }); if (a) return openApp(a); if (FOLDERS[key]) return folder(key);
  const s = site(name); if (s) return visit(s, true); const t = await openTitle(name); if (t) return t; return locate(T, opener);
}
async function switchTo({ name, target: T }) { const a = await windowsOf(name); if (a.name) return focus(a.list[0], a.name); const t = await openTitle(name); if (t) return t; const tab = await tabNamed(name); if (tab) return tab; const app = R.app(apps, name); if (app) return openApp(app); const s = site(name); if (s) return visit(s, true); return T ? scrollTo({ target: T, dir: 'down' }) : no(`"${name}" isn't open`); } // "show the comments"
async function goto({ name, target: T }) { const t = await tabNamed(name); if (t) return t; const a = await windowsOf(name); const on = await exactOnScreen(T); if (on) return each(on, opener); if (a.name) return focus(a.list[0], a.name); const s = site(name); if (s) return visit(s); const app = R.app(apps, name); if (app) return openApp(app); const key = norm(name).replace(/ folder$/, ''); if (FOLDERS[key]) return folder(key); const seen = await new View().find(T, false); return seen.sure && seen.items.length ? each(seen.items, opener) : scrollTo({ target: T, dir: 'down' }); }
async function tabNamed(name, close) {
  const tabs = R.prep((await ask('tabs', [...BROWSERS].join(','))).filter((r) => r[0] === 'tab').map((r) => ({ id: r[1], win: r[2], name: r[3] || '', type: 'TabItem', x: 0, y: 0, w: 9, h: 9, flags: 'e' }))); const hit = R.ranked(tabs, { text: name, full: name }, { icons: false }); if (!hit.length || hit[0].s < 82) return null;
  const e = hit[0].e; await ask('focus', e.win).catch(() => {}); const b = ROW(await ask('box', e.id), 'box').slice(1).map(Number); await ask('click', Math.round(b[0] + Math.min(b[2] / 2, 60)), Math.round(b[1] + b[3] / 2), close ? 'middle' : 'left', 1); return ok(`${close ? 'Closed' : 'Switched to'} the "${label(e).slice(0, 40)}" tab`);
}
async function tab(c) {
  if (c.name) { const r = await tabNamed(c.name, c.close); if (r) return r; const T = { text: c.name, full: c.name + ' tab', kind: 'tab' }; return locate(T, clicker({ button: c.close ? 'middle' : 'left' })); }
  const w = await target(); if (BROWSERS.has(w.proc) && (c.n === -1 || (c.n > 0 && c.n < 9))) return keys(`ctrl+${c.n === -1 ? 9 : c.n}`, 1, c.n === -1 ? 'Last tab' : `Tab ${c.n}`); return locate({ kind: 'tab', nth: c.n, text: '', full: '' }, clicker({}));
}
async function state(c) { if (c.name) { const a = await windowsOf(c.name); if (!a.name) return no(`"${c.name}" isn't open`); for (const w of a.list) await ask('state', c.to, w.id); return ok(`${{ min: 'Minimized', max: 'Maximized', restore: 'Restored' }[c.to]} ${a.name}`); } const w = await target(); await ask('state', c.to); return ok(`${{ min: 'Minimized', max: 'Maximized', restore: 'Restored' }[c.to]} ${appOf(w)}`); }
// Same as pressing the X, so an app with unsaved work still asks first.
async function close() { const w = await target(); await ask('state', 'close', w.id); return ok(`Closed ${appOf(w)}`); }
async function closeApp({ name }) { const a = await windowsOf(name); if (a.name) { for (const w of a.list) await ask('state', 'close', w.id); return ok(`Closed ${a.name}`); } const t = await tabNamed(name, true); return t || no(`"${name}" isn't open`); }

// ---- Typing -----------------------------------------------------------------------------------------------------
let typed = null; // the last thing we typed, for spacing and "scratch that"
const SYMBOLS = {}; for (const [ch, names] of Object.entries(MARKS)) for (const n of names.split('|')) SYMBOLS[n] = ch; Object.assign(SYMBOLS, { space: ' ', 'new line': '\n', 'next line': '\n', 'new paragraph': '\n\n', tab: '\t' });
function spoken(text, title) { // "hello comma how are you question mark" -> "hello, how are you?"
  const whole = SYMBOLS[text.toLowerCase().trim()]; if (whole) return whole;
  if (/^Calculator$/i.test(title)) return text.replace(/\b(?:into|times|multiplied by|x|cross)\b|×/gi, '*').replace(/\b(?:divided by|by|over)\b|÷/gi, '/').replace(/\b(?:plus|and)\b/gi, '+').replace(/\bminus\b/gi, '-').replace(/\bpoint\b/gi, '.').replace(/\b(?:equals?|equal to)\b/gi, '=').replace(/\s+/g, '');
  let t = text.replace(/(\S+) at the rate(?: of)? (\S+(?: dot \S+)*)/gi, (m, a, b) => `${a}@${b.replace(/ dot /gi, '.')}`).replace(/(@\S+) dot (com|in|org|net|co|io|edu|gov)\b/gi, '$1.$2');
  t = t.replace(/ ?\b(comma|full stop|question mark|exclamation mark|exclamation point|semicolon|new line|next line|new paragraph)\b ?/gi, (m, w) => { const c = SYMBOLS[w.toLowerCase()]; return c[0] === '\n' ? c : c + ' '; });
  return t.replace(/ ?\bopen (?:quote|quotes|inverted commas)\b ?/gi, ' "').replace(/ ?\b(?:close|end) (?:quote|quotes|inverted commas)\b/gi, '"').replace(/[ ]+$/, '');
}
async function field(said, view = new View()) { // the text box the person named: by its own name, then by the label beside it
  const els = R.prep(await view.ui()); const boxes = els.filter((e) => (e.type === 'Edit' || e.type === 'ComboBox' || /v/.test(e.flags)) && e.kind !== 'taskbar' && e.kind !== 'back' && !/d/.test(e.flags)); const T = P.target(said) || {};
  const tries = [said, T.text, norm(said).replace(/ (?:field|box|text box|bar|input|area)$/, '')].filter(Boolean); for (const t of tries) { const hit = R.ranked(boxes, { text: t, full: t, kind: 'field' }, { icons: false }).filter((x) => x.s >= 80); if (hit.length) { const top = R.best(hit); if (/search/i.test(said)) { const page = top.filter((e) => !/address/i.test(e.name)); if (page.length) return page[0]; } return top[0]; } }
  if (T.nth !== undefined) { const r = R.reading(boxes); return T.nth > 0 ? r[T.nth - 1] : r[r.length + T.nth]; } const page = R.content(boxes.length ? els : []).filter((e) => boxes.includes(e)); const generic = /^(?:the )?(?:text|input|search|message|chat|edit|entry)?(?: ?(?:box|field|bar|area|input))?$/i.test(String(T.kindOnly ? T.text : said));
  if (T.text && !generic) { const lab = await R.find(els, { text: T.text, full: T.text, rel: undefined }, view.opts()); if (lab.sure && lab.items.length === 1 && boxes.length) { const l = R.boxMid(lab.items[0]); const near = boxes.map((b) => ({ b, d: Math.abs(R.boxMid(b).y - l.y) < b.h ? Math.max(0, b.x - l.x) : b.y > l.y ? (b.y - l.y) * 1.5 + Math.abs(b.x - lab.items[0].x) : 9999 })).sort((a, b) => a.d - b.d)[0]; if (near.d < 500) return near.b; } }
  if (generic) { const f = boxes.find((e) => /f/.test(e.flags)); if (f) return f; const p = page.length ? page : boxes.filter((e) => !/address/i.test(e.name)); if (p.length === 1) return p[0]; if (/message|chat/i.test(said) && p.length) return p.sort((a, b) => b.y - a.y)[0]; return null; } return null;
}
async function type(c) {
  let text = c.text; if (c.field) { const f = await field(c.field); if (f) { await clicker({})(f); await sleep(120); if (c.replace || /search/i.test(c.field)) await keys('ctrl+a'); } else if (c.whole && !c.strict) text = c.whole; else return no(`Can't see the "${c.field}" box`); }
  const w = await target(); let t = c.literal ? text : spoken(text, w.title); const follows = !c.literal && !c.field && typed && typed.id === w.id && Date.now() - typed.at < 120000 && !/\s$/.test(typed.text);
  if (follows && /^[\p{L}\p{N}]/u.test(t) && !/^Calculator$/i.test(w.title)) t = ' ' + t; // "type also" after "type hello"
  await write(t); typed = { id: w.id, at: Date.now(), text: t }; if (c.enter) { await sleep(60); await keys('enter'); typed = null; } return ok(`Typed "${t.trim() || t.replace(/ /g, 'space').replace(/\n/g, 'new line')}"${c.enter ? ' and pressed Enter' : ''}`);
}
async function edit(what) {
  if (what === 'select word') { await keys('ctrl+left'); return keys('ctrl+shift+right', 1, 'Selected the word'); } if (what === 'select paragraph') { await keys('ctrl+up'); return keys('ctrl+shift+down', 1, 'Selected the paragraph'); }
  await keys('home'); await keys('shift+end'); return what === 'select line' ? ok('Selected the line') : keys('backspace', 1, 'Deleted the line');
}
async function pickText(text, del) { await target(); const want = SYMBOLS[text.toLowerCase()] || text; const found = async (t) => ROW(await ask('select', t).catch(() => []), 'found')?.[1] === '1'; if (!(await found(want)) && !(want !== text && (await found(text)))) return null; if (del) await keys('backspace'); return ok(`${del ? 'Deleted' : 'Selected'} "${text}"`); }
async function scratch() { const w = await target(); if (!typed || typed.id !== w.id) return keys('ctrl+z', 1, 'Undone'); const t = typed; typed = null; const n = [...t.text].length; for (let left = n; left > 0; left -= 100) await keys('backspace', Math.min(100, left)); return ok(`Removed "${t.text.trim()}"`); }
async function clearField(c) { if (c.field) { const f = await field(c.field); if (!f) return no(`Can't see the "${c.field}" box`); await clicker({})(f); await sleep(80); } if (!(await focused()).editable) return no('Click a text box first, then say "clear"'); await keys('ctrl+a'); return keys('backspace', 1, 'Cleared the text'); }

// ---- Search ---------------------------------------------------------------------------------------------------------
const FINDERS = { google: 'https://www.google.com/search?q=', youtube: 'https://www.youtube.com/results?search_query=', 'youtube music': 'https://music.youtube.com/search?q=', amazon: 'https://www.amazon.in/s?k=', flipkart: 'https://www.flipkart.com/search?q=', wikipedia: 'https://en.wikipedia.org/w/index.php?search=', maps: 'https://www.google.com/maps/search/', bing: 'https://www.bing.com/search?q=', github: 'https://github.com/search?q=', reddit: 'https://www.reddit.com/search/?q=', netflix: 'https://www.netflix.com/search?q=', spotify: 'https://open.spotify.com/search/', crunchyroll: 'https://www.crunchyroll.com/search?q=', twitter: 'https://x.com/search?q=', linkedin: 'https://www.linkedin.com/search/results/all/?keywords=', images: 'https://www.google.com/search?tbm=isch&q=' };
const WHERE = { 'you tube': 'youtube', 'google maps': 'maps', 'google images': 'images', 'the internet': 'google', internet: 'google', 'the web': 'google', browser: 'google', 'the browser': 'google', chrome: 'google' };
async function search(c) {
  if (c.where) return visit((FINDERS[WHERE[c.where] || c.where] || FINDERS.google) + encodeURIComponent(c.text), true).then((r) => (r.ok ? ok(`Searched for "${c.text}"`) : r)); const w = await target().catch(() => null);
  if (w) { const view = new View(); const els = R.prep(await view.ui()); const box = els.filter((e) => (e.type === 'Edit' || e.type === 'ComboBox') && e.kind !== 'taskbar' && e.kind !== 'back' && /search|find|look up/i.test(`${e.name} ${e.alt} ${e.aid}`) && !/address/i.test(e.name)).sort((a, b) => /f/.test(b.flags) - /f/.test(a.flags) || a.y - b.y)[0];
    if (box) { await clicker({})(box); await sleep(150); await keys('ctrl+a'); await write(c.text); await sleep(60); await keys('enter'); return ok(`Searched for "${c.text}"`); } const b = els.filter((e) => e.type === 'Button' && e.kind === 'front' && /^(?:open )?search(?: button)?$/.test(e.k)); if (b.length === 1 && !BROWSERS.has(w.proc)) { await clicker({})(b[0]); await sleep(500); await write(c.text); await sleep(60); await keys('enter'); return ok(`Searched for "${c.text}"`); }
    if (BROWSERS.has(w.proc)) { await keys('ctrl+l'); await sleep(80); await write(c.text); await keys('enter'); return ok(`Searched for "${c.text}"`); } }
  return search({ ...c, where: 'google' });
}
async function findText(c) { const w = await target(); await keys('ctrl+f'); await sleep(250); await write(c.text); if (!BROWSERS.has(w.proc)) { await sleep(60); await keys('enter'); } return ok(`Looking for "${c.text}"`); }

// ---- Video and music ---------------------------------------------------------------------------------------------------
const isYouTube = (w) => /youtube/i.test(w.title) && !/youtube music/i.test(w.title);
// The picture itself: the biggest thing in the window that calls itself a player or a video.
const PLAYERISH = /\b(?:video player|media player|player|video|movie|playback)\b/i;
const playerIn = (els, w) => els.filter((e) => e.kind === 'front' && e.w >= 240 && e.h >= 135 && e.w <= w.w + 8 && PLAYERISH.test(`${e.name} ${e.aid}`) && !/v/.test(e.flags || '')).sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
// Players hide their buttons until the pointer moves over the picture, so move it there (or wiggle it if it is already there).
async function wake(again) {
  const w = await target(); let p = null; try { p = playerIn(R.prep(await new View().ui()), w); } catch {}
  const box = p || { x: w.x, y: w.y + w.h * 0.15, w: w.w, h: w.h * 0.7 }, inside = w.inside && w.mx >= box.x && w.mx < box.x + box.w && w.my >= box.y && w.my < box.y + box.h;
  const x = inside && !again ? w.mx : Math.round(box.x + box.w / 2), y = inside && !again ? w.my : Math.round(box.y + box.h * (again ? 0.7 : 0.6));
  await ask('move', x, y); await sleep(40); await ask('move', x + 4, y + 2); await nap(again ? 450 : 300); return { ...w, player: p };
}
// Keys a player answers to, for when its buttons are hidden or have no name. Only players whose keys are documented.
const PLAYER_KEYS = [
  { is: (w) => isYouTube(w), keys: { captions: 'c', full: 'f', mute: 'm', playpause: 'k', faster: 'shift+.', slower: 'shift+,', theater: 't', mini: 'i', nextep: 'shift+n', prevep: 'shift+p' } },
  { is: (w) => /netflix/i.test(w.title), keys: { full: 'f', mute: 'm', playpause: 'space', intro: 's' } },
  { is: (w) => /^vlc$/.test(w.proc), keys: { captions: 'v', full: 'f', mute: 'm', playpause: 'space', faster: ']', slower: '[' } }
];
const keysOf = (w) => (PLAYER_KEYS.find((p) => p.is(w)) || {}).keys || {};
// Press the player's own key, but never into a text box: a "c" meant for captions would land in the search box instead.
async function playerKey(w, what, label, times = 1) {
  const k = keysOf(w)[what]; if (!k) return null;
  if ((await focused()).editable) { const v = new View(), p = w.player ? playerIn(R.prep(await v.ui()), w) : null; if (p) await ask('focusel', p.id).catch(() => {}); if ((await focused()).editable) return no('The typing cursor is in a text box. Click the video once, then say it again'); }
  return keys(k, times, label);
}
// A player button: show the controls and look; if they are slow or hid again, show them once more and look harder.
async function playerButton(names, icon, pick = (b) => b.sort((a, c) => c.y - a.y)[0]) {
  let w = await wake(), b = await named(names, { icon, deep: false }); if (!b && !halt) { w = await wake(true); b = await named(names, { icon }); }
  return { w, e: b ? pick(b) : null };
}
const hidden = (what) => `Can't see a ${what} button. Move the mouse over the video and say it again, or say "show numbers"`;
const player = async (what, s = 0) => { const w = await target(true).catch(() => ({ proc: '' })); const m = ROW(await ask('media', what, s, w.proc, w.title || '').catch(() => []), 'media'); return m && m[1] !== 'none' && m[1] !== 'other' ? { ok: m[1] === 'ok', playing: m[2] === 'Playing', pos: +m[3], end: +m[4], seek: m[5] === '1' } : null; };
const FULL = ['Full screen', 'Fullscreen', 'Enter full screen', 'Enter fullscreen', 'View full screen', 'Go full screen', 'Full-screen', 'Toggle fullscreen', 'Maximize video'], UNFULL = ['Exit full screen', 'Exit fullscreen', 'Leave full screen', 'Exit full-screen'];
let f11 = false;
async function media({ what }) {
  if (what === 'play' || what === 'pause' || what === 'playpause') { // the player in front, then its own button, then whatever else is playing
    const cmd = what === 'playpause' ? 'toggle' : what, done = { play: 'Playing', pause: 'Paused', playpause: 'Play/pause' }[what]; const mine = await player('my' + cmd); if (mine && mine.ok) return ok(done);
    const b = what === 'playpause' ? null : await named(what === 'pause' ? ['Pause', 'Pause video'] : ['Play', 'Play video', 'Resume'], { deep: false }); if (b && b.length === 1) return clicker({})(b[0]); const p = await player(cmd); return p && p.ok ? ok(done) : keys('mediaplaypause', 1, 'Play/pause');
  }
  if (what === 'mute') return keys('volumemute', 1, 'Mute/unmute');
  if (what === 'next' || what === 'previous') { const p = await player(what === 'next' ? 'next' : 'prev'); if (p && p.ok) return ok(what === 'next' ? 'Next one' : 'Previous one'); return keys(what === 'next' ? 'medianext' : 'mediaprev', 1, what === 'next' ? 'Next one' : 'Previous one'); }
  if (what === 'nextany' || what === 'prevany') { const n = what === 'nextany'; const b = await named(n ? ['Next', 'Next page', 'Continue', 'Next Episode'] : ['Previous', 'Back', 'Previous page'], { deep: false }); return b && b.length === 1 ? clicker({})(b[0]) : media({ what: n ? 'next' : 'previous' }); }
  if (/frame$/.test(what)) { const w = await target(); const p = (await player('mypause')) || (await player('pause')); if (isYouTube(w)) return keys(what === 'nextframe' ? '.' : ',', 1, what === 'nextframe' ? 'Next frame' : 'Previous frame'); if (p) { await nap(120); const s = await player('seek', Math.max(0, p.pos + (what === 'nextframe' ? 0.042 : -0.042)).toFixed(3)); if (s && s.ok) return ok(what === 'nextframe' ? 'Next frame' : 'Previous frame'); } return no("This player can't step by frame"); }
  if (/chapter$/.test(what)) { const n = what === 'nextchapter', { w, e } = await playerButton(n ? ['Next chapter'] : ['Previous chapter']); if (e) return clicker({})(e); return isYouTube(w) ? keys(n ? 'ctrl+right' : 'ctrl+left', 1, n ? 'Next chapter' : 'Previous chapter') : no("Can't see chapters in this player"); }
  if (what === 'full') { const { w, e } = await playerButton([...FULL, ...UNFULL], ['fullscreen']); if (e) return clicker({})(e); const k = await playerKey(w, 'full', 'Full screen'); if (k) return k; f11 = true; return keys('f11', 1, 'Full screen'); }
  const w = await wake(), view = new View();
  if (what === 'unfull') { const b = await named(UNFULL, { view }); if (b) return clicker({})(b[0]); if (f11) { f11 = false; return keys('f11', 1, 'Left full screen'); } return keys('esc', 1, 'Left full screen'); }
  if (what === 'nextep' || what === 'prevep') { const n = what === 'nextep'; const b = await named(n ? ['Next Episode', 'Next video', 'Next', 'Play next episode', 'Watch next episode', 'Skip to next'] : ['Previous Episode', 'Previous video', 'Previous'], { view, icon: [n ? 'next' : 'previous'] }); if (b) return clicker({})(b.sort((a, c) => c.y - a.y)[0]); const k = await playerKey(w, n ? 'nextep' : 'prevep', n ? 'Next video' : 'Previous video'); if (k) return k; return media({ what: n ? 'next' : 'previous' }); }
  const t = { theater: { names: ['Theater mode', 'Theatre mode', 'Cinema mode', 'Default view'], yt: 't', say: 'Theatre mode' }, mini: { names: ['Miniplayer', 'Mini player', 'Picture in picture', 'Picture-in-picture'], yt: 'i', say: 'Mini player' } }[what];
  const b = await named(t.names, { view, icon: t.icon }); if (b) return clicker({})(b[0]); return (await playerKey(w, what, t.say)) || no(hidden(t.say.toLowerCase()));
}
const clockOf = (s) => { const m = String(s).match(/(\d{1,2}:)?\d{1,2}:\d{2}/g); return m ? m.map((t) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0)) : []; };
const hms = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };
async function seek(c) { // exact through Windows' media controls; otherwise click the right spot on the seek bar
  const go = async (mode) => { const p = await player(mode + 'status'); if (!p || !p.seek || !(p.end > 1)) return null; const to = Math.min(Math.max(0, c.at !== undefined ? c.at : c.pct !== undefined ? c.pct * p.end : p.pos + c.by), p.end - 0.5); const r = await player(mode + 'seek', to.toFixed(2)); return r && r.ok ? ok(`Went to ${hms(to)}`) : null; };
  const mine = await go('my'); if (mine) return mine;
  let w = await wake(), view = new View(), els = await view.ui(); const isBar = (e) => (e.type === 'Slider' || e.type === 'ProgressBar' || e.type === 'ScrollBar') && e.kind !== 'taskbar' && e.kind !== 'back' && e.w > 150 && e.w > e.h * 6; if (!els.some(isBar)) { w = await wake(true); view = new View(); els = await view.ui(); } const bars = els.filter((e) => (e.type === 'Slider' || e.type === 'ProgressBar' || e.type === 'ScrollBar') && e.kind !== 'taskbar' && e.kind !== 'back' && e.w > 150 && e.w > e.h * 6); const bar = bars.sort((a, b) => /seek|progress|scrub|time|position|playback/i.test(b.name + b.aid) - /seek|progress|scrub|time|position|playback/i.test(a.name + a.aid) || b.w - a.w)[0];
  if (bar) { const r = ROW(await ask('range', bar.id).catch(() => []), 'range') || []; const [val, min, max] = [+r[1], +r[2], +r[3]], said = clockOf(r[5] || ''); const near = els.filter((e) => e.type === 'Text' && Math.abs(e.y - bar.y) < 140).flatMap((e) => clockOf(e.name)); const total = r[3] && max - min > 100.5 && /\d/.test(r[3]) ? (max > 50000 ? (max - min) / 1000 : max - min) : Math.max(0, ...said, ...near); const f = c.pct !== undefined ? c.pct : total ? (c.at !== undefined ? c.at : ((val - min) / (max - min)) * total + c.by) / total : null;
    if (f !== null && isFinite(f)) { const x = Math.round(bar.x + Math.min(0.995, Math.max(0.002, f)) * bar.w); await ask('click', x, Math.round(bar.y + bar.h / 2)); return ok(total ? `Went to ${hms(f * total)}` : `Went to ${Math.round(f * 100)}%`); } }
  const other = await go(''); if (other) return other;
  if (c.at === 0 && isYouTube(w)) return keys('0', 1, 'Back to the start'); if (c.by !== undefined) { const step = isYouTube(w) ? 5 : 10; return keys(c.by > 0 ? 'right' : 'left', Math.max(1, Math.round(Math.abs(c.by) / step)), `Skipped ${c.by > 0 ? 'ahead' : 'back'} ${Math.abs(c.by)} seconds`); } if (c.pct !== undefined && isYouTube(w)) return keys(String(Math.min(9, Math.round(c.pct * 10))), 1, `Went to ${Math.round(c.pct * 10) * 10}%`); return no("Can't see a seek bar");
}
async function speed(c) { // the player's own speed control if it has one, else its keys
  const w = await target(); const direct = await named(['Playback speed', 'Speed', 'Playback rate'], { deep: false }); const kk = keysOf(w);
  if (!direct && kk.faster) { if (c.by) return playerKey(w, c.by > 0 ? 'faster' : 'slower', c.by > 0 ? 'Faster' : 'Slower');
    if (isYouTube(w)) { const r = await playerKey(w, 'slower', '', 8); if (!r.ok) return r; const up = Math.round((Math.min(2, c.to) - 0.25) / 0.25); return up > 0 ? keys('shift+.', up, `Speed ${0.25 + up * 0.25}x`) : ok('Speed 0.25x'); } }
  const { e } = await playerButton(['Playback speed', 'Speed', 'Playback rate', '1x', '1.0x', 'Normal']); if (!e) return no(hidden('speed')); await clicker({})(e); if (c.by) return ok('Opened the speed menu'); await nap(450);
  const o = await named([`${c.to}x`, `${c.to}`, `${c.to.toFixed(1)}x`, `${c.to.toFixed(2)}x`, c.to === 1 ? 'Normal' : `${c.to} x`], {}); return o ? clicker({})(o[0]) : ok(`Opened the speed menu: say "${c.to}" or pick it`);
}
const SKIPS = { intro: ['Skip Intro', 'Skip opening', 'Skip', 'Skip introduction'], recap: ['Skip Recap', 'Skip', 'Skip summary'], credits: ['Skip Credits', 'Next Episode', 'Skip outro', 'Skip ending', 'Skip'], ad: ['Skip Ad', 'Skip Ads', 'Skip', 'Skip ad now', 'Skip advertisement', 'Close ad'] };

// Settings a player keeps in a menu (quality, subtitle language, audio). Works through whatever menu the player has:
// take the value if it is showing, else open the entry for it, else the settings button, and look again.
const LISTED = { quality: ['Quality', 'Video quality', 'Resolution', 'Playback quality'], subtitles: ['Subtitles/CC', 'Subtitles', 'Captions', 'Closed captions', 'Subtitles/closed captions', 'Audio and subtitles', 'Audio & subtitles', 'Subtitle'], audio: ['Audio track', 'Audio', 'Audio language', 'Language', 'Dub', 'Audio and subtitles', 'Audio & subtitles'] };
const HD = { '2k': 1440, '4k': 2160, '8k': 4320, 'full hd': 1080, 'ultra hd': 2160, uhd: 2160, hd: 720, sd: 480 };
function wanted(els, what, value) {
  const heads = LISTED[what].map(norm), list = els.filter((e) => e.kind !== 'taskbar' && e.kind !== 'back' && !R.SKIP.has(e.type) && e.k && e.k.length < 45 && !heads.some((h) => e.k.startsWith(h)));
  if (what === 'quality') { const q = list.map((e) => ({ e, n: +((String(e.name).match(/\b(\d{3,4}) ?p/i) || [])[1] || 0) })); if (/^auto/.test(value)) return list.find((e) => /^auto/.test(e.k)); const real = q.filter((x) => x.n); if (real.length < 2) return null; if (/high|best|max/.test(value)) return real.sort((a, b) => b.n - a.n)[0].e; if (/low|worst|min/.test(value)) return real.sort((a, b) => a.n - b.n)[0].e; const v = value.replace(/ /g, ''), n = HD[value] || HD[v] || parseInt(v, 10); return (real.find((x) => x.n === n) || {}).e; }
  return list.filter((e) => e.k === value || e.k.startsWith(value + ' ')).sort((a, b) => CLICKABLE.has(b.type) - CLICKABLE.has(a.type) || a.k.length - b.k.length)[0];
}
async function playerOption(c) {
  await wake(); let again = false; const tried = new Set(), bottom = (l) => l.sort((a, b) => b.y - a.y)[0], heads = LISTED[c.what].map(norm);
  for (let i = 0; i < 5 && !halt; i++) {
    const view = new View(), ui = R.prep(await view.ui()), look = (els) => { const open = tried.size || els.some((e) => e.type === 'MenuItem' && heads.some((h) => e.k.startsWith(h))); if (open) { const v = wanted(els, c.what, c.value); if (v) return { e: v, last: true }; }
      const fresh = (l) => l.filter((e) => !tried.has(e.k) && e.kind !== 'taskbar' && e.kind !== 'back'); const entry = bottom(fresh(els.filter((e) => ['MenuItem', 'ListItem', 'RadioButton'].includes(e.type) && heads.some((h) => e.k.startsWith(h))))); if (entry) return { e: entry }; const gear = bottom(fresh(els.filter((e) => CLICKABLE.has(e.type) && (/^(?:settings|player settings|video settings|options|playback settings)$/.test(e.k) || (e.cls === 'settings' && e.conf > 0.85))))); if (gear) return { e: gear }; const btn = bottom(fresh(els.filter((e) => CLICKABLE.has(e.type) && heads.some((h) => e.k === h)))); return btn ? { e: btn } : null; };
    const hit = look(ui) || look(R.prep(await view.all())); if (!hit) { if (!tried.size && !again) { again = true; await wake(true); i--; continue; } break; } await clicker({})(hit.e); if (hit.last) return ok(`Set ${c.what} to ${label(hit.e)}`); tried.add(hit.e.k || hit.e.cls); await nap(450);
  }
  if (tried.size) await keys('esc'); return no(tried.size ? `This player has no "${c.value}" for ${c.what}` : `Can't see a ${c.what} setting`);
}
// On or off. When the player shows which it is, asking for what it already is does nothing.
const FLIPS = { captions: { names: ['Subtitles/closed captions', 'Subtitles/closed captions unavailable', 'Subtitles/CC turned on', 'Subtitles/CC turned off', 'Captions', 'Subtitles', 'Closed captions', 'CC', 'Subtitles/CC', 'Turn on captions', 'Turn off captions', 'Audio and subtitles', 'Audio & subtitles'], icon: ['captions'], key: 'c' }, autoplay: { names: ['Autoplay is on', 'Autoplay is off', 'Autoplay', 'Autoplay next video'] }, loop: { names: ['Loop', 'Repeat', 'Turn on repeat', 'Turn off repeat', 'Enable repeat', 'Disable repeat', 'Repeat off', 'Repeat all', 'Repeat one'], icon: ['repeat'] }, shuffle: { names: ['Shuffle', 'Turn on shuffle', 'Turn off shuffle', 'Enable shuffle', 'Disable shuffle', 'Shuffle play', 'Shuffle playlist'], icon: ['shuffle'] }, mute: { names: ['Mute', 'Unmute'] } };
function isOn(e, what) { const k = norm(e.name); if (what === 'mute') return /^unmute/.test(k); if (/unavailable/.test(k)) return undefined; if (/ (?:is |turned )?on$|^(?:turn off|disable) /.test(k)) return true; if (/ (?:is |turned )?off$|^(?:turn on|enable) /.test(k)) return false; return /T/.test(e.flags || '') ? true : /t/.test(e.flags || '') ? false : undefined; }
async function playerSwitch(c) {
  const f = FLIPS[c.what]; let { w, e: found } = await playerButton(f.names, f.icon), b = found ? [found] : null;
  if (!b && c.what === 'loop') { const bar = (await new View().ui()).filter((e) => e.type === 'Slider' && e.kind === 'front' && e.w > 150 && e.w > e.h * 6).sort((x, y) => y.w - x.w)[0]; /* the picture is just above its seek bar */ await ask('click', Math.round(bar ? bar.x + bar.w * 0.3 : w.x + w.w * 0.35), Math.round(bar ? bar.y - 60 : w.y + w.h * 0.4), 'right'); await nap(350); const menu = new View(); b = await named(['Loop'], { deep: false, view: menu }); if (!b && menu.seen.wins.some((x) => x.kind === 'popup')) await keys('esc'); } // browsers keep it in the video's right-click menu
  if (!b) { if (c.what === 'mute') return run('mute_toggle'); const k = await playerKey(w, c.what, `${c.what[0].toUpperCase() + c.what.slice(1)} switched`); return k || no(hidden(c.what)); }
  const e = b.sort((x, y) => y.y - x.y)[0], on = isOn(e, c.what); if (c.on !== undefined && on === c.on) { if (c.what === 'loop') await keys('esc').catch(() => {}); return ok(`${c.what[0].toUpperCase() + c.what.slice(1)} is already ${on ? 'on' : 'off'}`); } await clicker({})(e); return ok(`${c.what[0].toUpperCase() + c.what.slice(1)} ${c.on === undefined ? 'switched' : c.on ? 'on' : 'off'}`);
}
async function playerInfo(c) { const p = await player('status'); if (!p || !(p.end > 1)) return no("This player doesn't say how long it is"); return ok({ left: `${hms(p.end - p.pos)} left`, length: `${hms(p.end)} long`, position: `At ${hms(p.pos)} of ${hms(p.end)}` }[c.what]); }

// ---- Scrolling ---------------------------------------------------------------------------------------------------------------
let auto = null; const stopAuto = () => { if (!auto) return false; clearInterval(auto.t); auto = null; return true; };
async function over(c) { if (c.over) { const v = new View(), f = await v.find(c.over, false); let e = f.sure && f.items[0]; if (!e) { const q = norm(c.over.text); e = R.prep(await v.ui()).find((x) => x.k.includes(q) && x.h > 120); } const p = !e && /side|left|menu|nav/i.test(c.over.full) ? { x: 0.07, y: 0.5 } : !e && /right|chat|comment|panel/i.test(c.over.full) ? { x: 0.93, y: 0.5 } : null; if (e) await ask('move', ...at(e)); else if (p) { const s = spot(p, await target()); await ask('move', s.x, s.y); } else return no(`Can't see "${c.over.full}"`); return null; } const w = await target(); if (!w.inside) await ask('move', Math.round(w.x + w.w / 2), Math.round(w.y + w.h / 2)); return null; }
async function scroll(c) { const bad = await over(c); if (bad) return bad; const w = await target(true); const n = c.pages ? Math.max(1, Math.round((c.pages * w.h * 0.8) / 100)) : c.notches || 5; const side = c.dir === 'left' || c.dir === 'right'; await ask('wheel', (c.dir === 'down' || c.dir === 'left' ? -1 : 1) * n, side ? 'h' : 'v'); return ok(`Scrolled ${c.dir}`); }
async function edge(c) { const w = await target(); await ask('move', Math.round(w.x + w.w / 2), Math.round(w.y + w.h / 2)); const ed = (await focused()).editable; if (!ed) await keys(c.dir === 'up' ? 'ctrl+home' : 'ctrl+end'); for (let i = 0; i < 12; i++) await ask('wheel', c.dir === 'up' ? 4 : -4, 'v', 10); return ok(c.dir === 'up' ? 'Went to the top' : 'Went to the bottom'); }
async function scrollTo(c) { // jump straight to it when the app already knows where it is; otherwise keep scrolling until it shows up
  const seen = async (v) => { const els = R.prep(await v.ui()).filter((e) => e.kind === 'front' || e.kind === 'popup'); const f = await R.find(els, c.target, v.opts()); return f.sure && f.items.length ? f.items[0] : null; }; const text = c.target.full || ''; const hid = R.prep(elements(await ask('scan', 'hidden').catch(() => [])).els); const r = R.ranked(hid, c.target, { icons: false }).filter((x) => x.s >= 84);
  if (r.length) { const e = r[0].e; if (!/o/.test(e.flags)) return ok(`"${label(e)}" is already on screen`); if (await ask('into', e.id).then(() => true, () => false)) return ok(`Scrolled to "${label(e)}"`); }
  await over({}); let last = ''; for (let i = 0; i < 30 && !halt; i++) { await ask('wheel', c.dir === 'up' ? 6 : -6); await sleep(350); const v = new View(); const e = await seen(v); if (e) return ok(`Found "${label(e)}"`); const now = v.seen.els.filter((x) => x.kind === 'front').map((x) => x.name + x.y).join('|'); if (now === last && i > 1) break; last = now; } return no(halt ? 'Stopped' : `Can't find "${text}" on this page`);
}

// ---- Switches, sliders, menus -------------------------------------------------------------------------------------------------------
const toggle = (c) => { let T = c.target; if (T.kind === 'field' && /^box$/i.test(T.kindWord || '')) T = { ...T, kind: 'checkbox', text: '', kindOnly: false }; const act = async (e) => { const on = /T|S/.test(e.flags || ''), known = /[Tt]/.test(e.flags || ''); if (known && on === c.on) { await clear(); return ok(`"${label(e)}" is already ${c.on ? 'on' : 'off'}`); } return clicker({})(e); }; return (async () => { const v = new View(); const els = R.prep(await v.ui()).filter((e) => /[Tt]/.test(e.flags) && e.kind !== 'taskbar' && e.kind !== 'back'); if (T.text && !T.rel) { const r = R.ranked(els, T, { icons: false }).filter((x) => x.s >= 78); if (r.length) return each(R.merge(R.best(r)), act); const lab = await v.find({ ...T, kind: undefined, kindOnly: false }, false); if (lab.sure && lab.items.length === 1) { const l = lab.items[0], n = els.filter((e) => Math.abs(R.boxMid(e).y - R.boxMid(l).y) < Math.max(e.h, l.h)).sort((a, b) => Math.abs(a.x - l.x) - Math.abs(b.x - l.x))[0]; if (n) return act(n); } } return locate(T, act); })(); };
async function setValue(c) { // a slider, a number box, a text box or a list, whichever has that name
  const v = new View(), els = R.prep(await v.ui()).filter((e) => e.kind !== 'taskbar' && e.kind !== 'back'); const T = c.target; const pool = els.filter((e) => ['Slider', 'Spinner', 'ProgressBar', 'ScrollBar'].includes(e.type)); let e = null; const r = R.ranked(pool, { ...T, kind: undefined }, { icons: false }).filter((x) => x.s >= 72); if (r.length) e = r[0].e; else if (T.kind === 'slider' && pool.length === 1) e = pool[0]; else { const l = await v.find({ ...T, kind: undefined, kindOnly: false }, false); if (l.sure && l.items.length === 1 && pool.length) { const p = R.boxMid(l.items[0]); const n = pool.map((x) => ({ x, d: Math.abs(R.boxMid(x).y - p.y) + Math.max(0, x.x - p.x) * 0.2 })).sort((a, b) => a.d - b.d)[0]; if (n.d < 260) e = n.x; } }
  if (!e) { if (c.value !== undefined) { const f = await field(T.full, v); if (f) { await clicker({})(f); await sleep(80); await keys('ctrl+a'); await write(String(c.value)); return ok(`Set ${label(f)} to ${c.value}`); } } return no(`Can't see a "${T.full}" slider`); }
  const g = ROW(await ask('range', e.id), 'range'), [val, min, max] = [+g[1], +g[2], +g[3]], span = max - min; const unit = span > 0 && (c.pct || span <= 1.01 || c.value > max) ? span / 100 : 1; const to = Math.min(max, Math.max(min, c.by !== undefined ? val + c.by * (span / 100) : unit === 1 ? c.value : min + c.value * unit)); if (!(span > 0)) return no(`"${label(e)}" has no range`);
  if (g[4] === '0' && g[6] !== 'Chrome') { const done = await ask('setrange', e.id, to).then(() => true, () => false); if (done) return ok(`Set ${label(e)} to ${Math.round(to * 100) / 100}`); } const f = (to - min) / span; const pad = Math.min(9, (e.w > e.h ? e.w : e.h) * 0.05); if (e.w >= e.h) await ask('click', Math.round(e.x + pad + f * (e.w - 2 * pad)), Math.round(e.y + e.h / 2)); else await ask('click', Math.round(e.x + e.w / 2), Math.round(e.y + e.h - pad - f * (e.h - 2 * pad))); return ok(`Set ${label(e)} to ${Math.round(to * 100) / 100}`);
}
async function nudge(c) { const r = await run(c.what === 'volume' ? 'get_volume' : 'get_brightness'); const now = c.what === 'volume' ? r.volume : r.percent; if (typeof now !== 'number' || isNaN(now)) return c.what === 'volume' ? keys(c.by > 0 ? 'volumeup' : 'volumedown', Math.round(Math.abs(c.by) / 2), `Volume ${c.by > 0 ? 'up' : 'down'}`) : no("Can't change the brightness of this screen"); return run('set_' + c.what, { percent: Math.min(100, Math.max(0, now + c.by)) }); }
async function expand(c) { return locate(c.target, async (e) => { if ((c.open && /X/.test(e.flags || '')) || (!c.open && /x/.test(e.flags || ''))) return ok(`"${label(e)}" is already ${c.open ? 'open' : 'closed'}`); return clicker({})(e); }); }
async function choose(c, o) {
  if (c.from) { const r = await locate(c.from, async (e) => (/X/.test(e.flags || '') ? ok('') : clicker({})(e))); if (!r.ok || r.asked) return r; await sleep(450); return locate(P.target(c.option), clicker({}), o); } const T = c.target; if (T.nth !== undefined || T.rel || T.place || T.here || T.region) return locate(T, clicker({}), o);
  const on = await exactOnScreen(T); if (on) return each(on, clicker({})); if ((await focused()).editable) { const t = await pickText(c.text); if (t) return t; } return locate(T, clicker({}), o);
}

// ---- Popups -----------------------------------------------------------------------------------------------------------------------------
async function dismiss() { // the popup's own button, never the window's X
  const v = new View(), els = R.prep(await v.ui()), doc = els.filter((e) => e.type === 'Document').sort((a, b) => b.w * b.h - a.w * a.h)[0]; const pops = v.seen.wins.filter((w) => w.kind === 'popup'); const bad = (e) => e.kind === 'front' && (doc ? !R.inside(e, doc, 4) : e.y < v.frame.y + 46);
  const b = await named(['Close', 'Dismiss', 'No thanks', 'No, thanks', 'Not now', 'Maybe later', 'Skip for now', 'Remind me later', 'Later', 'Got it', 'Close dialog', 'Close popup', 'Close modal', 'Close ad', 'X', 'Cancel', 'OK'], { view: v, deep: false, skip: bad }); if (b) return clicker({})(b[b.length - 1]); if (!pops.length) { const c = R.prep(await v.all()).filter((e) => e.cls === 'close' && e.conf > 0.85 && e.kind === 'front' && !bad(e)); if (c.length === 1) return clicker({})(c[0]); } return keys('esc', 1, 'Pressed Esc to close it');
}
const COOKIES = { true: ['Accept all', 'Accept all cookies', 'Accept cookies', 'Allow all', 'Allow all cookies', 'Allow cookies', 'I accept', 'Accept', 'I agree', 'Agree', 'Agree and close', 'Accept and continue', 'Accept & continue', 'Yes, I agree', 'Got it', 'OK', 'Allow'], false: ['Reject all', 'Reject all cookies', 'Reject cookies', 'Decline all', 'Decline', 'Reject', 'Only necessary', 'Necessary cookies only', 'Use necessary cookies only', 'Only essential', 'Essential only', 'Reject non-essential', 'Continue without accepting', 'Deny', 'Refuse all'] };

// ---- Each action --------------------------------------------------------------------------------------------------------------------------
const held = new Set();
async function play(c, o) { const T = c.target; const v = new View(); const on = await v.find(T.text && T.nth === undefined && !T.rel ? { text: 'play ' + T.text, full: 'play ' + T.full } : T, false); if (on.sure && on.items.length === 1) return clicker({})(on.items[0]); return locate(T, clicker({}), o); }
// Command id (from parse.js) -> the function that does it. c is the command, o what the runner knows (o.sure: "yes" was said).
// Each returns ok(...) or no(...). Several to a line, so search for the id, like "scrollto:".
const DO = {
  key: shortcut, keytype: keyType, shell, timer, calc, stamp, confirm: (c) => confirmStep(c.ask, c.then), digit: (c) => (showing() && c.times === 1 ? DO.pick({ n: c.n }) : keys(String(c.n), c.times)),
  click: (c, o) => { if (c.strict) return locate(c.target, clicker(c), { ...o, quick: true, exact: true }); const also = c.also || c.else; return locate(c.target, clicker(c), { ...o, exact: c.target.exact, quick: c.target.exact, else: also ? () => (c.also ? locate(c.also, clicker(c), o) : act(c.else, o)) : null }); },
  pick: async (c, o) => { if (showing()) { const e = shown.items[c.n - 1], g = shown.grid, a = shown.act; if (!e) return no(`There is no number ${c.n}`); if (g && e.w > 40 && !c.final) { await ask('move', Math.round(e.x + e.w / 2), Math.round(e.y + e.h / 2)); await grid(e, a); return ok('Say another number, or "click"', { asked: true }); } return a(e); } if (c.bare) return no('No numbers are showing'); const said = String(c.said || c.n); const view = new View(); for (const t of [said, String(c.n)]) { const f = await view.find({ text: t, full: t }, t === said); if (f.sure && f.items.length) return each(f.items, clicker({})); } return no(`Can't see "${said}" on screen`); },
  yes: async (c, o = {}) => { if (pending) { const p = pending; pending = null; if (p.until > Date.now()) return act(p.then, { ...o, sure: true }); } if (showing() && shown.guess) return shown.act(shown.items[0]); const b = await named(['Yes'], { deep: false }); return b && b.length === 1 ? clicker({})(b[0]) : no('Nothing to say yes to'); },
  cancel: async () => { if (pending) { pending = null; return ok('Cancelled. Did nothing'); } if (shown) { await clear(); return ok('Cleared'); } const b = await named(['Cancel'], { deep: false }); return b && b.length === 1 ? clicker({})(b[0]) : ok('Cleared'); }, clear: async () => { await clear(); return ok('Cleared'); },
  numbers: async () => { const v = new View(); const items = R.merge((await v.all()).filter((e) => (CLICKABLE.has(e.type)) && (e.kind === 'front' || e.kind === 'popup'))).slice(0, 150); if (!items.length) return no('Nothing to number here'); await number(items, clicker({})); return ok(`${items.length} numbers: say one`, { asked: true }); },
  grid: async () => { await grid(await area('window'), clicker({})); return ok('Say a number to zoom in, then "click"', { asked: true }); },
  hover: (c, o) => locate(c.target, async (e) => { await clear(); await ask('move', ...at(e)); return ok(`Mouse on "${label(e)}"`); }, o), mousemove: async (c) => { const p = ROW(await ask('cursor'), 'cursor'), d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[c.dir]; await ask('move', +p[1] + d[0] * c.px, +p[2] + d[1] * c.px); return ok(`Mouse ${c.dir}`); },
  drag: (c, o) => locate(c.from, async (a) => { const [x, y] = at(a); if (c.dir) { const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[c.dir]; await clear(); await ask('drag', x, y, x + d[0] * c.px, y + d[1] * c.px); return ok(`Dragged "${label(a)}" ${c.dir}`); } return locate(c.to, async (b) => { await clear(); await ask('drag', x, y, ...at(b)); return ok(`Dragged "${label(a)}" to "${label(b)}"`); }, o); }, o),
  hold: async (c) => { const v = comboToVks(c.combo).join(','); await target().catch(() => {}); await ask('down', v); if (c.secs) { await nap(Math.min(c.secs, 30) * 1000); await ask('up', v); return ok(`Held ${c.combo} for ${c.secs} seconds`); } held.add(v); return ok(`Holding ${c.combo}. Say "release ${c.combo}"`); }, release: async (c) => { for (const v of c.combo ? [comboToVks(c.combo).join(',')] : [...held]) { await ask('up', v); held.delete(v); } return ok(`Released ${c.combo || 'all keys'}`); },
  back: async (c) => { if (c.press && (await focused()).editable) return keys('backspace'); if (c.button) { const b = await named(['Back', 'Go back', 'Navigate up'], { icon: ['arrow_left'] }); if (b) return clicker({})(b[0]); } return keys('alt+left', 1, 'Went back'); }, forward: () => keys('alt+right', 1, 'Went forward'),
  type, search, find: findText, edit: (c) => edit(c.what), scratch, clearfield: clearField, selecttext: async (c) => (await pickText(c.text, c.del)) || no(`Can't find "${c.text}" where you are typing`), choose, play,
  open, goto, switch: switchTo, tab, state, close, closeapp: closeApp, nextwin: () => keys('alt+tab', 1, 'Switched window'), folder: (c) => folder(c.name), url: (c) => visit(c.url, c.fresh), listwin: async () => ok((await windows()).map((w) => `${appOf(w)}: ${w.title}`.slice(0, 100)).join('\n') || 'Nothing is open'),
  downloads: async () => (BROWSERS.has((await target(true).catch(() => ({}))).proc) ? keys('ctrl+j', 1, 'Downloads') : folder('downloads')), newfolder: async () => ((await target()).proc === 'explorer' ? keys('ctrl+shift+n', 1, 'New folder') : no('Open a folder first')),
  send: async () => { const b = await named(['Send', 'Send message', 'Send (Enter)', 'Submit', 'Post', 'Reply', 'Send now'], { icon: ['send'] }); return b && b.length === 1 ? clicker({})(b[0]) : keys('enter', 1, 'Pressed Enter'); }, clickname: async (c) => { const w = await wake(); const b = await named(c.names, { icon: c.icon, partial: true }); if (b) return clicker({})(b[0]); return c.else ? act(c.else) : no(`Can't see "${c.names[0]}" in ${appOf(w)}`); },
  dismiss, cookies: async (c) => { const b = await named(COOKIES[c.yes]); return b ? clicker({})(b[0]) : no("Can't see a cookie button"); }, skipbtn: async (c) => { const { w, e } = await playerButton(SKIPS[c.what], [], (b) => b[0]); if (e) return clicker({})(e); return (await playerKey(w, c.what, `Skipped the ${c.what}`)) || no(`No skip ${c.what} button yet`); },
  media, seek, speed, playeroption: playerOption, playerswitch: playerSwitch, playerinfo: playerInfo, scroll, edge, scrollto: scrollTo, autoscroll: async (c) => { await over({}); stopAuto(); auto = { dir: c.dir, ms: 600 }; const step = () => ask('wheel', auto && auto.dir === 'up' ? 1 : -1).catch(() => stopAuto()); auto.t = setInterval(step, auto.ms); return ok('Scrolling. Say "stop"'); },
  stop: async () => { halt = true; return stopAuto() ? ok('Stopped') : ok('Stopped'); }, toggle, set: setValue, nudge, expand, wait: async (c) => { await nap(c.secs * 1000); return halt ? no('Stopped') : ok(`Waited ${c.secs} seconds`); },
  think, run: (c, o = {}) => (SHORTCUT[c.cmd] ? keys(SHORTCUT[c.cmd], 1, c.cmd.replace(/_/g, ' ')) : run(c.cmd, c.args, o.sure)), seq: async (c, o) => { let r; for (const x of c.of) { r = await act(x, o); if (!r.ok || r.asked) return r; await sleep(120); } return r; }
};
// ---- Your own commands -------------------------------------------------------------------------------------------------------------------------
// Each step runs like you said it yourself, one after another. A step that fails stops the rest. A step that asks for
// "yes" (shut down, empty the Recycle Bin, a risky terminal command) waits, and the "yes" carries on with the rest.
const SLOW = new Set(['open', 'goto', 'switch', 'url', 'click', 'search']);
async function runMine(name, steps, o = {}, depth = 0) {
  const done = [], n = steps.length;
  for (let i = 0; i < n; i++) {
    if (halt) return no('Stopped', { steps: done });
    const step = steps[i], sub = mine.find(step); let r, cmds = null;
    if (sub && depth < 3) r = await runMine(sub.name, sub.steps, o, depth + 1);
    else if (!(cmds = P.parse(step))) r = no('Not a command Ground Control knows');
    else for (let j = 0; j < cmds.length; j++) { if (halt) { r = no('Stopped'); break; } r = await doOne(cmds[j], o); if (!r.ok || r.asked) break; if (j < cmds.length - 1) await nap(SLOW.has(cmds[j].id) ? 500 : 80); }
    done.push({ text: step, ok: !!r.ok && !r.asked, message: String(r.message || '') });
    const where = n > 1 ? `Step ${i + 1} of ${n}${depth ? ` in “${name}”` : ''}, “${step}”: ` : '';
    if (r.asked) {
      if (pending && !pending.mine && i < n - 1) pending = { ...pending, mine: true, then: { id: 'mineRest', first: pending.then, name, steps: steps.slice(i + 1) } }; // "yes" does this one, then the rest
      return ok(`${where}${r.message}`, { asked: true, steps: done, ...(r.suggest ? { suggest: r.suggest } : {}) });
    }
    if (!r.ok) return no(`${where}${r.message}`, { steps: done });
    if (i < n - 1) await nap(cmds && SLOW.has(cmds[cmds.length - 1].id) ? 500 : 150);
  }
  return ok(n === 1 ? done[0].message : `Ran all ${n} steps`, { steps: done });
}
function mineDo(c, o) { const m = c.steps ? c : mine.find(c.name); if (!m) return no(`You have no command called “${c.name}”`); return runMine(m.name, m.steps, o); }
async function mineRest(c, o) { const r = await act(c.first, o); if (!r.ok || r.asked) return r; await nap(300); const rest = await runMine(c.name, c.steps, o); return rest.ok ? ok(`Done, and ran the other ${c.steps.length} step${c.steps.length > 1 ? 's' : ''}`, { steps: rest.steps }) : rest; }
function teachDo(c) { return ok(c.steps.length ? `“${c.name}”: trying its ${c.steps.length} step${c.steps.length > 1 ? 's' : ''}` : `“${c.name}”: say each step, then “done”`, { builder: { name: c.name, steps: c.steps } }); }
function forget(c) { const m = mine.find(c.name); if (!m) return no(`You have no command called “${c.name}”`); return confirmStep(`delete your command “${m.name}”`, { id: 'forgetNow', name: m.name }); }
function forgetNow(c) { const n = mine.remove(c.name); return n ? ok(`Deleted “${n}”`, { builder: 'changed' }) : no(`You have no command called “${c.name}”`); }
Object.assign(DO, { mine: mineDo, mineRest, teach: teachDo, forget, forgetNow: (c, o) => (o.sure ? forgetNow(c) : no('Say “yes” first')), mylist: () => ok('Opened your commands', { builder: 'list' }) });
// The builder's "Run all": the steps as they stand, saved or not.
const runSteps = (name, steps) => submit(null, { text: `${name || 'new command'} (trying ${steps.length} step${steps.length > 1 ? 's' : ''})`, cmds: [{ id: 'mine', name: name || 'new command', steps }] });

const KEEPS = new Set(['pick', 'digit', 'yes', 'cancel', 'clear', 'click', 'run', 'scroll', 'nudge', 'wait']); // everything else puts the numbers away first
function act(c, o = {}) { if (!DO[c.id]) return no('Not in this test'); return DO[c.id](c, o); }
async function doOne(c, o) {
  if (c.id !== 'stop' && c.id !== 'autoscroll') stopAuto(); if (c.id === 'click' && c.target && c.target.here && shown && shown.grid) { const a = shown.act, g = shown.grid; return a({ ...g, cx: g.x + g.w / 2, cy: g.y + g.h / 2, type: 'Spot', name: 'that spot' }); }
  if (!['yes', 'cancel'].includes(c.id)) pending = null; // a confirmation is only for the very next thing said
  if (!KEEPS.has(c.id)) await clear(); return act(c, o);
}

// ---- One phrase ------------------------------------------------------------------------------------------------------------------------------
let last = null, seq = 0, running = null; const queue = []; // { n, text, cmds, rest, finish }
// heard: what speech recognition is most sure of, then its other guesses.
// Your own commands come first: the exact name of one of them, said on its own, runs it.
function own(s) {
  const c = mine.find(s); if (c) return [{ id: 'mine', name: c.name }];
  const t = mine.teach(s); if (t) return [{ id: 'teach', ...t }];
  const m = mine.norm(s).match(/^(?:delete|remove|forget) (?:the |my )?command (.+)$/); if (m) return [{ id: 'forget', name: m[1] }];
  if (/^(?:show|open|list) (?:me )?(?:my|your) (?:own )?commands$/.test(mine.norm(s))) return [{ id: 'mylist' }];
  return null;
}
function understand(heard) { const list = [].concat(heard).map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4); for (let i = 0; i < list.length; i++) { const cmds = own(list[i]); if (cmds) return { text: list[i], cmds, rest: [] }; } for (let i = 0; i < list.length; i++) { const fix = P.correction(list[i]), cmds = fix ? fix.cmds : P.parse(list[i]); if (cmds) return { text: list[i], cmds, rest: list.slice(i + 1), fix: fix && fix.how }; } return { text: list[0] || '', cmds: null, rest: [] }; }
// The window shows what is running and what is waiting. Anyone listening hears about every change.
const watchers = new Set();
const lineUp = () => ({ running: running ? { n: running.n, text: running.text } : null, waiting: queue.map((j) => ({ n: j.n, text: j.text })) });
const changed = () => { const l = lineUp(); for (const f of watchers) { try { f(l); } catch {} } };
const onQueue = (f) => { watchers.add(f); return () => watchers.delete(f); };
// The × beside a waiting command in the window: drops that one only.
function dropOne(n) { const i = queue.findIndex((j) => j.n === n); if (i < 0) return false; const [j] = queue.splice(i, 1); drop(j, 'Cancelled'); changed(); return true; }
// The app the person is talking to, for the "Talking to" line. Looks without bringing anything to the front.
async function front() { const w = await target(true); const p = parts(w), app = appOf(w); return { app, page: p.filter((x) => squash(x) !== squash(app))[0] || '', proc: w.proc }; }
const drop = (job, why) => job.finish({ matched: true, id: job.cmds.map((c) => c.id).join('+'), text: job.text, ok: true, dropped: true, message: why, ms: 0 });
const emptyQueue = (why) => { const n = queue.length; for (const j of queue.splice(0)) drop(j, why); if (n) changed(); return n; };
// Takes a phrase at any time, also while something is running. Returns at once:
// { n, text, waiting } and done, a promise for the result. Commands run one by one in the order they were said.
// pre: { text, cmds } already worked out (the builder's "Run all"), instead of what was heard.
function submit(heard, pre, how = {}) { // how.direct: certainly meant for the computer (typed, the talk key held, or Noodle's name said)
  let { text, cmds, rest, fix } = pre ? { rest: [], ...pre } : understand(heard); if (!cmds && brain.active() && smart.worth(text, how.direct)) cmds = [{ id: 'think', text }];
  const n = ++seq, id = cmds && cmds.map((c) => c.id).join('+'), busy = () => !!running || queue.length > 0;
  const now = (r) => { if (r.message) say(r.message); return { n, text, waiting: 0, done: Promise.resolve({ matched: true, id, text, ok: true, ms: 0, ...r }) }; };
  if (!cmds) { if (!busy()) say(`${text}\x1dNot a command, did nothing\x1d`); return { n, text, waiting: 0, done: Promise.resolve({ matched: false, id, text, ok: false, message: 'No command, did nothing', ms: 0 }) }; }
  // These never wait in line.
  if (id === 'pause') return now({ message: 'Paused. Say "start listening"' }); if (id === 'resume') return now({ message: 'Listening' });
  if (id === 'stop') { halt = true; stopAuto(); const k = emptyQueue('Dropped'); return now({ message: k ? `Stopped. Dropped ${k} waiting` : 'Stopped' }); }
  if (id === 'queue') return now({ message: queue.length ? queue.map((j, i) => `${i + 1}. ${j.text}`).join('\n') : 'Nothing is waiting' });
  if (id === 'unqueue' || (id === 'cancel' && queue.length)) { const j = queue.pop(); if (j) { drop(j, 'Cancelled'); changed(); return now({ message: `Cancelled "${j.text}"` }); } if (running) { halt = true; return now({ message: `Stopped "${running.text}"` }); } return now({ message: 'Nothing is waiting' }); }
  if (fix) { const j = queue.pop(); if (j) drop(j, `Changed to "${text}"`); else if (running) halt = true; } // "no, click Save": replaces the last one
  let finish; const done = new Promise((r) => { finish = r; }), job = { n, text, cmds, rest, finish, how };
  const answer = showing() && ['pick', 'yes', 'digit', 'cancel', 'clear'].includes(id); if (answer || (fix && running)) queue.unshift(job); else queue.push(job); // the answer to "say a number" goes first
  const waiting = running ? queue.indexOf(job) + 1 : queue.indexOf(job); if (waiting > 0 && !answer) say(`Next: ${text}${waiting > 1 ? `  (${waiting} waiting)` : ''}`); if (wakeUp) wakeUp(); work(); changed(); return { n, text, waiting, done };
}
let wakeUp = null, working = false;
async function work() {
  if (working) return; working = true;
  while (queue.length) {
    if (asked && showing() && !['pick', 'yes', 'digit', 'cancel', 'clear'].includes(queue[0].cmds[0].id)) { // said before the numbers came up: give the person time to answer
      const left = asked + 8000 - Date.now(); if (left > 0) { await new Promise((r) => { wakeUp = r; setTimeout(r, left); }); wakeUp = null; continue; } }
    const job = queue.shift(); running = job; halt = false; asked = 0; changed(); let r; try { r = await runJob(job); } catch (e) { r = { matched: true, id: '', text: job.text, ok: false, message: e.message, ms: 0 }; } if (r.asked) asked = Date.now(); running = null; job.finish(r); changed();
  }
  working = false;
}
let asked = 0;
async function runJob({ text, cmds, rest, how = {} }) {
  const id = cmds.map((c) => c.id).join('+'), t = Date.now(); let r;
  if (id === 'repeat') { if (!last) return { matched: true, id, text, ok: false, message: 'Nothing to repeat', ms: 0 }; cmds = last; } else if (!['yes', 'cancel', 'clear', 'pick'].includes(id)) last = cmds;
  const alts = cmds.length === 1 && cmds[0].target ? rest.map((s) => P.parse(s)).filter((c) => c && c.length === 1 && c[0].id === cmds[0].id && c[0].target).map((c) => c[0].target) : [];
  try { for (let i = 0; i < cmds.length; i++) { if (halt) { r = no('Stopped'); break; } r = await doOne(cmds[i], { alts, ...(cmds.length === 1 && id === 'click' ? { said: text } : {}) }); if (!r.ok || r.asked) break; if (!['type', 'scratch', 'run', 'nudge', 'wait'].includes(cmds[i].id)) typed = null; if (i < cmds.length - 1) await nap(['open', 'goto', 'switch', 'url', 'click', 'search'].includes(cmds[i].id) ? 500 : 80); } } catch (e) { r = no(e.message); }
  if (!r.ok && !halt && ['open', 'switch'].includes(id) && brain.active() && smart.worth(text, how.direct)) { const a = await think({ text }); if (a.matched !== false) r = a; } // no app or window is called that: maybe it's something on screen
  say(String(r.message).includes('\n') ? r.message : `${text}\x1d${r.message}${queue.length ? `   (${queue.length} waiting)` : ''}\x1d${r.ok ? 'ok' : 'bad'}`); return { matched: true, id, text, ...r, ms: Date.now() - t };
}
const handle = (heard, how) => submit(heard, null, how).done;
// ---- Push-to-talk ------------------------------------------------------------------------------------------------------------------------------
// The keys you can hold to talk. Right Ctrl and Right Shift still reach apps (they do nothing alone); the others are kept
// from apps while push-to-talk is on, so Caps Lock doesn't switch capitals and F8 doesn't do what the app has it for.
const TALK_KEYS = { rctrl: { vk: 0xa3, name: 'Right Ctrl' }, rshift: { vk: 0xa1, name: 'Right Shift' }, capslock: { vk: 0x14, name: 'Caps Lock', swallow: true },
  f8: { vk: 0x77, name: 'F8', swallow: true }, f9: { vk: 0x78, name: 'F9', swallow: true }, scroll: { vk: 0x91, name: 'Scroll Lock', swallow: true }, pause: { vk: 0x13, name: 'Pause', swallow: true } };
async function pushToTalk(key) { // key: one of TALK_KEYS, or 'off'
  const k = TALK_KEYS[key]; if (!k && key !== 'off') return no('Not a push-to-talk key');
  try { await helper.watchKey(k ? { vk: k.vk, swallow: !!k.swallow } : null); } catch (e) { return no(e.message); }
  return ok(k ? `Hold ${k.name} to talk` : 'Push-to-talk is off');
}
const onKey = (f) => helper.onKey(f);
async function init() { await helper.start(); detect.load(); apps = (await run('list_installed_apps')).apps || []; return { apps: apps.length }; }
function stop() { stopAuto(); for (const t of timers.splice(0)) clearTimeout(t.h); for (const v of held) ask('up', v).catch(() => {}); brain.stop(); helper.stop(); }
module.exports = { brain, init, stop, handle, submit, runSteps, mine, pushToTalk, onKey, TALK_KEYS, understand, spoken, windows, appOf, View, ALLOWED, DO, ask, onQueue, lineUp, dropOne, front, closest, installed: () => apps.slice(), setActivity };
