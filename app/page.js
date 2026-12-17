const $ = (id) => document.getElementById(id), token = document.querySelector('meta[name=token]').content;
const A = window.annyang && (window.annyang.default || window.annyang);
let on = false, paused = false;
// mic: off | listening | hearing | paused | error. The page's look follows it.
const state = (t, mic) => { $('state').textContent = t; if (mic) document.body.dataset.mic = mic; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// "What you can say": each example fills the box, so nothing runs until you press Try.
$('say').append(...VoicePhrases.flatMap(([head, list]) => {
  const ul = el('ul', 'phrases');
  ul.append(...list.map((s) => { const li = el('li'), b = el('button', '', s); b.type = 'button'; b.onclick = () => { $('t').value = s.replace(/\s*\(.*\)$/, '').split(' / ')[0]; $('t').focus(); }; li.append(b); return li; }));
  return [el('h3', '', head), ul];
}));
$('lang').value = localStorage.lang || 'en-IN';
// Light or dark: follows Windows until you press the button, then remembers your pick.
const theme = () => { const dark = document.documentElement.dataset.theme === 'dark'; $('theme').setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme'); };
$('theme').onclick = () => { localStorage.theme = document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; theme(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (!localStorage.theme) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; theme(); } });
theme();

// A phrase drawn as a flight strip: each word in a box that names its job ("click" action, "Send" name),
// worked out with the same phrase rules the laptop uses. Words that do no job stay plain.
const LABEL = { action: 'action', name: 'name', kind: 'kind', which: 'which one', where: 'where', text: 'text', way: 'direction', amount: 'amount', number: 'number', key: 'key' };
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
function words(p, text) {
  p.replaceChildren(...parts(text).map(({ t, role }) => {
    if (!role) return el('span', 'q', t);
    const f = el('span', 'f'); f.dataset.role = role; f.append(el('b', '', t), el('i', '', LABEL[role])); return f;
  }));
  p.setAttribute('aria-label', text);
}

const rows = new Map(), early = new Map(); // command number -> its line on the page
function row(text) {
  $('empty')?.remove();
  const d = el('article', 'item wait'), b = el('p', 'said'), s = el('p', 'result'), msg = el('span'), ms = el('span', 'ms');
  words(b, text); s.append(msg, ms); d.append(b, s); $('log').prepend(d);
  return (r) => {
    if (r.text && r.text !== b.getAttribute('aria-label')) words(b, r.text);
    d.className = 'item ' + (r.wait ? 'wait' : r.dropped ? 'no' : r.ok ? 'ok' : r.matched ? 'bad' : 'no');
    msg.textContent = r.message; ms.textContent = r.ms ? `${r.ms} ms` : '';
  };
}
function finished(r) {
  const fill = rows.get(r.n); if (!fill) { early.set(r.n, r); return; } rows.delete(r.n); fill(r);
  if (r.id === 'pause') { paused = true; state('Paused. Say “start listening” to carry on.', 'paused'); } else if (r.id === 'resume') { paused = false; state('Listening. Speak to the window in front.', 'listening'); }
}
(async function results() { // results arrive here whenever a command finishes
  for (;;) { try { const rd = (await fetch('/results', { headers: { 'x-voice-token': token } })).body.pipeThrough(new TextDecoderStream()).getReader(); let buf = ''; for (;;) { const { value, done } = await rd.read(); if (done) break; buf += value; const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) if (l.trim()) finished(JSON.parse(l)); } } catch {} await new Promise((r) => setTimeout(r, 1000)); }
})();
// said: what it heard, best guess first. Sent in order; the laptop lines them up, so you can keep talking.
let line = Promise.resolve();
function send(said) {
  const list = [].concat(said), fill = row(list[0]); fill({ wait: true, message: 'Sending…' });
  line = line.then(async () => {
    try { const r = await (await fetch('/say', { method: 'POST', headers: { 'content-type': 'application/json', 'x-voice-token': token }, body: JSON.stringify({ text: list }) })).json(); rows.set(r.n, fill); fill({ wait: true, text: r.text, message: r.waiting ? `Waiting, number ${r.waiting} in line` : 'Doing it…' }); if (early.has(r.n)) { const e = early.get(r.n); early.delete(r.n); finished(e); } }
    catch { fill({ ok: false, matched: true, message: 'Ground Control is not running. Start it again with start.bat.' }); }
  });
}
function heard(all) {
  const list = all.map((s) => s.trim()).filter(Boolean); if (!list.length) return;
  if (paused && !list.some((s) => /^(?:please )?(?:(?:start|resume|continue) listening|wake up|listen again)$/i.test(s))) return;
  send(list);
}
const label = (main, hint) => { $('goLabel').textContent = main; $('goHint').textContent = hint; };
if (!A || !A.isSpeechRecognitionSupported()) { state('This browser has no speech recognition. Open Ground Control in Chrome or Edge.', 'error'); $('go').disabled = true; }
else {
  A.addCallback('errorPermissionDenied', () => stop('The microphone is blocked. Allow it from the icon in the address bar, or in Windows Settings > Privacy > Microphone.', 'error'));
  A.addCallback('errorPermissionBlocked', () => stop('The microphone is blocked. Allow it from the icon in the address bar, or in Windows Settings > Privacy > Microphone.', 'error'));
  A.addCallback('errorNetwork', () => state('Speech recognition needs the internet. Trying again…', 'error'));
  A.addCallback('soundstart', () => { if (!paused) state('Hearing you…', 'hearing'); });
  A.addCallback('start', () => { if (!paused) state('Listening. Speak to the window in front.', 'listening'); });
}
function stop(msg, mic) { on = false; A.abort(); label('Start listening', 'Then click the app you want to control'); $('go').classList.remove('on'); $('go').setAttribute('aria-pressed', 'false'); state(msg || 'Stopped. Press Start to listen again.', mic || 'off'); }
function go() { on = true; paused = false; A.setLanguage($('lang').value); A.start({ autoRestart: true, continuous: true }); // the microphone stays open between phrases
  const mic = A.getSpeechRecognizer(); let done = 0; const begin = mic.onstart; mic.onstart = () => { done = 0; begin && begin(); };
  mic.onresult = (e) => { for (let i = Math.max(done, e.resultIndex); i < e.results.length; i++) if (e.results[i].isFinal) { done = i + 1; heard(Array.from(e.results[i], (x) => x.transcript)); } };
  label('Stop listening', 'Or say “stop listening” to pause'); $('go').classList.add('on'); $('go').setAttribute('aria-pressed', 'true'); }
$('go').onclick = () => (on ? stop() : go());
$('lang').onchange = () => { localStorage.lang = $('lang').value; if (on) { A.abort(); setTimeout(go, 300); } };
$('f').onsubmit = (e) => { e.preventDefault(); const t = $('t').value.trim(); if (t) { $('t').value = ''; send(t); } };
