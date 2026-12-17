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

const rows = new Map(), early = new Map(); // command number -> its line on the page
function row(text) {
  $('empty')?.remove();
  const d = el('article', 'item wait'), b = el('p', 'said', text), s = el('p', 'result'), msg = el('span'), ms = el('span', 'ms');
  s.append(msg, ms); d.append(b, s); $('log').prepend(d);
  return (r) => {
    if (r.text) b.textContent = r.text;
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
