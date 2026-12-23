const test = require('node:test'), assert = require('node:assert/strict');
const { segmenter, cppAvailable, create } = require('./whisper');
const frame = (amplitude) => { const b = Buffer.alloc(640); for (let i=0; i<320; i++) b.writeInt16LE(Math.round(amplitude * Math.sin(i * .2)), i*2); return b; };
test('Whisper segmentation drops silence and emits a voiced utterance across chunks', () => {
  const out = [], feed = segmenter((b) => out.push(b));
  for (let i=0; i<60; i++) feed(frame(0)); assert.equal(out.length, 0);
  const phrase = Buffer.concat([...Array(20).fill(frame(3000)), ...Array(40).fill(frame(0))]);
  feed(phrase.subarray(0, 107)); feed(phrase.subarray(107));
  assert.equal(out.length, 1); assert(out[0].length <= 384000);
});
test('steady noise, like a fan or what is left of a video, does not run two commands together', () => {
  const out = [], feed = segmenter((b) => out.push(b)), noise = (a) => { const b = Buffer.alloc(640); for (let i = 0; i < 320; i++) b.writeInt16LE(Math.round((Math.random() - .5) * a), i * 2); return b; };
  const say = (n, a) => { for (let i = 0; i < n; i++) feed(noise(a)); };
  say(200, 2500); out.length = 0; for (let k = 0; k < 3; k++) { say(50, 14000); say(100, 2500); } assert.equal(out.length, 3); assert(out.every((b) => b.length < 640 * 110));
});
test('sound from the host is used instead of the microphone, made louder, and the microphone steps in when it stops', async () => {
  const code = (s) => ({ file: process.execPath, args: ['-e', s], env: {} }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await wait(25); assert(f()); };
  const echo = `console.log('{"type":"ready"}'); let b = Buffer.alloc(0); process.stdin.on('data', (d) => { b = Buffer.concat([b, d]); while (b.length >= 4 && b.length >= 4 + b.readUInt32LE(0)) { const n = b.readUInt32LE(0); let top = 0; for (let i = 0; i < n; i += 2) top = Math.max(top, b.readInt16LE(4 + i)); console.log(JSON.stringify({ type: 'text', text: String(top) })); b = b.subarray(4 + n); } }).on('end', () => process.exit(0));`;
  let give = null, opened = 0, ended = 0; const heard = [], states = [];
  const l = create({ run: code(echo), microphone: async () => { opened++; return process.execPath; }, patience: 300, audio: (f) => { give = f; return () => { ended++; }; }, onText: (t) => heard.push(+t), onStatus: (s) => states.push(s) });
  await until(() => give); for (let i = 0; i < 60; i++) give(frame(0)); assert.equal(states.at(-1), 'ready'); assert.equal(opened, 0);
  for (let i = 0; i < 25; i++) give(frame(400)); for (let i = 0; i < 40; i++) give(frame(0)); await until(() => heard.length === 1); assert(heard[0] > 1200, 'quiet speech is made louder: ' + heard[0]);
  await until(() => opened > 0); l.stop(); assert.equal(ended, 1);
});
test('whisper.cpp requires its own runtime and model', () => {
  const fs = require('fs'), path = require('path'), os = require('os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-cpp-test-'));
  const previous = process.env.NOODLE_WHISPER_CPP_HOME;
  try {
    process.env.NOODLE_WHISPER_CPP_HOME = root;
    assert.equal(cppAvailable(), false);
    let status; create({ backend: 'cpp', onStatus: (s) => { status = s; } });
    assert.equal(status, 'unavailable');
    fs.mkdirSync(path.join(root, 'venv', 'Scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'venv', 'Scripts', 'python.exe'), '');
    fs.writeFileSync(path.join(root, 'ggml-base.bin'), '');
    assert.equal(cppAvailable(), true);
  } finally {
    if (previous === undefined) delete process.env.NOODLE_WHISPER_CPP_HOME;
    else process.env.NOODLE_WHISPER_CPP_HOME = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('Parakeet runs only when it is downloaded, on the same Node and without Python', () => {
  const fs = require('fs'), path = require('path'), os = require('os'), extras = require('./extras'), { workerFor, parakeetAvailable } = require('./whisper');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'parakeet-test-')), previous = process.env.GC_MODELS;
  try {
    process.env.GC_MODELS = root; assert.equal(parakeetAvailable(), false); assert.equal(workerFor('parakeet', 'en'), null);
    let status; create({ backend: 'parakeet', onStatus: (s) => { status = s; } }); assert.equal(status, 'unavailable');
    fs.mkdirSync(path.join(root, 'speech')); fs.writeFileSync(path.join(root, 'speech', 'ready.json'), JSON.stringify({ version: extras.LIST.speech.version }));
    const w = workerFor('parakeet', 'en'); assert.equal(w.file, process.execPath); assert.equal(w.env.ELECTRON_RUN_AS_NODE, '1'); assert(fs.existsSync(w.args[0])); assert.equal(w.args[1], path.join(root, 'speech'));
    const out = require('child_process').spawnSync(w.file, w.args, { encoding: 'utf8', input: '' }); assert.deepEqual([out.stdout.trim(), out.status], ['{"type":"error"}', 1]); // its files are missing
  } finally { if (previous === undefined) delete process.env.GC_MODELS; else process.env.GC_MODELS = previous; fs.rmSync(root, { recursive: true, force: true }); }
});
test('the package offers the AI helper and the downloads, and starts neither by itself', () => {
  const fs = require('fs'), path = require('path'), os = require('os'), previous = process.env.GC_MODELS, root = fs.mkdtempSync(path.join(os.tmpdir(), 'package-test-'));
  try {
    process.env.GC_MODELS = root; const gc = require('../index'); assert.equal(gc.apiVersion, 2);
    assert.deepEqual(Object.entries(gc.extras.status()).map(([k, x]) => [k, x.state]), [['ai', 'none'], ['speech', 'none']]); assert.equal(gc.parakeetAvailable(), false);
    assert.deepEqual([gc.ai.status().on, gc.ai.use(true).on, gc.ai.status().state], [false, false, 'off']); assert.deepEqual(fs.readdirSync(root), []);
  } finally { if (previous === undefined) delete process.env.GC_MODELS; else process.env.GC_MODELS = previous; fs.rmSync(root, { recursive: true, force: true }); }
});
