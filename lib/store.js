const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// LA_DATA_DIR lets tests (or a second profile) use a separate folder.
const DATA_DIR = process.env.LA_DATA_DIR || path.join(__dirname, '..', 'data');
const DEVICES_FILE = path.join(DATA_DIR, 'devices.json');
const LOG_FILE = path.join(DATA_DIR, 'audit.log');
const LOG_MAX_BYTES = 5 * 1024 * 1024; // then rotated to audit.1.log (one old file kept)

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DEVICES_FILE)) fs.writeFileSync(DEVICES_FILE, '[]');
if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, '');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Write to a temp file and rename, so a crash mid-write never leaves half a file.
function writeAtomic(file, text, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

// ---- Pairing -------------------------------------------------------------
// The phone gets a long random token once, keeps it in its own storage, and
// presents it on every connection. Only a SHA-256 hash is stored here, so a
// copy of devices.json cannot be used to impersonate the phone.

const pendingCodes = new Map(); // code -> { expiresAt, deviceId }
const MAX_PENDING_CODES = 3;

function loadDevices() {
  try { return JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8')); } catch { return []; }
}
function saveDevices(list) {
  writeAtomic(DEVICES_FILE, JSON.stringify(list, null, 2));
}

// opts.deviceId: a reconnect code for an already paired phone (used when the
// laptop's address changes): redeeming it gives that phone a new token and
// keeps its name and history. Lasts opts.ttlMs (default 5 minutes).
function createPairingCode({ deviceId, ttlMs } = {}) {
  const now = Date.now();
  for (const [c, p] of pendingCodes) if (now > p.expiresAt) pendingCodes.delete(c);
  // Only the newest few new-device codes stay valid, so old QR codes left on screen die.
  const fresh = [...pendingCodes].filter(([, p]) => !p.deviceId);
  if (!deviceId && fresh.length >= MAX_PENDING_CODES) pendingCodes.delete(fresh[0][0]);
  const code = crypto.randomBytes(9).toString('base64url'); // 12 chars, 72 bits
  const expiresAt = now + Math.min(ttlMs || 5 * 60 * 1000, 14 * 24 * 3600 * 1000);
  if (deviceId) {
    // Kept on disk (hashed), so it survives agent restarts while the phone is away.
    if (!updateDevice(deviceId, (d) => { d.reconnect = { hash: sha(code), expiresAt }; })) return null;
  } else {
    pendingCodes.set(code, { expiresAt, deviceId: null });
  }
  return { code, expiresAt };
}

const cleanLabel = (label) => String(label || 'Phone').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) || 'Phone';

function redeemPairingCode(code, label) {
  code = String(code || '');
  const token = crypto.randomBytes(32).toString('base64url');
  const list = loadDevices();
  const h = sha(code);
  const existing = code && list.find((d) => d.reconnect && d.reconnect.hash === h && Date.now() <= d.reconnect.expiresAt);
  const p = existing ? null : pendingCodes.get(code);
  if (!existing && (!p || Date.now() > p.expiresAt)) return null;
  pendingCodes.delete(code); // single use
  if (existing) {
    delete existing.reconnect; // single use
    existing.tokenHash = sha(token);
    delete existing.push; // the new address needs a new push subscription
    saveDevices(list);
    return { token, deviceId: existing.id, label: existing.label, reconnected: true };
  }
  const device = {
    id: crypto.randomUUID(),
    label: cleanLabel(label),
    tokenHash: sha(token),
    pairedAt: new Date().toISOString(),
    lastSeen: null
  };
  list.push(device);
  saveDevices(list);
  return { token, deviceId: device.id, label: device.label };
}

function authenticate(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const hash = Buffer.from(sha(token));
  const list = loadDevices();
  const device = list.find((d) => d.tokenHash.length === hash.length && crypto.timingSafeEqual(Buffer.from(d.tokenHash), hash));
  if (!device) return null;
  device.lastSeen = new Date().toISOString();
  saveDevices(list);
  return { id: device.id, label: device.label };
}

function updateDevice(id, fn) {
  const list = loadDevices();
  const d = list.find((x) => x.id === id);
  if (!d) return false;
  fn(d);
  saveDevices(list);
  return true;
}

const publicDevice = ({ tokenHash, push, reconnect, ...rest }) => ({ ...rest, push: !!push });

function listDevices() {
  return loadDevices().map(publicDevice);
}

function getDevice(id) {
  const d = loadDevices().find((x) => x.id === id);
  return d ? publicDevice(d) : null;
}

const renameDevice = (id, label) => updateDevice(id, (d) => { d.label = cleanLabel(label); });

// Web push subscription for a device ({ endpoint, keys: { p256dh, auth } }), or null to remove.
const setPushSubscription = (id, sub) => updateDevice(id, (d) => { if (sub) d.push = sub; else delete d.push; });

function pushTargets() {
  return loadDevices().filter((d) => d.push).map((d) => ({ id: d.id, label: d.label, subscription: d.push }));
}

function revokeDevice(id) {
  saveDevices(loadDevices().filter((d) => d.id !== id));
}

function revokeAll() {
  saveDevices([]);
}

// ---- Secrets kept on the laptop (VAPID keys and the like) -----------------

function secret(name, create) {
  const file = path.join(DATA_DIR, `${name}.json`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const value = create();
  writeAtomic(file, JSON.stringify(value, null, 2), 0o600);
  return value;
}

// ---- Audit log -------------------------------------------------------------
// One JSON object per line. Rotates at 5 MB, keeping one previous file.

function audit(entry) {
  if (process.env.NOODLE_EMBEDDED) entry = { source: entry.source, command: entry.command, status: entry.status, ms: entry.ms };
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n';
  try {
    if (fs.statSync(LOG_FILE).size + line.length > LOG_MAX_BYTES) fs.renameSync(LOG_FILE, path.join(DATA_DIR, 'audit.1.log'));
  } catch {}
  fs.appendFileSync(LOG_FILE, line);
}

// Newest first. Filters: source, status, command, device (all exact match),
// since (ISO time or ms), limit (default 100, max 1000).
function recentAudit(filter = {}) {
  if (typeof filter === 'number') filter = { limit: filter };
  const limit = Math.min(Math.max(Number(filter.limit) || 100, 1), 1000);
  const since = filter.since ? new Date(isNaN(filter.since) ? filter.since : Number(filter.since)).getTime() : 0;
  const keys = ['source', 'status', 'command', 'device'].filter((k) => filter[k]);
  const lines = fs.readFileSync(LOG_FILE, 'utf8').split('\n');
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    if (!lines[i]) continue;
    let e; try { e = JSON.parse(lines[i]); } catch { continue; }
    if (since && new Date(e.at).getTime() < since) break;
    if (keys.every((k) => e[k] === filter[k])) out.push(e);
  }
  return out;
}

module.exports = {
  DATA_DIR,
  createPairingCode, redeemPairingCode, authenticate,
  listDevices, getDevice, renameDevice, setPushSubscription, pushTargets, revokeDevice, revokeAll,
  secret, audit, recentAudit
};
