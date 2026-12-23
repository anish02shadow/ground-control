// Ground Control's window: serves the page on 127.0.0.1 and opens it as a small Chrome or Edge app window.
//   npm start          (the download's GroundControl.exe runs the same file)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const actions = require('./actions');
const PORT = Number(process.env.VOICE_PORT) || 3055, TOKEN = crypto.randomBytes(18).toString('hex');
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const FILES = { '/listen.js': 'listen.js', '/phrases.js': 'phrases.js', '/page.js': 'page.js', '/mine-ui.js': 'mine-ui.js', '/ui/app.css': 'ui/app.css',
  '/ui/fonts/inter-latin-wght-normal.woff2': 'ui/fonts/inter-latin-wght-normal.woff2',
  // The logo, which Chrome and Edge show on the app window and its taskbar button (made by packaging/icons.js).
  '/favicon.ico': 'ui/icon.ico' };
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
// The window draws each phrase as a strip of labelled words, using the same phrase rules as the laptop side.
const PARSER = `(function () {\n  var defs = {\n${['words', 'parse'].map((n) => `'./${n}': function (module, exports, require) {\n${fs.readFileSync(path.join(__dirname, n + '.js'), 'utf8')}\n}`).join(',\n')}\n  }, cache = {};\n  function req(n) { if (cache[n]) return cache[n].exports; var m = (cache[n] = { exports: {} }); defs[n](m, m.exports, req); return m.exports; }\n  window.GroundControl = req('./parse');\n})();\n`;
const LOG = path.join(__dirname, 'log.txt');
const listeners = new Set(); let seen = null;
let whisper = null, whisperStatus = 'off', whisperTimer;
const whisperApi = require('./whisper');
const whisperEvent = (event) => { const line = JSON.stringify(event) + '\n'; for (const c of listeners) c.write(line); };
const extras = require('./extras'), brain = actions.brain; // the optional downloads, and the AI helper that uses one of them
const ENGINES = { whisper: ['faster', () => whisperApi.available()], cpp: ['cpp', () => whisperApi.cppAvailable()], parakeet: ['parakeet', () => whisperApi.parakeetAvailable()] };
const aiStatus = () => ({ ai: brain.status(), extras: extras.status() });
for (const w of [extras, brain]) w.onChange(() => whisperEvent({ type: 'ai', ...aiStatus() }));
function stopWhisper() { if (whisper) whisper.stop(); whisper = null; whisperStatus = 'off'; }
actions.onQueue((l) => { const line = JSON.stringify({ type: 'queue', ...l }) + '\n'; for (const c of listeners) c.write(line); });
actions.onKey((state) => { const line = JSON.stringify({ type: 'ptt', state }) + '\n'; for (const c of listeners) c.write(line); }); // the push-to-talk key went down, up, or was part of a shortcut
// Started by GroundControl.exe (GC_WINDOW) there is no console to close, so closing the window stops it: it quits once
// no page is listening, after long enough for a reload to come back.
let quitTimer = null;
const quit = () => { stopWhisper(); actions.stop(); setTimeout(() => process.exit(0), 300); };
const quitAfter = (ms) => { clearTimeout(quitTimer); if (process.env.GC_WINDOW) quitTimer = setTimeout(quit, ms); };
const server = http.createServer((req, res) => {
  const end = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); res.end(body); };
  if (!HOSTS.has(req.headers.host)) return end(403, 'text/plain', 'no');
  if (req.method === 'GET' && req.url === '/') return end(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8').replace('__TOKEN__', TOKEN));
  if (req.method === 'GET' && req.url === '/parse.js') return end(200, TYPES['.js'], PARSER);
  if (req.method === 'GET' && FILES[req.url]) return end(200, TYPES[path.extname(FILES[req.url])], fs.readFileSync(path.join(__dirname, FILES[req.url])));
  if (req.method === 'GET' && req.url === '/results' && req.headers['x-voice-token'] === TOKEN) { res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }); res.write(JSON.stringify({ type: 'queue', ...actions.lineUp() }) + '\n'); listeners.add(res); clearTimeout(quitTimer); clearTimeout(whisperTimer); res.on('close', () => { listeners.delete(res); if (!listeners.size) { quitAfter(5000); whisperTimer = setTimeout(() => { stopWhisper(); brain.use(false); }, 5000); } }); return; } // stays open: one line per finished command, and one each time the line-up changes
  if (req.method === 'GET' && req.url === '/whisper' && req.headers['x-voice-token'] === TOKEN) {
    Promise.all([require('./native-speech').listInputs(), Promise.resolve(whisperApi.available())])
      .then(([devices, available]) => end(200, 'application/json', JSON.stringify({ devices, available, cppAvailable: whisperApi.cppAvailable(), parakeetAvailable: whisperApi.parakeetAvailable(), status: whisperStatus })))
      .catch(() => end(503, 'application/json', '{}')); return;
  }
  if (req.method === 'POST' && req.url === '/whisper' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 200) req.destroy(); });
    req.on('end', async () => {
      try {
        const q = JSON.parse(b); stopWhisper();
        if (q.enabled === true) {
          const devices = await require('./native-speech').listInputs();
          const engine = Object.hasOwn(ENGINES, q.engine) ? ENGINES[q.engine] : ENGINES.whisper;
          if (!engine[1]() || !devices.some((d) => d.id === q.device) || !listeners.size) throw new Error('Unavailable');
          stopWhisper(); // another request may have started one while the microphones were listed
          whisperStatus = 'starting'; whisper = whisperApi.create({ device: q.device, backend: engine[0],
            onStatus: (s) => { whisperStatus = s; whisperEvent({ type: 'whisper-status', status: s }); },
            onText: (text) => whisperEvent({ type: 'whisper-text', text }),
            onDiagnostic: (d) => whisperEvent({ type: 'whisper-level', level: d.level }) });
        }
        end(200, 'application/json', JSON.stringify({ status: whisperStatus }));
      } catch { end(400, 'application/json', JSON.stringify({ error: 'Whisper unavailable' })); }
    }); return;
  }
  // The window in front, for the "Talking to" line. Asked often, so a fresh answer is reused for a moment.
  if (req.method === 'GET' && req.url === '/front' && req.headers['x-voice-token'] === TOKEN) {
    if (!seen || Date.now() - seen.at > 800) seen = { at: Date.now(), p: actions.front().then((w) => w, () => null) };
    seen.p.then((w) => end(200, 'application/json', JSON.stringify(w))); return;
  }
  if (req.method === 'POST' && req.url === '/drop' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 200) req.destroy(); });
    req.on('end', () => { let n; try { n = Number(JSON.parse(b).n); } catch { return end(400, 'text/plain', 'bad'); } end(200, 'application/json', JSON.stringify({ dropped: actions.dropOne(n) })); });
    return;
  }
  // Push-to-talk: which key to hold, or "off".
  if (req.method === 'POST' && req.url === '/ptt' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 200) req.destroy(); });
    req.on('end', async () => { let key; try { key = String(JSON.parse(b).key); } catch { return end(400, 'text/plain', 'bad'); } end(200, 'application/json', JSON.stringify(await actions.pushToTalk(key))); });
    return;
  }
  // Only our own page knows the token, so other websites can't send commands.
  if (req.method === 'POST' && req.url === '/say' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 4000) req.destroy(); });
    req.on('end', async () => {
      let text, privateSpeech, direct; try { const q = JSON.parse(b); text = [].concat(q.text).map((t) => String(t || '').slice(0, 1000)).filter(Boolean).slice(0, 5); privateSpeech = Object.hasOwn(ENGINES, q.source); direct = q.direct === true; } catch { return end(400, 'text/plain', 'bad'); }
      const s = actions.submit(text, null, { direct }); end(200, 'application/json', JSON.stringify({ n: s.n, text: s.text, waiting: s.waiting })); report(s, text, privateSpeech); // answers at once, so the next phrase is never held up
    });
    return;
  }
  // The optional downloads and the AI helper: what is there, get or remove one, and turn the helper on or off.
  if (req.method === 'GET' && req.url === '/ai' && req.headers['x-voice-token'] === TOKEN) return end(200, 'application/json', JSON.stringify(aiStatus()));
  if (req.method === 'POST' && req.url === '/ai' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 200) req.destroy(); });
    req.on('end', async () => {
      let q; try { q = JSON.parse(b) || {}; } catch { return end(400, 'text/plain', 'bad'); }
      const kind = Object.hasOwn(extras.LIST, q.kind) ? q.kind : null;
      try {
        if (q.op === 'on' || q.op === 'off') brain.use(q.op === 'on');
        else if (q.op === 'get' && kind) await extras.get(kind);
        else if (q.op === 'stop' && kind) extras.stop(kind);
        else if (q.op === 'remove' && kind) { if (kind === 'ai') await brain.remove(); else { stopWhisper(); await new Promise((r) => setTimeout(r, 1700)); extras.remove(kind); } } // the speech program closes first, or Windows keeps its files
        else return end(400, 'text/plain', 'bad');
        end(200, 'application/json', JSON.stringify(aiStatus()));
      } catch { end(400, 'application/json', JSON.stringify({ ...aiStatus(), error: 'That did not work. Close Ground Control, open it and try again' })); }
    });
    return;
  }
  // Your own commands: list, check, save, delete, and the builder's "Run all".
  if (req.method === 'GET' && req.url === '/mine' && req.headers['x-voice-token'] === TOKEN) return end(200, 'application/json', JSON.stringify({ commands: actions.mine.all(), where: actions.mine.FILE }));
  if (req.method === 'POST' && req.url === '/mine' && req.headers['x-voice-token'] === TOKEN) {
    let b = ''; req.on('data', (d) => { b += d; if (b.length > 20000) req.destroy(); });
    req.on('end', () => {
      let q; try { q = JSON.parse(b); } catch { return end(400, 'text/plain', 'bad'); }
      const steps = [].concat(q.steps || []).map((x) => String(x || '').slice(0, 300)).slice(0, 40), name = String(q.name || '').slice(0, 80), was = q.was ? String(q.was).slice(0, 80) : '';
      let out;
      try {
        if (q.op === 'check') out = actions.mine.check({ name, steps, was });
        else if (q.op === 'save') out = actions.mine.save({ name, steps, was });
        else if (q.op === 'delete') out = { ok: !!actions.mine.remove(name) };
        else if (q.op === 'deleteAll') out = { ok: true, n: actions.mine.removeAll() };
        else if (q.op === 'run') { if (!steps.length) out = { ok: false }; else { const s = actions.runSteps(name, steps); out = { ok: true, n: s.n }; report(s, [s.text]); } }
        else return end(400, 'text/plain', 'bad');
      } catch (e) { out = { ok: false, error: e.message }; }
      end(200, 'application/json', JSON.stringify(out));
    });
    return;
  }
  end(404, 'text/plain', 'not found');
});
// When a command finishes: tell the window, and add a line to the log.
async function report(s, text, privateSpeech = false) {
  const r = { n: s.n, ...(await s.done) };
  for (const c of listeners) c.write(JSON.stringify(r) + '\n');
  if (!privateSpeech) fs.appendFile(LOG, `${new Date().toLocaleTimeString()} | ${text.join(' / ')} | ${r.id || 'no match'} | ${String(r.message).replace(/\s*\n\s*/g, ' / ').slice(0, 300)} | ${r.ms} ms\n`, () => {});
}
function browser() {
  // Chrome unless you ask for Edge. Edge comes with Windows, so it is the fallback when Chrome is not installed.
  const find = (rel) => [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, rel)).find((f) => fs.existsSync(f));
  const CHROME = 'Google\\Chrome\\Application\\chrome.exe', EDGE = 'Microsoft\\Edge\\Application\\msedge.exe';
  let edge = process.argv.includes('edge'), exe = find(edge ? EDGE : CHROME);
  if (!exe && !edge) { edge = true; exe = find(EDGE); }
  if (!exe) return console.log(`Open http://127.0.0.1:${PORT} in Chrome or Edge.`);
  // Its own profile, so it keeps listening behind other windows and stays apart from your normal browser.
  spawn(exe, [`--app=http://127.0.0.1:${PORT}/`, `--user-data-dir=${path.join(__dirname, edge ? 'edge-profile' : 'chrome-profile')}`, '--window-size=470,820', '--window-position=40,40', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], { detached: true, stdio: 'ignore' }).unref();
}
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'Ground Control is already running.' : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', async () => {
  try { const i = await actions.init(); console.log(`Ground Control is ready: http://127.0.0.1:${PORT}  (${i.apps} apps found)\nPress Ctrl+C or close this window to stop.`); if (!process.env.VOICE_NO_BROWSER) browser(); if (!listeners.size) quitAfter(180000); }
  catch (e) { console.error(e.message); process.exit(1); }
});
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, quit);
