// Builds helper.cs once (with the C# compiler that ships with Windows) and talks to it.
const { spawn, execFile } = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
let proc = null, buf = '', n = 0; const wait = new Map();
// Push-to-talk: the key the helper watches (null when off), and who hears when it goes down or up.
let talk = null; const keyWatchers = new Set();
function build() {
  const src = fs.readFileSync(path.join(__dirname, 'helper.cs')), V = path.join(__dirname, 'vendor'), bin = path.join(__dirname, 'bin');
  const exe = path.join(bin, `voice-helper-${crypto.createHash('sha1').update(src).digest('hex').slice(0, 10)}.exe`);
  if (fs.existsSync(exe)) return Promise.resolve(exe);
  fs.mkdirSync(bin, { recursive: true });
  const dlls = ['FlaUI.Core.dll', 'FlaUI.UIA3.dll', 'Interop.UIAutomationClient.dll'];
  for (const d of dlls) if (!fs.existsSync(path.join(bin, d))) fs.copyFileSync(path.join(V, d), path.join(bin, d));
  const win = process.env.WINDIR || 'C:\\Windows', net = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), meta = path.join(win, 'System32', 'WinMetadata');
  const refs = [...dlls.map((d) => path.join(bin, d)), 'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll',
    ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll', 'System.Threading.Tasks.dll'].map((d) => path.join(net, d)),
    ...['Foundation', 'Media', 'Graphics', 'Globalization', 'Storage'].map((m) => path.join(meta, `Windows.${m}.winmd`))];
  return new Promise((ok, no) => execFile(path.join(net, 'csc.exe'), ['/nologo', '/optimize', '/target:exe', '/platform:x64', `/out:${exe}`, ...refs.map((r) => '/r:' + r), path.join(__dirname, 'helper.cs')], { windowsHide: true }, (e, out) => (e ? no(new Error('Could not build the helper: ' + out)) : ok(exe))));
}
// Only one helper: everyone who asks while it starts waits for the same one.
let starting = null, stopped = 0;
function start() { if (proc) return Promise.resolve(); return starting || (starting = launch().finally(() => { starting = null; })); }
async function launch() {
  const era = stopped, exe = await build(); if (era !== stopped) throw new Error('The helper stopped.'); const p = (proc = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })); buf = '';
  p.on('exit', () => {
    if (proc === p) proc = null; for (const q of wait.values()) { clearTimeout(q.t); q.no(new Error('The helper stopped.')); } wait.clear();
    if (talk) { for (const f of keyWatchers) f('cancel'); setTimeout(() => { if (!proc && talk) ask('ptt', talk.vk, talk.swallow ? 1 : 0).catch(() => {}); }, 1000).unref(); } // keeps watching the key
  });
  p.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d; let at;
    while ((at = buf.indexOf('\nend\n')) >= 0) {
      const lines = buf.slice(0, at).split('\n'); buf = buf.slice(at + 5);
      if (lines[0] === 'ptt') { for (const f of keyWatchers) try { f(lines[1]); } catch {} continue; } // the push-to-talk key, not an answer
      const q = wait.get(lines[0]); if (!q) continue;
      wait.delete(lines[0]); clearTimeout(q.t); const rows = lines.slice(1).filter(Boolean).map((l) => l.split('\t')), bad = rows.find((r) => r[0] === 'error'); bad ? q.no(new Error(bad[1])) : q.ok(rows);
    }
  });
}
async function ask(cmd, ...args) {
  if (!proc) await start();
  const id = String(++n);
  return new Promise((ok, no) => {
    const t = setTimeout(() => { wait.delete(id); no(new Error('Reading the screen took too long.')); }, 15000); wait.set(id, { ok, no, t });
    proc.stdin.write([id, cmd, ...args.map((a) => String(a).replace(/[\t\r\n]+/g, ' '))].join('\t') + '\n');
  });
}
function stop() { stopped++; talk = null; if (proc) { const p = proc; proc = null; p.stdin.end(); setTimeout(() => p.kill(), 500).unref(); } }
// Push-to-talk. key: { vk, swallow } or null to stop watching. f(state) hears 'down', 'up' and 'cancel'.
async function watchKey(key) { talk = key; if (key || proc) await ask('ptt', key ? key.vk : 0, key && key.swallow ? 1 : 0); }
function onKey(f) { keyWatchers.add(f); return () => keyWatchers.delete(f); }
module.exports = { start, ask, stop, watchKey, onKey };
