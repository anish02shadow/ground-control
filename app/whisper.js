// Shared listener for speech that is turned into words on this PC: Whisper, whisper.cpp or Parakeet (backend). PCM and transcripts stay in memory and on this PC.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const { executable } = require('./native-speech'), extras = require('./extras');
const home = () => process.env.NOODLE_WHISPER_HOME || path.join(process.env.LOCALAPPDATA || os.homedir(), 'Noodle', 'whisper');
const cppHome = () => process.env.NOODLE_WHISPER_CPP_HOME || path.join(process.env.LOCALAPPDATA || os.homedir(), 'Noodle', 'whisper-cpp');
function cppAvailable() {
  const root = cppHome();
  return fs.existsSync(path.join(root, 'venv', 'Scripts', 'python.exe')) && fs.existsSync(path.join(root, 'ggml-base.bin'));
}
function available() {
  const root = home();
  return fs.existsSync(path.join(root, 'venv', 'Scripts', 'python.exe')) && fs.existsSync(path.join(root, 'small', 'model.bin'));
}
const parakeetAvailable = () => extras.ready('speech');
// What to run for each engine: null when it isn't there.
function workerFor(backend, language) {
  // Parakeet runs on the same Node (or, in Noodle, the same Electron acting as Node) as this program: no Python.
  if (backend === 'parakeet') return parakeetAvailable() ? { file: process.execPath, args: [path.join(__dirname, 'parakeet-worker.js'), extras.dir('speech')], env: { ELECTRON_RUN_AS_NODE: '1' } } : null;
  const cpp = backend === 'cpp'; if (!(cpp ? cppAvailable() : available())) return null;
  const root = cpp ? cppHome() : home();
  return { file: path.join(root, 'venv', 'Scripts', 'python.exe'), args: ['-u', path.join(__dirname, cpp ? 'whisper-cpp-worker.py' : 'whisper-worker.py'), path.join(root, cpp ? 'ggml-base.bin' : 'small'), /^(?:en|hi|auto)$/.test(language) ? language : 'en'],
    env: { HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TRANSFORMERS_OFFLINE: '1', ...(cpp ? { OMP_WAIT_POLICY: 'PASSIVE', KMP_BLOCKTIME: '0', OMP_NUM_THREADS: '2', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' } : {}) } };
}
// 20 ms frames with pre-roll, silence hangover and a hard 12 second limit.
function segmenter(emit, diagnostic = () => {}) {
  let tail = Buffer.alloc(0), pre = [], frames = [], silence = 0, voiced = 0, run = 0, noise = 0.002, ticks = 0;
  const reset = () => { frames = []; silence = 0; voiced = 0; run = 0; };
  function frame(b) {
    let sum = 0; for (let i = 0; i < b.length; i += 2) { const x = b.readInt16LE(i) / 32768; sum += x * x; }
    const rms = Math.sqrt(sum / (b.length / 2)), threshold = Math.max(0.006, Math.min(0.04, noise * 3));
    const voice = rms > threshold;
    if (!frames.length && !voice) noise = Math.max(0.0005, Math.min(0.02, noise * 0.98 + rms * 0.02));
    if (!frames.length) {
      pre.push(b); if (pre.length > 15) pre.shift(); run = voice ? run + 1 : 0;
      if (run >= 3) { frames = pre.slice(); pre = []; voiced = run; silence = 0; }
    } else {
      frames.push(b); if (voice) { voiced++; silence = 0; } else silence++;
      if (silence >= 35 || frames.length >= 600) { if (voiced >= 8) emit(Buffer.concat(frames)); reset(); pre = []; }
    }
    if (++ticks % 25 === 0) diagnostic({ level: Math.min(100, Math.max(0, Math.round((20 * Math.log10(rms || 1e-9) + 60) / 60 * 100))), detected: frames.length ? 1 : 0 });
  }
  return (chunk) => {
    const data = tail.length ? Buffer.concat([tail, chunk]) : chunk; let i = 0;
    for (; i + 640 <= data.length; i += 640) frame(data.subarray(i, i + 640));
    tail = Buffer.from(data.subarray(i));
  };
}
function create({ backend = 'faster', device = -1, language = 'en', onText = () => {}, onTranscript = () => {}, onStatus = () => {}, onDiagnostic = () => {} } = {}) {
  let stopped = false, worker, capture, status = '';
  const say = (s) => { if (!stopped && s !== status) { status = s; onStatus(s); } };
  function stop() { stopped = true; if (capture) capture.kill(); if (worker) { worker.stdin.end(); const p = worker; setTimeout(() => p.kill(), 1500).unref(); } }
  function fail() { if (!stopped) { say('unavailable'); stop(); } }
  async function start() {
    const w = workerFor(backend, language); if (!w) return fail();
    try {
      const exe = await executable(); if (stopped) return;
      say('starting');
      worker = spawn(w.file, w.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...w.env } });
      worker.stdin.on('error', fail); worker.on('error', fail); worker.on('close', () => { if (!stopped) fail(); });
      let buf = ''; worker.stdout.setEncoding('utf8').on('data', (chunk) => {
        buf += chunk; let at;
        while ((at = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, at); buf = buf.slice(at + 1); let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.type === 'error') return fail();
          if (m.type === 'text' && !stopped) { onTranscript(m.text); onText(m.text); }
          if (m.type === 'ready' && !stopped) {
            capture = spawn(exe, ['--pcm', '--device', String(device)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
            const feed = segmenter((pcm) => {
              if (!stopped && worker.stdin.writable && worker.stdin.writableLength < 768000) {
                const h = Buffer.alloc(4); h.writeUInt32LE(pcm.length); worker.stdin.write(h); worker.stdin.write(pcm);
              }
            }, onDiagnostic);
            capture.stdout.on('data', feed); capture.on('spawn', () => say('ready'));
            capture.on('error', fail); capture.on('close', () => { if (!stopped) fail(); });
          }
        }
      });
    } catch { fail(); }
  }
  start(); return { stop };
}
module.exports = { create, available, cppAvailable, parakeetAvailable, workerFor, segmenter };
