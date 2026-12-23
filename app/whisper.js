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
// 20 ms frames with pre-roll, silence hangover and a hard 12 second limit. What counts as silence is the quietest tenth of a
// second of the last three, so a fan or what is left of a video doesn't run your commands together.
function segmenter(emit, diagnostic = () => {}) {
  let tail = Buffer.alloc(0), pre = [], frames = [], silence = 0, voiced = 0, run = 0, soft = 0, ticks = 0; const past = new Float64Array(150).fill(0.002);
  const reset = () => { frames = []; silence = 0; voiced = 0; run = 0; };
  function frame(b) {
    let sum = 0; for (let i = 0; i < b.length; i += 2) { const x = b.readInt16LE(i) / 32768; sum += x * x; }
    const rms = Math.sqrt(sum / (b.length / 2)); soft += (rms - soft) * .2; past[ticks % 150] = soft; let quietest = 1; for (const x of past) if (x < quietest) quietest = x;
    const voice = rms > Math.max(0.006, Math.min(0.2, quietest * 2.5));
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
// The gain gain-input.cs gives the microphone, for sound that comes from the host instead: up to 8 times, less when it is loud.
function booster(emit) {
  let tail = Buffer.alloc(0), before = 0, low = 0, gain = 8;
  return (chunk) => {
    const data = tail.length ? Buffer.concat([tail, chunk]) : chunk; let at = 0;
    for (; at + 640 <= data.length; at += 640) {
      const x = new Float64Array(320), out = Buffer.alloc(640); let max = 1;
      for (let i = 0; i < 320; i++) { const v = data.readInt16LE(at + i * 2); low = .97 * (low + v - before); before = v; x[i] = low; max = Math.max(max, Math.abs(low)); }
      gain = Math.min(8, 22000 / max, gain + .1); for (let i = 0; i < 320; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.trunc(x[i] * gain))), i * 2); emit(out);
    }
    tail = Buffer.from(data.subarray(at));
  };
}
// audio: where the sound comes from when it isn't the microphone itself: audio(f) calls f with 16 kHz 16-bit mono sound as it
// comes, and returns a function that ends that. Should it fall silent for 5 seconds (patience), the microphone is used until it is back.
function create({ backend = 'faster', device = -1, language = 'en', audio = null, patience = 5000, run = workerFor(backend, language), microphone = executable, onText = () => {}, onTranscript = () => {}, onStatus = () => {}, onDiagnostic = () => {} } = {}) {
  let stopped = false, worker, capture, status = '', leave = null, watch = null, opening = false;
  const say = (s) => { if (!stopped && s !== status) { status = s; onStatus(s); } };
  function stop() { if (stopped) return; stopped = true; clearInterval(watch); if (leave) leave(); if (capture) capture.kill(); if (worker) { worker.stdin.end(); const p = worker; setTimeout(() => p.kill(), 1500).unref(); } }
  function fail() { if (!stopped) { say('unavailable'); stop(); } }
  async function start() {
    const w = run; if (!w) return fail();
    try {
      if (!audio) await microphone(); if (stopped) return;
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
            const feed = segmenter((pcm) => {
              if (!stopped && worker.stdin.writable && worker.stdin.writableLength < 768000) {
                const h = Buffer.alloc(4); h.writeUInt32LE(pcm.length); worker.stdin.write(h); worker.stdin.write(pcm);
              }
            }, onDiagnostic);
            const own = async () => { let exe; try { exe = await microphone(); } catch { return fail(); } if (stopped || (audio && Date.now() - last <= patience)) return;
              const p = capture = spawn(exe, ['--pcm', '--device', String(device)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }), over = () => { if (!stopped && capture === p) fail(); };
              p.stdout.on('data', (d) => { if (capture === p) feed(d); }); p.on('spawn', () => say('ready')); p.on('error', over); p.on('close', over); };
            let last = Date.now(); if (!audio) own(); else {
              const boost = booster(feed); leave = audio((d) => { if (stopped) return; last = Date.now(); if (capture) { const p = capture; capture = null; p.kill(); } say('ready'); boost(d); });
              watch = setInterval(() => { if (!stopped && !capture && !opening && Date.now() - last > patience) { opening = true; own().finally(() => { opening = false; }); } }, Math.max(20, patience / 10)); watch.unref();
            }
          }
        }
      });
    } catch { fail(); }
  }
  start(); return { stop };
}
module.exports = { create, available, cppAvailable, parakeetAvailable, workerFor, segmenter, booster };
