// Turns speech into words with NVIDIA's Parakeet on this PC, without Python. app/whisper.js starts it and sends it what was
// said, with the same messages as the Whisper workers: 4 bytes of length and then 16 kHz sound go in, one line of JSON comes out.
// Sound and words stay in memory.    node parakeet-worker.js <folder of the "speech" download>
const path = require('path'), os = require('os');
const say = (m) => process.stdout.write(JSON.stringify(m) + '\n');
function open(dir) {
  const engine = require(path.join(dir, 'engine', 'sherpa-onnx.node')), file = (f) => path.join(dir, f);
  const model = engine.createOfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: file('encoder.onnx'), decoder: file('decoder.onnx'), joiner: file('joiner.onnx') }, tokens: file('tokens.txt'), numThreads: Math.max(2, Math.min(4, os.cpus().length >> 1)), provider: 'cpu', modelType: 'nemo_transducer', debug: 0 } });
  return (pcm) => { // pcm: 16-bit samples
    const samples = new Float32Array(pcm.length >> 1); for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768;
    const s = engine.createOfflineStream(model); engine.acceptWaveformOffline(s, { samples, sampleRate: 16000 }); engine.decodeOfflineStream(model, s); return String(JSON.parse(engine.getOfflineStreamResultAsJson(s)).text || '').trim();
  };
}
function main() {
  let hear; try { hear = open(process.argv[2]); hear(Buffer.alloc(16000)); } catch { say({ type: 'error' }); process.exitCode = 1; return; }
  say({ type: 'ready' }); let buf = Buffer.alloc(0);
  process.stdin.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    while (buf.length >= 4) {
      const n = buf.readUInt32LE(0); if (n < 2 || n > 384000 || n % 2) process.exit(1); if (buf.length < 4 + n) return;
      const pcm = buf.subarray(4, 4 + n); buf = buf.subarray(4 + n); let text; try { text = hear(pcm); } catch { say({ type: 'error' }); process.exit(1); } if (text) say({ type: 'text', text });
    }
  });
  process.stdin.on('end', () => process.exit(0));
}
if (require.main === module) main();
module.exports = { open };
