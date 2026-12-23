const $ = (id) => document.getElementById(id), token = document.querySelector('meta[name=token]').content;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const H = { 'x-voice-token': token };
let on = false, paused = false, activeEngine = 'browser';
const engine = () => $('engine').value;
const LOCAL = { whisper: 'Local Whisper', cpp: 'whisper.cpp', parakeet: 'Parakeet' }, localEngine = (v) => Object.hasOwn(LOCAL, v), localName = () => LOCAL[activeEngine] || 'Local speech';
let localCalls = Promise.resolve();
async function whisperCall(enabled) {
  const body = JSON.stringify({ enabled, device: Number($('whisperMic').value), engine: activeEngine });
  const call = localCalls.then(async () => {
    const r = await fetch('/whisper', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body });
    if (!r.ok) throw new Error(`${localName()} is unavailable. Check that it is installed.`);
  });
  localCalls = call.catch(() => {}); return call;
}
async function whisperDevices() {
  try {
    const r = await fetch('/whisper', { headers: H }), data = await r.json();
    if (!r.ok) throw new Error();
    $('engine').querySelector('[value="whisper"]').disabled = !data.available;
    $('engine').querySelector('[value="cpp"]').disabled = !data.cppAvailable;
    $('engine').querySelector('[value="parakeet"]').disabled = !data.parakeetAvailable;
    const selected = $('whisperMic').value;
    $('whisperMic').replaceChildren(...data.devices.map((d) => { const o = el('option', '', d.name); o.value = d.id; return o; }));
    if ([...$('whisperMic').options].some((o) => o.value === selected)) $('whisperMic').value = selected;
  } catch { $('engine').querySelector('[value="whisper"]').disabled = true; $('engine').querySelector('[value="cpp"]').disabled = true; }
}
// Push-to-talk, on top of Start listening: hold a key at any time, say one thing, and let go. 'off' turns it off.
const KEYS = { rctrl: 'Right Ctrl', rshift: 'Right Shift', capslock: 'Caps Lock', f8: 'F8', f9: 'F9', scroll: 'Scroll Lock', pause: 'Pause' };
const pttKey = () => (localStorage.pttKey === 'off' || KEYS[localStorage.pttKey] ? localStorage.pttKey : 'rctrl'), keyName = () => KEYS[pttKey()] || '';
let held = false, kept = [], holdT = 0, cool = 0;
// The line under the words: what to do next.
const hint = () => (held ? `Let go of ${keyName()} to run it` : 'Say “stop listening” to pause');
const idleHint = () => (keyName() ? `Then click the window you want to control, or hold ${keyName()} anytime` : 'Then click the window you want to control');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const svg = (d, w = 2.2) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`; return s; };
const ICON = { ok: 'M5 12.5l4.5 4.5L19 7.5', bad: 'M12 6v7.5M12 18h.01', ask: 'M9.2 9.2a2.8 2.8 0 1 1 3.9 2.6c-.7.3-1.1.9-1.1 1.6v.4M12 18h.01', no: 'M7 12h10', x: 'M6 6l12 12M18 6L6 18' };

// ---- Words: which ones are the action ---------------------------------------------------------------
// The same phrase rules the laptop uses work out which word is the action ("click"), so the window can mark it.
const ORDW = { 1: ['first', '1st'], 2: ['second', '2nd'], 3: ['third', '3rd'], 4: ['fourth', '4th'], 5: ['fifth', '5th'], 6: ['sixth', '6th'], '-1': ['last'], '-2': ['second last', 'second to last'] };
const RELW = ['on the row with', 'to the left of', 'to the right of', 'left of', 'right of', 'next to', 'beside', 'below', 'under', 'underneath', 'above', 'near', 'inside', 'in', 'on', 'of'];
const FILL = /^(the|a|an|to|for|and|then|it|my|me|please|at|of|in|on|with)$/i;
function parts(phrase) {
  const s = String(phrase).trim(), low = s.toLowerCase(), marks = [];
  let acts = null; try { acts = window.GroundControl && window.GroundControl.parse(s); } catch {}
  if (!acts) return [{ t: s }];
  const free = (a, b) => marks.every((m) => b <= m.a || a >= m.b), word = (i) => /[a-z0-9]/i.test(low.charAt(i));
  const mark = (str, role) => {
    str = String(str ?? '').toLowerCase().trim(); if (!str) return false;
    for (let i = low.indexOf(str); i >= 0; i = low.indexOf(str, i + 1)) { const j = i + str.length; if (!word(i - 1) && !word(j) && free(i, j)) { marks.push({ a: i, b: j, role }); return true; } }
    return false;
  };
  const target = (t) => {
    if (!t) return;
    if (t.text && !t.kindOnly) mark(t.text, 'name');
    if (t.kindWord) mark(t.kindWord, 'kind');
    if (t.color) mark(t.color, 'which');
    if (t.nth !== undefined) (ORDW[t.nth] || [String(t.nth)]).some((w) => mark(w, 'which'));
    if (t.rel) RELW.some((w) => mark(w, 'where'));
    target(t.to);
  };
  for (const a of acts) {
    if (['type', 'search', 'find', 'keytype'].includes(a.id) && a.text) mark(a.text, 'text');
    if (a.field) mark(a.field, 'where');
    if (a.site) mark(a.site, 'where');
    if (a.dir) mark(a.dir, 'way');
    if (a.id === 'pick' || a.id === 'digit') mark(a.said || String(a.n), 'number');
    if (a.args && a.args.percent !== undefined) mark(String(a.args.percent), 'amount');
    if (a.id === 'seek' || a.id === 'wait' || (a.id === 'scroll' && /\d|bit|lot|page/.test(low))) { const m = low.match(/\b(\d+(\.\d+)?|a bit|a lot|a little)( (seconds?|minutes?|hours?|pages?|times))?\b/); if (m) mark(m[0], 'amount'); }
    if (['open', 'close', 'switch'].includes(a.id) && a.name && !a.target) mark(a.name, 'name');
    if (a.id === 'choose') { mark(a.option || a.text, 'name'); if (a.from) { RELW.concat(['from']).some((w) => mark(w, 'where')); target(a.from); } }
    if (a.id === 'key') { const k = low.match(/\b(?:press|hit|hold|tap)\s+(.+?)(?=\s+(?:and|then)\b|$)/); if (k) mark(k[1], 'key'); }
    target(a.target);
  }
  marks.sort((x, y) => x.a - y.a);
  const out = []; let at = 0;
  const gap = (text) => {
    const w = text.trim().split(/\s+/).filter(Boolean); if (!w.length) return;
    let i = 0, j = w.length; const tail = [];
    while (i < j && FILL.test(w[i].replace(/[,.]/g, ''))) out.push({ t: w[i++] });
    while (j > i && FILL.test(w[j - 1].replace(/[,.]/g, ''))) tail.unshift({ t: w[--j] });
    if (j > i) out.push({ t: w.slice(i, j).join(' '), role: 'action' });
    out.push(...tail);
  };
  for (const m of marks) { gap(s.slice(at, m.a)); out.push({ t: s.slice(m.a, m.b), role: m.role }); at = m.b; }
  gap(s.slice(at));
  return out;
}
// A phrase with its action words wrapped in tag (u in the list, b on the chips).
function marked(node, text, tag) {
  const bits = parts(text); node.replaceChildren(); let seen = false;
  bits.forEach(({ t, role }, i) => { // the first action, and any after "and" or "then" ("open Notepad and type hello")
    const lead = role === 'action' && (!seen || /^(and|then)$/i.test((bits[i - 1] || {}).t || '')); if (role === 'action') seen = true;
    if (i) node.append(' '); node.append(lead ? el(tag, '', t) : t);
  });
}

// ---- Settings: language and light or dark ------------------------------------------------------------
const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)');
$('theme').value = localStorage.theme || '';
$('theme').onchange = () => { const v = $('theme').value; if (v) localStorage.theme = v; else localStorage.removeItem('theme'); root.dataset.theme = v || (dark.matches ? 'dark' : 'light'); };
dark.addEventListener('change', (e) => { if (!localStorage.theme) root.dataset.theme = e.matches ? 'dark' : 'light'; });
$('lang').value = localStorage.lang || 'en-IN';
const langName = () => {};
$('pttKey').value = pttKey();
function talkLabels() {
  $('alt').hidden = !keyName(); $('altKey').textContent = keyName();
  if (!on) state(idleHint(), keyName() ? 'ready' : 'off');
}
$('pttKey').onchange = () => { localStorage.pttKey = $('pttKey').value; if (held) key('cancel'); arm(localEngine(engine()) ? 'off' : pttKey()); talkLabels(); };
const menu = (open) => { $('settings').hidden = !open; $('gear').setAttribute('aria-expanded', String(open)); };
$('gear').onclick = (e) => { e.stopPropagation(); menu($('settings').hidden); };
$('settings').onclick = (e) => e.stopPropagation();
document.addEventListener('click', () => menu(false));

// ---- The optional downloads: the AI helper and Parakeet -----------------------------------------------
// Neither is there until you press the button, and everything else works the same without them.
const askAi = (q) => fetch('/ai', { method: q ? 'POST' : 'GET', headers: { ...H, 'content-type': 'application/json' }, ...(q ? { body: JSON.stringify(q) } : {}) }).then((r) => r.json()).then(extrasNow).catch(() => {});
let had = {};
function extrasNow({ ai, extras, error }) {
  const row = (id, kind, x, words) => {
    const p = $(id).querySelector('p'), b = $(id).querySelector('button');
    p.textContent = error && x.state === 'ready' ? error : words; b.textContent = { none: `Download (${x.size})`, failed: 'Try again', getting: 'Stop', ready: 'Remove' }[x.state];
    b.onclick = () => { if (x.state !== 'ready') return askAi({ op: x.state === 'getting' ? 'stop' : 'get', kind }); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Remove it? Press again'; return; } delete b.dataset.sure; if (kind === 'ai') localStorage.removeItem('ai'); else if (engine() === 'parakeet') { $('engine').value = 'browser'; $('engine').onchange(); } askAi({ op: 'remove', kind }); };
    if (had[kind] !== x.state) delete b.dataset.sure; else if (b.dataset.sure) b.textContent = 'Remove it? Press again';
  };
  const part = (x, none, ready) => ({ none, ready, failed: x.error, getting: `Downloading: ${x.percent}% of ${x.size}` })[x.state], A = extras.ai, S = extras.speech;
  const now = { off: 'Ready. Turn it on to use it.', starting: 'Starting. The first time takes a few minutes.', ready: `On, using the ${ai.using === 'gpu' ? 'graphics card' : 'processor'}.`, asleep: 'On. It starts when it is needed.', failed: `It could not start on this laptop. ${ai.problem}` }[ai.state] || '';
  row('aiExtra', 'ai', A, part(A, 'Finds what you mean when no rule fits. Runs on this laptop. Best with 16 GB of memory.', now)); row('speechExtra', 'speech', S, part(S, 'Parakeet turns speech into words on this laptop. English only.', 'Parakeet is downloaded.'));
  $('ai').disabled = A.state !== 'ready'; $('ai').value = ai.on ? 'on' : 'off'; $('engine').querySelector('[value="parakeet"]').disabled = S.state !== 'ready';
  if (had.ai && had.ai !== 'ready' && A.state === 'ready') { localStorage.ai = 'on'; askAi({ op: 'on' }); } // you just asked for it, so it starts
  had = { ai: A.state, speech: S.state };
}
$('ai').onchange = () => { localStorage.ai = $('ai').value; askAi({ op: $('ai').value }); };
askAi(localStorage.ai === 'on' ? { op: 'on' } : null);

// ---- All you can say -----------------------------------------------------------------------------
// Each example fills the box, so nothing runs until you press Enter.
const fill = (s) => { $('t').value = s; $('t').focus(); };
$('say').append(...VoicePhrases.flatMap(([head, list]) => {
  const ul = el('ul', 'phrases');
  ul.append(...list.map((s) => { const li = el('li'), b = el('button', '', s); b.type = 'button'; b.onclick = () => { sheet(false); fill(s.replace(/\s*\(.*\)$/, '').split(' / ')[0]); }; li.append(b); return li; }));
  return [el('h3', '', head), ul];
}));
const sheet = (open) => { $('sheet').hidden = !open; if (open) $('sheetClose').focus(); };
$('all').onclick = () => sheet(true);
$('sheetClose').onclick = () => sheet(false);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('sheet').hidden) sheet(false); menu(false); } });

// ---- First run -----------------------------------------------------------------------------------------
const TRY = ['click Subscribe', 'scroll down a bit', 'open Notepad and type hello', 'search for lofi on YouTube', 'volume 30', 'show numbers'];
$('chips').append(...TRY.map((s) => { const b = el('button'); b.type = 'button'; b.append('“'); const m = el('span'); marked(m, s, 'b'); b.append(...m.childNodes, '”'); b.onclick = () => fill(s); return b; }));
let steps = {}; try { steps = JSON.parse(localStorage.steps || '{}'); } catch {}
function step(name) {
  if (name) { if (steps[name]) return; steps[name] = true; localStorage.steps = JSON.stringify(steps); }
  const li = [...document.querySelectorAll('.first li')]; let n = 0;
  for (const l of li) { const d = !!steps[l.dataset.step]; l.classList.toggle('done', d); n += d; }
  $('firstCount').textContent = `${n} of ${li.length} done`; $('first').hidden = n === li.length;
}
step();
navigator.permissions?.query({ name: 'microphone' }).then((p) => { const c = () => p.state === 'granted' && step('mic'); c(); p.onchange = c; }).catch(() => {});

// ---- Status: the pill, the card and the line under it ---------------------------------------------
// mic: off | listening | hearing | paused | error. The page's look follows it.
const PILL = { off: 'Off', listening: 'Listening', hearing: 'Listening', paused: 'Paused', error: 'Not listening' };
const pill = (mic) => (mic === 'ready' ? `Off · hold ${keyName()}` : PILL[mic] || mic);
function state(t, mic) {
  $('state').textContent = t;
  if (mic) { document.body.dataset.mic = mic; $('pillText').textContent = pill(mic); }
  $('kicker').textContent = !on ? '' : document.body.dataset.mic === 'hearing' ? 'Hearing you' : document.body.dataset.mic === 'paused' ? 'Paused' : held && !on ? `Holding ${keyName()}` : 'Listening';
}
// What it is hearing right now. Words that have settled are dark; the ones speech recognition may still change are grey.
let lastHeard = [], idleT = 0;
function live(text, final) {
  clearTimeout(idleT); const h = $('heard');
  if (!text) { if (on && document.body.dataset.mic === 'hearing') state(hint(), 'listening'); h.classList.add('idle'); $('said').textContent = paused ? 'Say “start listening” to carry on' : 'Speak to the window in front'; $('tail').textContent = ''; lastHeard = []; return; }
  h.classList.remove('idle');
  const w = text.trim().split(/\s+/); let k = 0; while (k < w.length && k < lastHeard.length && w[k].toLowerCase() === lastHeard[k].toLowerCase()) k++;
  if (final) k = w.length; lastHeard = w;
  $('said').textContent = w.slice(0, k).join(' '); $('tail').textContent = (k && k < w.length ? ' ' : '') + w.slice(k).join(' ');
  if (final) idleT = setTimeout(() => live(''), 2600);
}

// ---- The microphone's level, drawn as little bars --------------------------------------------------
const BARS = 22; $('meter').append(...Array.from({ length: BARS }, (_, i) => { const b = el('i'); b.style.animationDelay = `${(i * 137) % 900}ms`; return b; }));
let meter = null;
async function levels() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, ...(localStorage.mic ? { deviceId: { exact: localStorage.mic } } : {}) } });
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
    const data = new Uint8Array(an.fftSize), hist = new Array(BARS).fill(0), bars = [...$('meter').children]; let t = 0;
    const tick = (now) => {
      if (!meter) return; meter.raf = requestAnimationFrame(tick); if (now - t < 60) return; t = now;
      an.getByteTimeDomainData(data); let sum = 0; for (const v of data) sum += ((v - 128) / 128) ** 2;
      const level = Math.min(1, Math.sqrt(sum / data.length) * 6); hist.shift(); hist.push(level);
      bars.forEach((b, i) => { b.style.height = `${4 + Math.round(hist[i] * 18)}px`; });
    };
    meter = { stream, ctx }; $('meter').classList.remove('guess'); meter.raf = requestAnimationFrame(tick);
  } catch { $('meter').classList.add('guess'); } // no level to read: the bars just move while it hears you
}
function quiet() { if (!meter) return; cancelAnimationFrame(meter.raf); meter.stream.getTracks().forEach((t) => t.stop()); meter.ctx.close(); meter = null; for (const b of $('meter').children) b.style.height = ''; }

// ---- Which window it is talking to ----------------------------------------------------------------------
const TINT = ['#2f6fde', '#1e9e5a', '#7a4fd6', '#d9480f', '#0f8b8d', '#c2255c', '#3b5bdb', '#5c940d'];
const tint = (s) => TINT[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINT.length];
let frontT = 0, known = null;
function talkingTo(w) {
  const t = $('tgt'), icon = $('tgtIcon'), text = $('tgtText'), hint = $('tgtHint');
  if (w && w.app) { known = w; step(on ? 'window' : ''); }
  const k = known;
  t.classList.toggle('has', !!k);
  icon.textContent = k ? k.app.trim().charAt(0).toUpperCase() : '?'; icon.style.background = k ? tint(k.app) : '';
  text.replaceChildren(); hint.textContent = '';
  if (!k) { text.textContent = 'No window picked yet'; hint.textContent = on ? 'Click any app to pick it' : 'Click any app after you start'; return; }
  text.append(on ? 'Talking to ' : 'Last window ', el('b', '', k.page ? `${k.app} · ${k.page}` : k.app)); hint.textContent = on ? 'Click another window to switch' : '';
}
async function watchFront() {
  clearTimeout(frontT); if (!on) return;
  if (!document.hidden) { try { const w = await (await fetch('/front', { headers: H })).json(); if (w) talkingTo(w); } catch {} }
  frontT = setTimeout(watchFront, 1500);
}
talkingTo(null);

// ---- Now: running and waiting. Done: newest first ---------------------------------------------------
function lists() {
  const hasNow = $('now').children.length > 0, hasDone = $('log').children.length > 0;
  $('nowSec').hidden = !hasNow; $('doneSec').hidden = !hasDone; $('welcome').hidden = hasNow || hasDone;
}
function lineUp({ running, waiting }) {
  const items = [];
  if (running) { const li = el('li'); li.append(el('span', 'sp'), el('span', '', `${running.text[0].toUpperCase()}${running.text.slice(1)}…`)); items.push(li); }
  waiting.forEach((j, i) => {
    const li = el('li'), x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', `Drop “${j.text}”`); x.append(svg(ICON.x, 2));
    x.onclick = () => fetch('/drop', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ n: j.n }) }).catch(() => {});
    li.append(el('span', 'n', String(i + 1)), el('span', '', j.text), x); items.push(li);
  });
  $('now').replaceChildren(...items); lists();
}
let lastAsk = 0;
const secs = (ms) => (ms >= 50 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : 'now');
function done(r) {
  const kind = r.dropped || !r.matched ? 'no' : r.asked && r.suggest ? 'ask' : r.ok ? 'ok' : 'bad';
  const li = el('li', kind), mk = el('span', 'mk'), tx = el('div', 'tx'), cmd = el('p', 'cmd'), rs = el('p', 'rs');
  mk.append(svg(ICON[kind], kind === 'bad' ? 2.6 : 2.4));
  if (r.matched) marked(cmd, r.text, 'u'); else cmd.textContent = r.text;
  rs.textContent = r.matched ? r.message : 'Not a command, so nothing happened';
  tx.append(cmd, rs);
  // A miss gets one-tap fixes: the name it most likely meant, said again in full, and numbers on everything.
  const fixes = [], s = r.suggest;
  if (s && s.from && s.to && (kind === 'bad' || kind === 'ask')) {
    const fixed = r.text.replace(new RegExp(s.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), s.to), verb = parts(fixed).find((p) => p.role === 'action');
    if (fixed !== r.text) fixes.push([`${verb ? verb.t.replace(/^./, (c) => c.toUpperCase()) : 'Use'} “${s.to}”`, fixed, true]);
  }
  if (kind === 'bad' && /^Can't see /.test(r.message)) fixes.push(['Show numbers', 'show numbers']);
  if (kind === 'no' && !r.matched) fixes.push(['See all you can say', null]);
  // While its number is still on screen, the laptop is waiting for a "yes", so the fix answers that; later it says the command again.
  const at = Date.now(); if (kind === 'ask') lastAsk = at;
  const tap = (say, main) => (!say ? sheet(true) : send(main && kind === 'ask' && lastAsk === at && Date.now() - at < 45000 ? 'yes' : say));
  if (fixes.length) { const f = el('div', 'fixes'); f.append(...fixes.map(([label, say, main]) => { const b = el('button', main ? 'p' : '', label); b.type = 'button'; b.onclick = () => tap(say, main); return b; })); tx.append(f); }
  if (kind !== 'ask' && r.matched && !r.dropped) lastAsk = 0;
  li.append(mk, tx, el('span', 'tm', kind === 'no' ? '' : secs(r.ms || 0)));
  $('log').prepend(li); while ($('log').children.length > 80) $('log').lastChild.remove(); lists();
  if (r.ok && /(^|\+)pick$/.test(r.id || '')) step('numbers');
}
function finished(r) {
  if (r.type === 'queue') return lineUp(r);
  if (r.type === 'ptt') return key(r.state);
  if (r.type === 'whisper-text') { if (on && localEngine(activeEngine)) { live(r.text, true); heard([r.text]); } return; }
  if (r.type === 'whisper-status') { if (on && localEngine(activeEngine)) {
    if (r.status === 'unavailable') stop(`${localName()} could not start. Check the selected microphone and installation.`, 'error');
    else state(r.status === 'ready' ? `${localName()} is listening` : `Starting ${localName()}…`, 'listening');
  } return; }
  if (r.type === 'ai') return extrasNow(r);
  if (r.type === 'whisper-level') { if (on && localEngine(activeEngine)) [...$('meter').children].forEach((b, i) => { b.style.height = `${4 + Math.round(r.level * 18 * ((i * 7 % 11) / 10) / 100)}px`; }); return; }
  done(r); if (window.GroundMine) GroundMine.result(r); // the command builder hears every result too
  if (r.id === 'pause') { paused = true; state('Say “start listening” to carry on', 'paused'); live(''); } else if (r.id === 'resume') { paused = false; state(hint(), 'listening'); }
}
(async function results() { // results and the line-up arrive here whenever they change
  for (;;) { try { const rd = (await fetch('/results', { headers: H })).body.pipeThrough(new TextDecoderStream()).getReader(); let buf = ''; for (;;) { const { value, done: end } = await rd.read(); if (end) break; buf += value; const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) if (l.trim()) finished(JSON.parse(l)); } } catch {} await new Promise((r) => setTimeout(r, 1000)); }
})();
// said: what it heard, best guess first. Sent in order; the laptop lines them up, so you can keep talking.
let line = Promise.resolve();
// direct: typed, or said while the talk key was held, so it was certainly meant for the computer.
function send(said, direct = false) {
  const list = [].concat(said);
  line = line.then(async () => {
    try { await (await fetch('/say', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ text: list, source: activeEngine, direct }) })).json(); }
    catch { done({ matched: true, ok: false, text: list[0], message: 'Ground Control is not running. Start it again, then try once more.', ms: 0 }); }
  });
}
function heard(all, direct) {
  const list = all.map((s) => s.trim()).filter(Boolean); if (!list.length) return;
  if (window.GroundMine && GroundMine.heard(list)) return; // "add that", "run all", "save command" while building one
  if (paused && !list.some((s) => /^(?:please )?(?:(?:start|resume|continue) listening|wake up|listen again)$/i.test(s))) return;
  send(list, direct);
}

// ---- Listening ------------------------------------------------------------------------------------------
const label = (main) => { $('goLabel').textContent = main; $('title').textContent = 'Start listening'; };
const blocked = () => stop('The microphone is blocked. Allow it from the icon in the address bar, or in Windows Settings > Privacy > Microphone.', 'error');
// listen.js keeps recognition running and restarts it when it gets stuck on a word, so new words always come through.
const ear = SR && GroundListen.create({
  Recognition: SR, track: () => (mic.stream && mic.stream.getAudioTracks()[0]) || null, // the microphone picked in the window, if any
  onStart: () => { step('mic'); if (!paused) state(hint(), held ? 'hearing' : 'listening'); },
  onSound: () => { if (!paused) state(hint(), 'hearing'); },
  onInterim: (text) => { if (paused) return; live(text); if (document.body.dataset.mic !== 'hearing') state(hint(), 'hearing'); }, // words show while you are still saying them
  onFinal: (all) => { live(all[0], true); if (held) kept.push(all); else heard(all); }, // while the key is held, commands wait for it to be let go
  onReset: () => live(''), // the half-heard words were dropped, so they don't stay on screen
  onError: (kind) => {
    if (kind === 'blocked') blocked();
    else if (kind === 'network') state('Speech recognition needs the internet. Trying again…', 'error');
    else if (kind === 'mic') state('No microphone found. Plug one in or pick it in Windows sound settings. Trying again…', 'error');
  },
});
if (!ear) state('Browser speech is unavailable. Pick another speech engine in Settings.', 'error');
// ---- The microphone: Windows' default, or one picked in the window ----------------------------------------------------
// Speech recognition hears the picked microphone through its own audio track (Chrome and Edge 135 and newer). Kept open
// only while it listens. If the picked one is unplugged, it uses the Windows default and says so.
const mic = { stream: null };
async function openMic() {
  const id = localStorage.mic; if (!id) return; if (mic.stream && mic.stream.active) return;
  try { mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id }, echoCancellation: true, noiseSuppression: true } }); }
  catch { mic.stream = null; state('The microphone you picked isn’t there, so it’s using the Windows default', on ? 'listening' : 'hearing'); }
}
function closeMic() { if (mic.stream) mic.stream.getTracks().forEach((t) => t.stop()); mic.stream = null; }
async function mics() { // fills both microphone lists (in the window and in the gear)
  let list = []; try { list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch {}
  const def = list.find((d) => d.deviceId === 'default'), name = (d) => (d.label || 'Microphone').replace(/^(Default|Communications) - /, '');
  const opts = [['', def && def.label ? `Windows default (${name(def)})` : 'Windows default'], ...list.filter((d) => d.deviceId && !['default', 'communications'].includes(d.deviceId)).map((d) => [d.deviceId, name(d)])];
  const pick = localStorage.mic || '';
  if (pick && !opts.some((o) => o[0] === pick)) opts.push([pick, 'Picked microphone (not plugged in)']);
  for (const sel of [$('mic'), $('micGear')]) { sel.replaceChildren(...opts.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; })); sel.value = pick; }
}
for (const sel of ['mic', 'micGear']) $(sel).onchange = (e) => { const v = e.target.value; if (v) localStorage.mic = v; else localStorage.removeItem('mic'); mics(); closeMic(); if (on) go(); };
navigator.mediaDevices?.addEventListener?.('devicechange', () => mics());

// ---- Push-to-talk ---------------------------------------------------------------------------------------------------
// The key went down (listen), up (stop, and run what was said) or was part of a shortcut like Right Ctrl+C (drop what
// was heard). Commands said while it is held wait until it is let go, so the key never mixes with the keys Ground
// Control presses. While Start listening is on, it is already listening, so the key does nothing.
const arm = (k) => fetch('/ptt', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ key: k }) }).then((r) => r.json()).then((r) => { if (!r.ok) state(r.message, 'error'); }).catch(() => {});
async function key(s) {
  if (on || localEngine(engine()) || !ear || !keyName()) return;
  if (s === 'down') {
    if (held) return; held = true; kept = []; paused = false; clearTimeout(cool);
    document.body.classList.add('on'); live(''); state(hint(), 'hearing');
    clearTimeout(holdT); holdT = setTimeout(() => key('up'), 60000); // a let-go that never came
    await openMic(); if (held && !on) ear.start($('lang').value);
  } else if (s === 'up' || s === 'cancel') {
    if (!held) return; held = false; clearTimeout(holdT);
    if (s === 'up') { ear.finish(); const k = kept; kept = []; for (const all of k) heard(all, true); } else { ear.stop(); kept = []; live(''); }
    cool = setTimeout(() => { if (held || on) return; closeMic(); document.body.classList.remove('on'); state(idleHint(), 'ready'); live(''); }, s === 'up' ? 2500 : 0); // the words stay up a moment
  }
}
function stop(msg, mic_) {
  on = false; held = false; kept = []; clearTimeout(holdT); ear?.stop(); if (localEngine(activeEngine)) whisperCall(false).catch(() => {}); closeMic(); quiet(); clearTimeout(frontT); document.body.classList.remove('on');
  label('Start listening'); $('go').setAttribute('aria-pressed', 'false');
  state(msg || idleHint(), mic_ || (keyName() ? 'ready' : 'off')); talkingTo(null);
}
async function go() {
  activeEngine = engine();
  quiet(); on = true; paused = false; held = false; kept = []; clearTimeout(cool); document.body.classList.add('on');
  label('Stop listening'); $('go').setAttribute('aria-pressed', 'true'); state(hint(), 'listening'); live('');
  watchFront(); talkingTo(null);
  if (localEngine(activeEngine)) {
    try { state(`Starting ${localName()}…`, 'listening'); await whisperCall(true); }
    catch (e) { stop(e.message, 'error'); } return;
  }
  if (!ear) return stop('Browser speech is unavailable.', 'error');
  await openMic(); if (on) { ear.start($('lang').value); levels(); } // the microphone stays open between phrases
}
// The key works without pressing Start, so the microphone is asked for when the window opens, while it is in front,
// not on the first hold behind another app. Then the microphone names can be shown.
(async function ready() {
  try { const p = await navigator.permissions.query({ name: 'microphone' }); if (p.state === 'prompt' && keyName()) { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); } } catch {}
  mics();
})();
$('go').onclick = () => (on ? stop() : go());
$('engine').value = localStorage.engine || 'browser';
function engineLabels() { $('whisperMicRow').hidden = !localEngine(engine()); $('mic').parentElement.hidden = localEngine(engine()); $('micGear').disabled = localEngine(engine()); }
$('engine').onchange = () => { const was = on; if (was) stop(); localStorage.engine = engine(); engineLabels(); arm(localEngine(engine()) ? 'off' : pttKey()); if (was) go(); };
$('whisperMic').onchange = () => { if (on && localEngine(activeEngine)) { stop(); setTimeout(go, 800); } };
engineLabels(); whisperDevices();
$('lang').onchange = () => { localStorage.lang = $('lang').value; langName(); if (on) { stop(); setTimeout(go, 800); } };
arm(localEngine(engine()) ? 'off' : pttKey()); talkLabels(); // watches the key from the moment the window opens
$('f').onsubmit = (e) => { e.preventDefault(); const t = $('t').value.trim(); if (t) { $('t').value = ''; send(t, true); } };
