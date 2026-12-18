// Draws the Ground Control logo as the window and taskbar icon, with no packages: the same shapes as the logo
// at the top of the window (app/page.html), drawn at each size Windows asks for and packed into one .ico.
//
//   node packaging/icons.js           writes app/ui/icon.ico and docs/icon.png
//   node packaging/icons.js --check   fails if those files don't match this script (the tests run it)
//
// The logo, on a 32 x 32 grid: a black tile with rounded corners, three white bars with round ends and an orange dot.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const TILE = [0x0b, 0x0b, 0x0c], BAR = [0xff, 0xff, 0xff], DOT = [0xff, 0x5b, 0x14];
const BARS = [[9, 13, 19], [13, 9.5, 22.5], [17, 12, 20]], BAR_W = 2.4, DOTC = [22.5, 16, 2.1], RADIUS = 8;
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

function draw(size) {
  const u = size / 32;
  // Small icons: bars at least one whole pixel wide and centred on pixels, so they stay sharp in the taskbar.
  const w = Math.max(1, Math.round(BAR_W * u)), snap = (x) => (w % 2 ? Math.floor(x) + 0.5 : Math.round(x));
  const bars = BARS.map(([x, y1, y2]) => [size < 64 ? snap(x * u) : x * u, y1 * u, y2 * u]);
  const bw = size < 64 ? w : BAR_W * u, dot = [DOTC[0] * u, DOTC[1] * u, Math.max(DOTC[2] * u, 0.9)], r = RADIUS * u;
  const inTile = (x, y) => { const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; };
  const inBar = (x, y) => bars.some(([bx, y1, y2]) => { const cy = Math.min(Math.max(y, y1), y2); return (x - bx) ** 2 + (y - cy) ** 2 <= (bw / 2) ** 2; });
  const inDot = (x, y) => (x - dot[0]) ** 2 + (y - dot[1]) ** 2 <= dot[2] ** 2;
  const N = 8, px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0, c = [0, 0, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const sx = x + (i + 0.5) / N, sy = y + (j + 0.5) / N; if (!inTile(sx, sy)) continue;
      const col = inBar(sx, sy) ? BAR : inDot(sx, sy) ? DOT : TILE; a++; for (let k = 0; k < 3; k++) c[k] += col[k];
    }
    const o = (y * size + x) * 4;
    if (a) for (let k = 0; k < 3; k++) px[o + k] = Math.round(c[k] / a);
    px[o + 3] = Math.round((a / (N * N)) * 255);
  }
  return png(size, px);
}

function png(size, rgba) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1)); for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// An .ico with one PNG per size (Windows Vista and later, Chrome and Edge all read these).
function ico(images) {
  const dir = Buffer.alloc(6 + 16 * images.length); dir.writeUInt16LE(1, 2); dir.writeUInt16LE(images.length, 4);
  let at = dir.length;
  images.forEach(([size, data], i) => { const e = 6 + 16 * i; dir[e] = size % 256; dir[e + 1] = size % 256; dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6); dir.writeUInt32LE(data.length, e + 8); dir.writeUInt32LE(at, e + 12); at += data.length; });
  return Buffer.concat([dir, ...images.map(([, d]) => d)]);
}

const out = { 'app/ui/icon.ico': ico(SIZES.map((s) => [s, draw(s)])), 'docs/icon.png': draw(256) };
if (process.argv.includes('--check')) {
  const stale = Object.keys(out).filter((f) => !fs.existsSync(path.join(ROOT, f)) || !fs.readFileSync(path.join(ROOT, f)).equals(out[f]));
  if (stale.length) { console.error(`Out of date, run node packaging/icons.js: ${stale.join(', ')}`); process.exit(1); }
  console.log('Icons are up to date.');
} else for (const [f, b] of Object.entries(out)) { fs.writeFileSync(path.join(ROOT, f), b); console.log(`Wrote ${f} (${b.length} bytes)`); }
