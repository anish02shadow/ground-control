// Finds icons in the screen picture and names them (gear, trash, play...). Runs on this laptop only.
// 1. Where: a ready-made YOLO (OmniParser's icon detector, ONNX) marks every icon-like spot. Not trained by us.
// 2. What: code compares each spot's outline with ~12,000 icons from open icon sets (model/shapes.bin).
// NOTE: model/detector.onnx is AGPL-3.0. Fine for this test; decide before shipping it in a product.
const fs = require('fs'), path = require('path');
const { CLASSES } = require('./icons');
const DIR = path.join(__dirname, 'model'), WIDE = Number(process.env.VOICE_DETECT_WIDTH) || 1920;
let session = null, ort = null, loading = null, shapes = null;
function loadShapes() { const b = fs.readFileSync(path.join(DIR, 'shapes.bin')), n = b.readUInt32LE(0), N = b.readUInt32LE(4), cls = b.subarray(8, 8 + n), raw = b.subarray(8 + n), v = new Float32Array(raw.length); for (let i = 0; i < n; i++) unit(raw.subarray(i * N * N, (i + 1) * N * N), v.subarray(i * N * N, (i + 1) * N * N), N); const s8 = new Float32Array(n * 64); for (let i = 0; i < n; i++) small(v.subarray(i * N * N, (i + 1) * N * N), N, s8.subarray(i * 64, (i + 1) * 64)); return { n, N, cls, v, s8 }; }
function unit(src, out, N) { // a light blur, so a pixel off doesn't matter, then length 1
  let s = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let t = 0, k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= N || xx >= N) continue; const w = dx || dy ? 1 : 2; t += src[yy * N + xx] * w; k += w; } out[y * N + x] = t / k; s += t / k; }
  const m = s / (N * N); let q = 0; for (let i = 0; i < N * N; i++) { out[i] -= m; q += out[i] * out[i]; } q = Math.sqrt(q) || 1; for (let i = 0; i < N * N; i++) out[i] /= q;
}
function load() { return (loading ||= (async () => { try { if (!fs.existsSync(path.join(DIR, 'detector.onnx'))) return false; ort = require('onnxruntime-node'); shapes = loadShapes(); session = await ort.InferenceSession.create(path.join(DIR, 'detector.onnx'), { graphOptimizationLevel: 'all', intraOpNumThreads: Math.max(2, Math.min(6, require('os').cpus().length >> 1)) }); return true; } catch (e) { console.error('Icon detector is off:', e.message); return false; } })()); }
const iou = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; const o = w * h; return o / (a.w * a.h + b.w * b.h - o); };

// The icon's outline: whatever differs from the colour behind it, cropped tight and scaled to 24x24.
function outline(px, W, H, r, inset) {
  const x0 = Math.max(0, Math.round(r.x + r.w * inset)), y0 = Math.max(0, Math.round(r.y + r.h * inset)), x1 = Math.min(W, Math.round(r.x + r.w * (1 - inset))), y1 = Math.min(H, Math.round(r.y + r.h * (1 - inset))), w = x1 - x0, h = y1 - y0; if (w < 6 || h < 6) return null;
  const hist = new Map(); const at = (x, y) => (y * W + x) * 4; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const edge = Math.min(x - x0, y - y0, x1 - 1 - x, y1 - 1 - y); if (edge > Math.max(1, Math.min(w, h) * 0.12)) continue; const i = at(x, y), k = (px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4); const e = hist.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += px[i]; e[2] += px[i + 1]; e[3] += px[i + 2]; hist.set(k, e); }
  const bg = [...hist.values()].sort((a, b) => b[0] - a[0])[0]; const B = [bg[1] / bg[0], bg[2] / bg[0], bg[3] / bg[0]]; const d = new Float32Array(w * h); let max = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at(x + x0, y + y0); const v = Math.max(Math.abs(px[i] - B[0]), Math.abs(px[i + 1] - B[1]), Math.abs(px[i + 2] - B[2])); d[y * w + x] = v; if (v > max) max = v; } if (max < 28) return null;
  let l = w, t = h, rr = -1, b = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x] > max * 0.3) { if (x < l) l = x; if (x > rr) rr = x; if (y < t) t = y; if (y > b) b = y; } const cw = rr - l + 1, ch = b - t + 1; if (cw < 3 || ch < 3) return null;
  const N = shapes.N, s = (N - 2) / Math.max(cw, ch), tw = Math.max(1, Math.round(cw * s)), th = Math.max(1, Math.round(ch * s)), ox = (N - tw) >> 1, oy = (N - th) >> 1, o = new Float32Array(N * N);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const ax = l + (x * cw) / tw, bx = l + ((x + 1) * cw) / tw, ay = t + (y * ch) / th, by = t + ((y + 1) * ch) / th; let q = 0, n = 0; for (let k = 0; k < 9; k++) { const sx = Math.min(w - 1, Math.floor(ax + ((bx - ax) * ((k % 3) + 0.5)) / 3)), sy = Math.min(h - 1, Math.floor(ay + ((by - ay) * (((k / 3) | 0) + 0.5)) / 3)); q += d[sy * w + sx]; n++; } o[(y + oy) * N + x + ox] = Math.min(255, (q / n / max) * 255); }
  const v = new Float32Array(N * N); unit(o, v, N); return { v, box: { x: x0 + l, y: y0 + t, w: cw, h: ch } };
}
const small = (v, N, out) => { const k = N / 8; let q = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let t = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) t += v[(y * k + j) * N + x * k + i]; out[y * 8 + x] = t; q += t * t; } q = Math.sqrt(q) || 1; for (let i = 0; i < 64; i++) out[i] /= q; return out; };
function nameOf(v) { // the closest known icons: a rough 8x8 pass over all of them, then a close look at the best 250
  const { n, N, cls, v: all, s8 } = shapes, L = N * N, q = small(v, N, new Float32Array(64)), rough = new Float32Array(n); for (let i = 0, k = 0; i < n; i++) { let t = 0; for (let j = 0; j < 64; j++, k++) t += q[j] * s8[k]; rough[i] = t; }
  const cut = Float32Array.from(rough).sort()[n - 250], top = new Map(); for (let i = 0; i < n; i++) { if (rough[i] < cut) continue; let t = 0; for (let j = 0, k = i * L; j < L; j++, k++) t += v[j] * all[k]; if (t > (top.get(cls[i]) || 0)) top.set(cls[i], t); }
  const r = [...top].map(([c, sim]) => ({ cls: CLASSES[c], sim })).sort((a, b) => b.sim - a.sim); return { cls: r[0].cls, sim: r[0].sim, all: r.filter((x) => x.sim > r[0].sim - 0.025 && x.cls !== 'icon').map((x) => x.cls) }; // look-alikes keep every meaning ("menu" and "list")
}
// img: { file (raw BGRA), x, y, w, h } as written by the helper's "see". -> [{ cls, conf, x, y, w, h }]
async function icons(img, also = [], min = Number(process.env.VOICE_DETECT_MIN) || 0.05) {
  if (!(await load())) return []; const px = fs.readFileSync(img.file), k = Math.min(1, WIDE / img.w), W = Math.round(img.w * k), H = Math.round(img.h * k), pw = Math.ceil(W / 32) * 32, ph = Math.ceil(H / 32) * 32, t = new Float32Array(3 * pw * ph).fill(0.447);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r, g, b; if (k === 1) { const i = (y * img.w + x) * 4; b = px[i]; g = px[i + 1]; r = px[i + 2]; } else { const sx = x / k, sy = y / k, xa = sx | 0, ya = sy | 0, xb = Math.min(img.w - 1, xa + 1), yb = Math.min(img.h - 1, ya + 1), i = (ya * img.w + xa) * 4, j = (ya * img.w + xb) * 4, p = (yb * img.w + xa) * 4, q = (yb * img.w + xb) * 4; b = (px[i] + px[j] + px[p] + px[q]) / 4; g = (px[i + 1] + px[j + 1] + px[p + 1] + px[q + 1]) / 4; r = (px[i + 2] + px[j + 2] + px[p + 2] + px[q + 2]) / 4; } const o = y * pw + x; t[o] = r / 255; t[o + pw * ph] = g / 255; t[o + 2 * pw * ph] = b / 255; }
  const out = Object.values(await session.run({ images: new ort.Tensor('float32', t, [1, 3, ph, pw]) }))[0], d = out.data, n = out.dims[2], raw = []; for (let i = 0; i < n; i++) if (d[4 * n + i] >= min) raw.push({ conf: d[4 * n + i], x: (d[i] - d[2 * n + i] / 2) / k, y: (d[n + i] - d[3 * n + i] / 2) / k, w: d[2 * n + i] / k, h: d[3 * n + i] / k });
  const keep = []; for (const e of raw.sort((a, b) => b.conf - a.conf)) if (e.w < img.w * 0.3 && !keep.some((q) => iou(q, e) > 0.45)) keep.push(e);
  for (const b of also) { const e = { conf: 0.9, x: b.x - img.x, y: b.y - img.y, w: b.w, h: b.h }; if (e.x >= 0 && e.y >= 0 && e.x + e.w <= img.w && e.y + e.h <= img.h && !keep.some((q) => iou(q, e) > 0.7)) keep.push(e); } // buttons the tree knows but has no name for
  const res = [];
  for (const e of keep) { // only icon-shaped spots get a name; long ones are buttons with text, which OCR reads
    const ratio = e.w / e.h; if (ratio > 3.2 || ratio < 0.2 || Math.max(e.w, e.h) > 130) continue; let top = null; for (const inset of [0, 0.14, 0.26]) { const o = outline(px, img.w, img.h, e, inset); if (!o) continue; const m = nameOf(o.v); if (!top || m.sim > top.sim + 0.015) top = { ...m, box: o.box }; }
    const sure = top && top.sim > 0.8 && top.all.length > 0; res.push({ cls: sure ? top.all[0] : 'icon', names: sure ? top.all : [], conf: sure ? Math.min(0.99, top.sim) : e.conf * 0.5, sim: top ? top.sim : 0, guess: top && top.cls, x: Math.round(e.x + img.x), y: Math.round(e.y + img.y), w: Math.round(e.w), h: Math.round(e.h) });
  } return res;
}
module.exports = { load, icons };
