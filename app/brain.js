// The optional AI helper's process: builds brain.cs once, starts it when it is first needed and closes it again after ten quiet
// minutes, so its memory comes back. It tries the graphics card first, then the processor, and remembers which one worked.
// What to ask it is in smart.js. This file only gets the answers.
const { spawn, execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const extras = require('./extras');
const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64'), un64 = (s) => Buffer.from(String(s || ''), 'base64').toString('utf8');
const IDLE = 10 * 60000;
function build() {
  const file = path.join(__dirname, 'brain.cs'), bin = path.join(__dirname, 'bin'), exe = path.join(bin, `voice-brain-${crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10)}.exe`);
  if (fs.existsSync(exe)) return Promise.resolve({ file: exe, args: [] });
  fs.mkdirSync(bin, { recursive: true });
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  return new Promise((ok, no) => execFile(csc, ['/nologo', '/optimize', '/target:exe', '/platform:x64', `/out:${exe}`, '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', file], { windowsHide: true }, (e, out) => (e ? no(new Error('Could not build the AI helper: ' + out)) : ok({ file: exe, args: [] }))));
}
// how: what to run instead of the built program, for the tests: { file, args, env, engine, model, cache, check }
let how = null, on = false, proc = null, starting = null, idle = null, serial = 0, state = 'off', problem = '', sees = false, using = '';
const waiting = new Map(), watchers = new Set();
const set = (s, why = '') => { state = s; problem = why; for (const f of watchers) try { f(status()); } catch {} };
const onChange = (f) => { watchers.add(f); return () => watchers.delete(f); };
const status = () => ({ on, state, problem, using, sees });
const usable = () => !!how || extras.ready('ai');
function kill() { clearTimeout(idle); const p = proc; proc = null; using = ''; if (p) { p.stdin.end(); setTimeout(() => p.kill(), 1500).unref(); } }
function send(p, cmd, args, ms) {
  return new Promise((ok, no) => {
    const id = String(++serial), t = setTimeout(() => { waiting.delete(id); p.kill(); no(new Error('The AI helper took too long')); }, ms);
    waiting.set(id, { p, ok, no, t }); p.stdin.write([id, cmd, ...args].join('\t') + '\n');
  });
}
async function open(backend) {
  const h = how || (await build()), p = spawn(h.file, h.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...(h.env || {}) } }); let buf = '';
  const gone = () => { for (const [id, q] of waiting) if (q.p === p) { waiting.delete(id); clearTimeout(q.t); q.no(new Error('The AI helper stopped')); } if (proc === p) { proc = null; using = ''; clearTimeout(idle); if (state === 'ready') set(on ? 'asleep' : 'off'); } };
  p.on('error', gone); p.on('exit', gone); p.stdin.on('error', () => {});
  p.stdout.setEncoding('utf8').on('data', (d) => { buf += d; let at; while ((at = buf.indexOf('\n')) >= 0) { const r = buf.slice(0, at).replace(/\r$/, '').split('\t'); buf = buf.slice(at + 1); const q = waiting.get(r[0]); if (!q) continue; waiting.delete(r[0]); clearTimeout(q.t); r[1] === 'ok' ? q.ok(r[2] || '') : q.no(new Error(r[2] || 'The AI helper failed')); } });
  try {
    const d = extras.dir('ai'), r = await send(p, 'load', [b64((how && how.engine) || path.join(d, 'engine')), b64((how && how.model) || path.join(d, 'model.litertlm')), b64((how && how.cache) || path.join(d, 'cache')), backend, String(Math.max(2, Math.min(8, os.cpus().length >> 1)))], 240000);
    // An easy question with one right answer. A graphics driver that loads the model but works it out wrong fails here.
    if (!how || how.check) { const { decidePrefix, suffix } = require('./smart'), q = async (said) => (await send(p, 'score', [b64(decidePrefix('A AXButton "Save"\nB AXButton "Cancel"\nC AXButton "Print"')), b64(suffix(said)), b64('A\nB\nC\nnone')], 60000)).split(' ').map(Number); const a = await q('click Cancel'), c = await q('click Print'); if (!(a[1] > 0.5 && c[2] > 0.5)) throw new Error('It gave wrong answers'); }
    sees = r.split(' ')[1] === '1'; return p;
  } catch (e) { p.stdin.end(); p.kill(); throw e; }
}
const noted = () => path.join(extras.dir('ai'), 'works.json');
function start() {
  if (proc) return Promise.resolve(); if (starting) return starting;
  return (starting = (async () => {
    if (!usable()) throw new Error('The AI helper is not downloaded');
    set('starting'); let last = ''; if (!how) try { last = JSON.parse(fs.readFileSync(noted(), 'utf8')).backend; } catch {}
    const tries = process.env.GC_AI_BACKEND ? [process.env.GC_AI_BACKEND] : last === 'cpu' ? ['cpu'] : ['gpu', 'cpu']; let why;
    for (const b of tries) try { const p = await open(b); if (!on) { p.stdin.end(); throw new Error('Turned off'); } proc = p; using = b; if (!how) try { fs.writeFileSync(noted(), JSON.stringify({ backend: b })); } catch {} rest(); set('ready'); return; } catch (e) { why = e; if (!on) break; }
    set(on ? 'failed' : 'off', on ? why.message : ''); throw why;
  })().finally(() => { starting = null; }));
}
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (waiting.size) return rest(); kill(); set(on ? 'asleep' : 'off'); }, IDLE); idle.unref(); };
async function ask(cmd, args, ms) { if (!on) throw new Error('The AI helper is off'); await start(); rest(); return send(proc, cmd, args, ms); }
// The chance of each answer coming next, adding up to 1.
const score = async (prefix, suffix, targets) => (await ask('score', [b64(prefix), b64(suffix), b64(targets.join('\n'))], 60000)).split(' ').map(Number);
const words = (json) => { try { const c = JSON.parse(json).content; return (typeof c === 'string' ? c : (c || []).filter((x) => x.type === 'text').map((x) => x.text).join('')).trim(); } catch { return ''; } };
const tell = async (prompt, most = 32) => words(un64(await ask('tell', [b64(prompt), String(most)], 60000)));
// raw: the screen picture helper.cs saved, { file, w, h }; box: the part of it to look at.
const look = async (prompt, raw, box, most = 40) => words(un64(await ask('look', [b64(prompt), b64(raw.file), [raw.w, raw.h, box.x, box.y, box.w, box.h].map(Math.round).join(','), String(most)], 90000)));
// Deletes the download. Windows won't delete a file that is still in use, so the helper has to be gone first.
async function remove() { const p = proc; use(false); if (p && p.exitCode === null) await new Promise((r) => { p.once('exit', r); setTimeout(r, 4000); }); extras.remove('ai'); set('off'); }
// On or off. Turning it on loads the model in the background, so the first request isn't the slow one.
function use(want) { on = !!want && usable(); if (!on) { kill(); set('off'); } else if (!proc && !starting) { set('asleep'); start().catch(() => {}); } return status(); }
function stop() { on = false; kill(); state = 'off'; }
module.exports = { use, stop, remove, status, onChange, usable, score, tell, look, sees: () => sees, active: () => on && state !== 'failed', pretend: (h) => { how = h; } };
