// Small helpers shared by command modules. No Windows-only code here, so
// everything in this file is testable on any OS.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HOME = os.homedir();
const DATA_DIR = path.join(__dirname, '..', 'data');

// Every file path is resolved inside the home folder. "Downloads",
// "Desktop/report.pdf", "~/x" and absolute paths under home are accepted;
// anything that escapes home is refused.
function resolveHome(p, home = HOME) {
  const raw = String(p ?? '').trim().replace(/^~[\\/]?/, '');
  const full = path.resolve(home, raw || '.');
  const rel = path.relative(home, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Only files inside your user folder are allowed.');
  return full;
}

const human = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';
const rel = (full, home = HOME) => path.relative(home, full) || '.';
const clamp = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

// Run a program without a shell. Arguments are passed as an array, so they
// are never interpreted by cmd.exe or PowerShell.
function exec(file, args = [], { cwd, timeout = 60000, maxBuffer = 10 * 1024 * 1024, env } = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd, timeout, maxBuffer, windowsHide: true, env: env ? { ...process.env, ...env } : undefined }, (err, stdout, stderr) => {
      const out = String(stdout).trim(), errOut = String(stderr).trim();
      if (err) {
        const e = new Error(errOut.split('\n').slice(-3).join('\n') || out.split('\n').slice(-3).join('\n') || err.message);
        e.stdout = out; e.stderr = errOut; e.code = err.code;
        return reject(e);
      }
      resolve(out);
    });
  });
}

// Folders nobody searches on purpose; skipping them keeps walks fast.
const SKIP = new Set(['node_modules', '.git', 'AppData', '$Recycle.Bin', '.gradle', '.m2', '.cache', '__pycache__', '.venv', 'venv']);

// Depth-first walk under a folder. Yields { full, name, size, mtime } for files.
function* walk(dir, { maxFiles = 50000, maxDepth = 12 } = {}) {
  let seen = 0;
  const stack = [[dir, 0]];
  while (stack.length) {
    const [d, depth] = stack.pop();
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < maxDepth) stack.push([full, depth + 1]); continue; }
      if (!e.isFile()) continue;
      let st; try { st = fs.statSync(full); } catch { continue; }
      yield { full, name: e.name, size: st.size, mtime: st.mtimeMs };
      if (++seen >= maxFiles) return;
    }
  }
}

function hashFile(full) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(full).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

// Tiny JSON file store under data/, for reminders, snippets and similar.
function jsonStore(name, fallback) {
  const file = path.join(DATA_DIR, name);
  return {
    file,
    load() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return structuredClone(fallback); } },
    save(v) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(v, null, 2)); }
  };
}

// Parses "in 20 minutes" style inputs: a minutes number, or a clock time
// "HH:MM" (24h or with am/pm) meaning the next occurrence of that time.
function parseWhen({ minutes, at }, now = new Date()) {
  if (at) {
    const m = String(at).trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
    if (!m) throw new Error('Give the time like "14:30" or "2:30pm".');
    let h = Number(m[1]); const min = Number(m[2] || 0);
    if (m[3] === 'pm' && h < 12) h += 12;
    if (m[3] === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) throw new Error('That is not a valid time.');
    const t = new Date(now); t.setHours(h, min, 0, 0);
    if (t <= now) t.setDate(t.getDate() + 1);
    return t.getTime();
  }
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0 || n > 7 * 24 * 60) throw new Error('Give a delay between 1 minute and 7 days, or a time like "14:30".');
  return now.getTime() + n * 60000;
}

module.exports = { HOME, DATA_DIR, resolveHome, human, rel, clamp, exec, walk, hashFile, jsonStore, parseWhen };
