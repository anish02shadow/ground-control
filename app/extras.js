// The two optional downloads: the AI helper and local speech. Neither comes with Ground Control. You choose them under the
// gear, they are saved in %LOCALAPPDATA%\Ground Control\models, and "Remove" deletes them. After that they work offline.
// Every file has a fixed address and SHA-256, so a changed or broken file is thrown away instead of used.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib');
const { Readable } = require('stream'), { pipeline } = require('stream/promises');
const home = () => process.env.GC_MODELS || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Ground Control', 'models') : path.join(os.homedir(), '.ground-control', 'models'));
const SPEECH = 'https://huggingface.co/csukuangfj2/sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming/resolve/8c3a10fb13408c7a7054f6898958bf1c64a8d6c7/';
const LIST = {
  ai: { name: 'AI helper', version: 'gemma-4-E2B litert-lm 0.21.0', files: [
    // Google's LiteRT-LM engine for Windows (Apache-2.0). Only its three program files are kept.
    { to: 'engine', url: 'https://files.pythonhosted.org/packages/6f/31/b4b2ef6b65193ee61dcb6aeb1c211bfc86f4f063596948710fe4785e75af/litert_lm_api-0.21.0-py3-none-win_amd64.whl', sha256: '61cb47b03af6fb0627dd3e426aa3d98577ef35c33ed2a82d4d212014d3c73dde', bytes: 30906538, take: /^litert_lm\/(litert-lm|dxcompiler|dxil)\.dll$/ },
    // Google's Gemma 4 E2B for LiteRT-LM (Apache-2.0), fixed to one revision.
    { to: 'model.litertlm', url: 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/6e5c4f1e395deb959c494953478fa5cec4b8008f/gemma-4-E2B-it.litertlm', sha256: '181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c', bytes: 2590000000 },
  ] },
  speech: { name: 'Parakeet speech', version: 'parakeet-unified-en-0.6b int8 sherpa-onnx 2.0.4', files: [
    // The sherpa-onnx engine for Windows (Apache-2.0), which app/parakeet-worker.js runs.
    { to: 'engine', url: 'https://registry.npmjs.org/sherpa-onnx-win-x64/-/sherpa-onnx-win-x64-2.0.4.tgz', sha256: 'c06fd841b2b3c62b2c4f31b47a5262c4924d30872c2f4b6ba415f8cc40e44cee', bytes: 9321134, take: /^package\/[\w-]+\.(?:dll|node)$/ },
    // NVIDIA's Parakeet Unified 0.6B, English (NVIDIA Open Model License), made smaller by the sherpa-onnx project.
    { to: 'encoder.onnx', url: SPEECH + 'encoder.int8.onnx', sha256: '6716910b7a0833997fec7a410494c995d70124001a0e9b66d6370d6aced577e0', bytes: 654040552 },
    { to: 'decoder.onnx', url: SPEECH + 'decoder.int8.onnx', sha256: 'a5e223392c90e75f8144cdb5eb95af7625db389e39edef2bd1a9c872b3298fe6', bytes: 7257753 },
    { to: 'joiner.onnx', url: SPEECH + 'joiner.int8.onnx', sha256: '869f43f7d24595c55581ad3bf249a935fb8a71389fbdaa7504b9f46f93140f8a', bytes: 1735860 },
    { to: 'tokens.txt', url: SPEECH + 'tokens.txt', sha256: 'dc0b4584ab2e4ddbf888425c076c61b736e7356a015250db7d307e6f1a8188ff', bytes: 8952 },
  ] },
};
const dir = (kind) => path.join(home(), kind), mark = (kind) => path.join(dir(kind), 'ready.json');
function ready(kind) { try { return JSON.parse(fs.readFileSync(mark(kind), 'utf8')).version === LIST[kind].version; } catch { return false; } }
const total = (kind) => LIST[kind].files.reduce((n, f) => n + f.bytes, 0);

// ---- Unpacking: the few files we need out of a .zip/.whl or an npm .tgz ----
function unzip(file, take, to) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, read = (at, n) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, at); return b; };
  try {
    const tail = read(Math.max(0, size - 66000), Math.min(size, 66000)), end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (end < 0) throw new Error('not a zip file');
    const dirAt = tail.readUInt32LE(end + 16), index = read(dirAt, tail.readUInt32LE(end + 12)); let n = 0;
    for (let p = 0; p + 46 <= index.length && index.readUInt32LE(p) === 0x02014b50;) {
      const how = index.readUInt16LE(p + 10), packed = index.readUInt32LE(p + 20), len = index.readUInt16LE(p + 28), at = index.readUInt32LE(p + 42), name = index.toString('utf8', p + 46, p + 46 + len);
      if (take.test(name)) { const h = read(at, 30), body = read(at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), packed); fs.writeFileSync(path.join(to, path.basename(name)), how === 8 ? zlib.inflateRawSync(body) : body); n++; }
      p += 46 + len + index.readUInt16LE(p + 30) + index.readUInt16LE(p + 32);
    }
    return n;
  } finally { fs.closeSync(fd); }
}
function untar(file, take, to) {
  const b = zlib.gunzipSync(fs.readFileSync(file)); let n = 0;
  for (let p = 0; p + 512 <= b.length && b[p];) { const text = (a, l) => b.toString('utf8', p + a, p + a + l).replace(/\0.*$/s, ''), size = parseInt(text(124, 12).trim() || '0', 8), name = text(0, 100); if (take.test(name)) { fs.writeFileSync(path.join(to, path.basename(name)), b.subarray(p + 512, p + 512 + size)); n++; } p += 512 + Math.ceil(size / 512) * 512; }
  return n;
}
const hashOf = async (file) => { const h = crypto.createHash('sha256'); await pipeline(fs.createReadStream(file, { highWaterMark: 1 << 20 }), h); return h.digest('hex'); };

// ---- Getting them ----
const jobs = {}; // kind -> { done, stop, error }
const watchers = new Set(), tell = () => { for (const f of watchers) try { f(status()); } catch {} };
const onChange = (f) => { watchers.add(f); return () => watchers.delete(f); };
// One file: carries on where a stopped download left off, then checks it. A wrong file is deleted.
async function fetchFile(f, part, job, got) {
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(f.url, { signal: job.stop.signal, headers: have ? { range: `bytes=${have}-` } : {} });
      if (r.status === 416) break; // it was all there already
      if (!r.ok) throw Object.assign(new Error(`The download answered ${r.status}`), { final: r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 });
      if (have && r.status !== 206) have = 0; // the server starts from the beginning
      let last = 0; const count = async function* (src) { for await (const c of src) { have += c.length; got(have); if (Date.now() - last > 400) { last = Date.now(); tell(); } yield c; } };
      await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(part, { flags: r.status === 206 ? 'a' : 'w' })); break;
    } catch (e) {
      if (job.stop.signal.aborted) throw new Error('Stopped');
      if (e.final || tries >= 4) throw e; await new Promise((r) => setTimeout(r, 1000 * 2 ** tries)); have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    }
  }
  if ((await hashOf(part)) !== f.sha256) { fs.rmSync(part, { force: true }); throw new Error('The file was not what it should be, so it was deleted. Try again'); }
}
async function get(kind) {
  if (!LIST[kind]) throw new Error('Not a download'); if (ready(kind) || (jobs[kind] && !jobs[kind].error)) return status()[kind];
  const job = (jobs[kind] = { done: 0, stop: new AbortController(), error: '' }), to = dir(kind); tell();
  job.finished = (async () => {
    try {
      fs.mkdirSync(to, { recursive: true });
      const need = LIST[kind].files.reduce((n, f) => n + f.bytes, 0), disk = fs.statfsSync(to), free = disk.bavail * disk.bsize; if (free < need * 1.15) throw new Error(`Not enough space: it needs ${size(need * 1.15)} free`);
      let before = 0;
      for (const f of LIST[kind].files) {
        const goal = path.join(to, f.to), part = path.join(to, f.sha256.slice(0, 12) + '.part'), kept = f.take ? path.join(goal, '.done') : goal + '.done', good = () => { try { return fs.readFileSync(kept, 'utf8') === f.sha256 && fs.existsSync(goal); } catch { return false; } };
        if (!good()) {
          await fetchFile(f, part, job, (n) => { job.done = before + Math.min(n, f.bytes); });
          if (f.take) { fs.rmSync(goal, { recursive: true, force: true }); fs.mkdirSync(goal, { recursive: true }); if (!(/\.tgz$/.test(f.url) ? untar : unzip)(part, f.take, goal)) throw new Error('The download was missing its files'); fs.rmSync(part, { force: true }); } else fs.renameSync(part, goal);
          fs.writeFileSync(kept, f.sha256);
        }
        before += f.bytes; job.done = before; tell();
      }
      fs.writeFileSync(mark(kind), JSON.stringify({ version: LIST[kind].version })); delete jobs[kind];
    } catch (e) { const own = /^(?:Stopped|Not enough|The file was|The download)/.test(e.message); job.error = job.stop.signal.aborted ? 'Stopped' : own ? e.message : 'The download stopped. Check the internet and try again'; }
    tell(); return status()[kind];
  })();
  return status()[kind];
}
const wait = (kind) => (jobs[kind] ? jobs[kind].finished : Promise.resolve(status()[kind]));
function stop(kind) { if (jobs[kind] && !jobs[kind].error) jobs[kind].stop.abort(); }
function remove(kind) { if (!LIST[kind]) return; stop(kind); delete jobs[kind]; fs.rmSync(dir(kind), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); tell(); }
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
// { ai: { name, state: 'none' | 'getting' | 'ready' | 'failed', percent, size, error }, ... }
function status() {
  return Object.fromEntries(Object.keys(LIST).map((k) => { const j = jobs[k], state = ready(k) ? 'ready' : j ? (j.error ? 'failed' : 'getting') : 'none'; return [k, { name: LIST[k].name, state, percent: state === 'getting' ? Math.floor((j.done / total(k)) * 100) : state === 'ready' ? 100 : 0, size: size(total(k)), error: (j && j.error) || '' }]; }));
}
module.exports = { get, stop, remove, status, ready, wait, onChange, dir, LIST, unzip, untar };
