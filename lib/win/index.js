const { spawn, execFile } = require('child_process');
const path = require('path');
const readline = require('readline');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const IS_WINDOWS = process.platform === 'win32';

function requireWindows() {
  if (!IS_WINDOWS) throw new Error('This command currently works on Windows only.');
}

// Run a one-off PowerShell script. User-provided values are passed as
// environment variables (ARG1, ARG2...) and read as $env:ARG1 inside the
// script, so they are always treated as data and can never inject code.
function ps(script, args = {}, timeoutMs = 20000) {
  requireWindows();
  const env = { ...process.env };
  for (const [k, v] of Object.entries(args)) env[k] = String(v ?? '');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { env, timeout: timeoutMs, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error((stderr || err.message).toString().trim().split('\n')[0]));
        resolve(stdout.toString().trim());
      }
    );
  });
}

// Load a C# source file (compiled once to a cached DLL in the temp folder)
// before running a PowerShell script that uses its types.
function psCs(csFile, script, args = {}, timeoutMs) {
  const src = fs.readFileSync(path.join(__dirname, csFile), 'utf8');
  const hash = crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
  const dll = path.join(os.tmpdir(), `laptop-agent-${path.basename(csFile, '.cs')}-${hash}.dll`);
  const prelude = 'if (-not (Test-Path $env:LA_DLL)) { Add-Type -TypeDefinition $env:LA_SRC -OutputAssembly $env:LA_DLL -OutputType Library }; Add-Type -Path $env:LA_DLL\n';
  return ps(prelude + script, { ...args, LA_DLL: dll, LA_SRC: src }, timeoutMs);
}

// PowerShell 5 cannot await WinRT calls directly; this prelude defines
// Await($op, [ResultType]) and AwaitAction($action).
const WINRT = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$__m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$__op = $__m | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$__ac = $__m | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
function Await($op, [Type]$t) { $task = $__op.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
function AwaitAction($a) { $task = $__ac.Invoke($null, @($a)); $task.Wait(-1) | Out-Null }
`;

// Parse ConvertTo-Json output that may be one object, an array or empty.
function jsonRows(out) {
  if (!out) return [];
  try { return [].concat(JSON.parse(out)); } catch { return []; }
}

// ---- Persistent input helper -------------------------------------------

let helper = null;
let screenSize = null;
let sizeWaiters = [];
// Key and text commands carry an id; the helper answers "ack <id> ok|err <why>".
const acks = new Map();
let ackSeq = 0;

function startHelper() {
  if (helper || !IS_WINDOWS) return;
  helper = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'input-helper.ps1')],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
  );

  readline.createInterface({ input: helper.stdout }).on('line', (line) => {
    if (line === 'ready') send('size');
    if (line.startsWith('size ')) {
      const [, w, h] = line.split(' ');
      screenSize = { width: Number(w), height: Number(h) };
      sizeWaiters.forEach((fn) => fn(screenSize));
      sizeWaiters = [];
    }
    if (line.startsWith('ack ')) {
      const [, id, status, ...why] = line.split(' ');
      const waiter = acks.get(id);
      if (!waiter) return;
      acks.delete(id);
      if (status === 'ok') waiter.resolve();
      else waiter.reject(new Error(why.join(' ') || 'The keys could not be sent.'));
    }
  });

  helper.stderr.on('data', (d) => console.error('[input-helper]', d.toString().trim()));
  helper.on('exit', () => {
    helper = null;
    screenSize = null;
    for (const w of acks.values()) w.reject(new Error('The input helper stopped. Try again.'));
    acks.clear();
  });
}

function send(line) {
  requireWindows();
  startHelper();
  helper.stdin.write(line + '\n');
}

// Send a command and wait for the helper to say it went through. Keys sent to a
// locked laptop are otherwise dropped without a trace, and the phone said "Done".
function sendAcked(cmd, arg) {
  requireWindows();
  startHelper();
  const id = 'k' + (++ackSeq);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { acks.delete(id); reject(new Error('The laptop did not confirm the keys were sent.')); }, 60000);
    acks.set(id, { resolve: () => { clearTimeout(timer); resolve(); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    helper.stdin.write(arg === undefined ? `${cmd} ${id}\n` : `${cmd} ${arg} ${id}\n`);
  });
}

function getScreenSize() {
  requireWindows();
  startHelper();
  if (screenSize) return Promise.resolve(screenSize);
  return new Promise((resolve, reject) => {
    sizeWaiters.push(resolve);
    setTimeout(() => reject(new Error('Input helper did not start.')), 15000);
  });
}

// ---- Keys ------------------------------------------------------------

const VK = {
  ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b, cmd: 0x5b,
  enter: 0x0d, return: 0x0d, esc: 0x1b, escape: 0x1b, tab: 0x09, backspace: 0x08,
  delete: 0x2e, del: 0x2e, insert: 0x2d, space: 0x20, home: 0x24, end: 0x23,
  pageup: 0x21, pagedown: 0x22, up: 0x26, down: 0x28, left: 0x25, right: 0x27,
  printscreen: 0x2c, capslock: 0x14, numlock: 0x90, scrolllock: 0x91, pause: 0x13, menu: 0x5d, apps: 0x5d,
  plus: 0xbb, '=': 0xbb, '-': 0xbd, minus: 0xbd, ',': 0xbc, comma: 0xbc, '.': 0xbe, period: 0xbe,
  ';': 0xba, '/': 0xbf, '`': 0xc0, '[': 0xdb, '\\': 0xdc, ']': 0xdd, "'": 0xde,
  browserback: 0xa6, browserforward: 0xa7, browserrefresh: 0xa8, browserhome: 0xac,
  volumemute: 0xad, volumedown: 0xae, volumeup: 0xaf,
  medianext: 0xb0, mediaprev: 0xb1, mediastop: 0xb2, mediaplaypause: 0xb3
};
for (let i = 1; i <= 24; i++) VK['f' + i] = 0x6f + i;

function comboToVks(combo) {
  // "ctrl++" means ctrl and the plus key, so a trailing "+" is a key itself.
  const parts = String(combo).toLowerCase().replace(/\+\+$/, '+plus').split('+').map((k) => k.trim()).filter(Boolean);
  if (!parts.length) throw new Error('No keys given.');
  return parts
    .map((k) => {
      if (VK[k] !== undefined) return VK[k];
      if (/^[a-z0-9]$/.test(k)) return k.toUpperCase().charCodeAt(0);
      throw new Error(`Unknown key "${k}".`);
    });
}

const input = {
  async moveTo(nx, ny) {
    const { width, height } = await getScreenSize();
    const x = Math.round(Math.min(Math.max(nx, 0), 1) * (width - 1));
    const y = Math.round(Math.min(Math.max(ny, 0), 1) * (height - 1));
    send(`move ${x} ${y}`);
  },
  leftDown: () => send('ldown'),
  leftUp: () => send('lup'),
  click() { send('ldown'); send('lup'); },
  doubleClick() { send('ldown'); send('lup'); send('ldown'); send('lup'); },
  rightClick() { send('rdown'); send('rup'); },
  scroll(notches) { send(`wheel ${Math.round(notches * 120)}`); },
  // These three resolve once the helper confirms, and reject (with a reason the
  // phone can show) when Windows is locked or a security prompt has the input.
  pressKeys(combo) { return sendAcked('combo', comboToVks(combo).join(',')); },
  typeText(text) { return sendAcked('text', Buffer.from(String(text), 'utf8').toString('base64')); },
  ensureInput() { return sendAcked('check'); },
  monitorOff() { send('monitoroff'); }
};

module.exports = { IS_WINDOWS, ps, psCs, WINRT, jsonRows, input, getScreenSize, startHelper, requireWindows, comboToVks };
