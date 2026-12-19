// Headless, local Windows speech. The caller owns the lifetime and command policy.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile, spawn } = require('child_process');
function build() {
  const source = path.join(__dirname, 'native-speech.cs'), input = path.join(__dirname, 'gain-input.cs');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(source)).update(fs.readFileSync(input)).digest('hex').slice(0, 12);
  const bin = path.join(__dirname, 'bin'), exe = path.join(bin, `noodle-speech-${hash}.exe`);
  if (fs.existsSync(exe)) return Promise.resolve(exe);
  fs.mkdirSync(bin, { recursive: true });
  const win = process.env.WINDIR || 'C:\\Windows', net = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const speech = path.join(win, 'Microsoft.NET', 'assembly', 'GAC_MSIL', 'System.Speech', 'v4.0_4.0.0.0__31bf3856ad364e35', 'System.Speech.dll');
  return new Promise((resolve, reject) => execFile(path.join(net, 'csc.exe'), ['/nologo', '/target:exe', `/out:${exe}`, `/r:${speech}`, source, input],
    { windowsHide: true }, (e) => e ? reject(new Error('Windows speech helper could not be built')) : resolve(exe)));
}
let building;
const executable = () => building || (building = build().catch((e) => { building = null; throw e; }));
async function listInputs() {
  const exe = await executable();
  return new Promise((resolve, reject) => execFile(exe, ['--devices'], { windowsHide: true, timeout: 5000 }, (e, out) => {
    if (e) return reject(e);
    const devices = [{ id: -1, name: 'Windows default' }];
    for (const line of out.split(/\r?\n/)) { const m = line.match(/^M (\d+) (.+)$/); if (m) devices.push({ id: +m[1], name: Buffer.from(m[2], 'base64').toString('utf8') }); }
    resolve(devices);
  }));
}
function create({ device = -1, onText = () => {}, onStatus = () => {}, onDiagnostic = () => {} } = {}) {
  let stopped = false, child = null, retry = null;
  const again = () => { if (!stopped && !retry) retry = setTimeout(() => { retry = null; start(); }, 10000); };
  async function start() {
    try {
      const exe = await executable(); if (stopped) return;
      const p = child = spawn(exe, ['--device', String(device)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      let buf = ''; p.stdin.on('error', () => {});
      p.stdout.setEncoding('utf8').on('data', (chunk) => {
        buf += chunk; let end;
        while ((end = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, end).trim(); buf = buf.slice(end + 1);
          if (line.startsWith('S ')) onStatus(line.slice(2));
          else if (line.startsWith('D ')) {
            const [level, detected, recognized, rejected, accepted, confidence, addressed, rawPeak] = line.slice(2).split(' ').map(Number);
            onDiagnostic({ level, detected, recognized, rejected, accepted, confidence, addressed, rawPeak });
          }
          else if (line.startsWith('T ') && !stopped) onText(Buffer.from(line.slice(2), 'base64').toString('utf8'));
        }
      });
      p.on('error', () => { onStatus('unavailable'); });
      p.on('close', () => { if (child === p) child = null; if (!stopped) { onStatus('interrupted'); again(); } });
    } catch { if (!stopped) { onStatus('unavailable'); again(); } }
  }
  start();
  return { stop() { stopped = true; clearTimeout(retry); if (child) { const p = child; p.stdin.end(); setTimeout(() => p.kill(), 1500).unref(); } } };
}
module.exports = { create, listInputs, executable };
