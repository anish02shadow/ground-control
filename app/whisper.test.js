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
