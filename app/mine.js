// Your own commands: "start work" runs open Slack, open VS Code, wait 2 seconds... Kept in your Windows user folder
// (%APPDATA%\Ground Control\commands.json), so a new version of Ground Control keeps them. GC_HOME moves it (tests).
// Each command is a name and its steps, and every step is a phrase you could say yourself, or the name of another of
// your commands. Nothing here runs anything: actions.js does that, step by step, with the usual rules.
const fs = require('fs'), path = require('path'), os = require('os');
const P = require('./parse');
const HOME = process.env.GC_HOME || (process.env.APPDATA ? path.join(process.env.APPDATA, 'Ground Control') : path.join(os.homedir(), '.ground-control'));
const FILE = path.join(HOME, 'commands.json');
const MAX_STEPS = 20, MAX_COMMANDS = 200, DEPTH = 3;
// Always yours to say, so never a name: what stops, answers and pauses.
const KEPT = /^(?:yes|yeah|yep|no|nope|ok|okay|stop|cancel|cancel that|undo|repeat|next|back|help|start listening|stop listening|run all|add that|add it|save|save it|save command|done|i m done|that s it|finished|discard command|cancel command|show my commands|my commands)$/;

// How a name is compared: small letters, no punctuation, no "please".
const norm = (s) => String(s || '').toLowerCase().replace(/[“”"'’.,!?;:]/g, ' ').replace(/^\s*(?:please|ok(?:ay)?|hey)\s+/, '').replace(/\s+(?:please|now)\s*$/, '').replace(/\s+/g, ' ').trim();

let list = null;
function load() {
  if (list) return list;
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); list = (Array.isArray(j.commands) ? j.commands : []).filter((c) => c && typeof c.name === 'string' && Array.isArray(c.steps)).map((c) => ({ name: String(c.name).slice(0, 60), steps: c.steps.map((s) => String(s).slice(0, 300)).slice(0, MAX_STEPS) })); }
  catch { list = []; }
  return list;
}
function write() {
  fs.mkdirSync(HOME, { recursive: true });
  const tmp = FILE + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ version: 1, commands: list }, null, 2)); fs.renameSync(tmp, FILE); // never half a file
}
const all = () => load().map((c) => ({ name: c.name, steps: [...c.steps] }));
const find = (said) => { const k = norm(said); return k ? load().find((c) => norm(c.name) === k) || null : null; };

// A name that already means a built-in command can't be used, so "open Notepad", "mute" and "scroll down" always
// work as they do. A loose match on a name ("start work" could be "start the app called work") is fine: your command
// wins for that exact phrase.
const VERBS = /^(?:open|close|click|tap|double|right|type|write|press|hit|hold|go|switch|search|google|find|scroll|select|play|pause|show|hide|turn|set|move|drag|fill|choose|tick|check|uncheck|launch|run|stop|cancel|mute|unmute|volume|copy|paste|save|undo|redo|new|delete|zoom|snap|minimi[sz]e|maximi[sz]e|restore|skip|seek)\b/;
function taken(k) {
  if (P.correction(k)) return true;
  const c = P.parse(k); if (!c) return false;
  const loose = c.length === 1 && (c[0].name || c[0].target) && !VERBS.test(k);
  return !loose;
}
// Why a name can't be used, or null.
function badName(name, was) {
  const k = norm(name);
  if (!k) return 'Give it a name to say';
  if (k.length > 60) return 'Keep the name under 60 letters';
  if (/^\d+$/.test(k) || /^(?:one|two|three|four|five|six|seven|eight|nine|ten)$/.test(k)) return 'Numbers are for clicking, so pick a word';
  if (KEPT.test(k)) return `“${k}” is kept for Ground Control itself`;
  if (taken(k)) return `“${k}” already does something, so pick another name`;
  if (/^(?:when|whenever) i say\b|^(?:delete|remove|forget) (?:the )?command\b/.test(k)) return 'That is how you make and delete commands, so pick another name';
  const other = find(k); if (other && norm(other.name) !== norm(was || '')) return `You already have “${other.name}”`;
  return null;
}
// Whether a step will be understood: a phrase Ground Control knows, or the name of one of your commands.
function checkStep(step, self) {
  const s = String(step || '').trim(); if (!s) return { ok: false, why: 'Empty step' };
  const own = find(s); if (own) return norm(own.name) === norm(self || '') ? { ok: false, why: 'A command can’t run itself' } : { ok: true, own: own.name };
  return P.parse(s) ? { ok: true } : { ok: false, why: 'Not a command Ground Control knows' };
}
// Would running "name" end up running itself again (through other commands)?
function loops(name, steps) {
  const seen = new Set([norm(name)]);
  const walk = (ss, d) => { if (d > DEPTH) return true; for (const s of ss) { const c = find(s); if (!c) continue; if (seen.has(norm(c.name))) return true; seen.add(norm(c.name)); if (walk(c.steps, d + 1)) return true; seen.delete(norm(c.name)); } return false; };
  return walk(steps, 1);
}
// Everything wrong with a command before it is saved: { ok, name, steps: [{ ok, why }] }
function check({ name, steps, was }) {
  steps = [].concat(steps || []).map((s) => String(s || '').trim()).filter(Boolean);
  const out = { name: badName(name, was), steps: steps.map((s) => checkStep(s, name)), many: steps.length > MAX_STEPS ? `Up to ${MAX_STEPS} steps` : null, none: steps.length ? null : 'Add a step first' };
  out.loop = !out.name && loops(name, steps) ? 'One of its steps runs this command again' : null;
  out.ok = !out.name && !out.many && !out.none && !out.loop && out.steps.every((s) => s.ok);
  return out;
}
// was: the name it had before (when editing). Returns check()'s answer, saved when ok.
function save({ name, steps, was }) {
  const c = check({ name, steps, was }); if (!c.ok) return c;
  load(); const clean = { name: String(name).trim().replace(/\s+/g, ' ').slice(0, 60), steps: [].concat(steps).map((s) => String(s).trim()).filter(Boolean) };
  const i = was ? list.findIndex((x) => norm(x.name) === norm(was)) : -1;
  if (i >= 0) list[i] = clean; else { if (list.length >= MAX_COMMANDS) return { ...c, ok: false, name: `Up to ${MAX_COMMANDS} commands` }; list.push(clean); }
  write(); return { ...c, saved: clean.name };
}
function remove(name) { load(); const k = norm(name), i = list.findIndex((c) => norm(c.name) === k); if (i < 0) return null; const [c] = list.splice(i, 1); write(); return c.name; }
function removeAll() { load(); const n = list.length; list = []; write(); return n; }

// "when I say start work, open Slack and open VS Code" -> { name, steps }. Speech often has no comma, so the name is
// the shortest start whose rest is a set of commands Ground Control knows.
function teach(text) {
  const m = String(text || '').trim().match(/^(?:when(?:ever)?|if) i say\s+(.+)$/i); if (!m) return null;
  const body = m[1].replace(/[.!?]+$/, '');
  const q = body.match(/^["“']([^"”']+)["”']\s*[,:]?\s*(?:(?:then|you|do|please)\s+)*(.+)$/i) || body.match(/^([^,:]+)[,:]\s*(?:(?:then|you|do|please)\s+)*(.+)$/i);
  const tries = q ? [[q[1], q[2]]] : [];
  const w = body.split(/\s+/); for (let k = 1; k < Math.min(w.length, 8); k++) tries.push([w.slice(0, k).join(' '), w.slice(k).join(' ').replace(/^(?:(?:then|you|do|please)\s+)+/i, '')]);
  for (const [name, rest] of tries) {
    if (!rest || !P.parse(rest)) continue;
    const steps = P.split(rest).map((s) => s.trim()).filter(Boolean);
    if (steps.length && steps.every((s) => P.parse(s) || find(s))) return { name: name.trim(), steps };
  }
  // No steps in it: all of it is the name. A very long one was probably steps that weren't understood.
  const whole = body.replace(/\s+(?:please|now)$/i, '');
  return { name: (q ? q[1] : whole.split(/\s+/).length <= 6 ? whole : w.slice(0, 2).join(' ')).trim(), steps: [] };
}
module.exports = { FILE, MAX_STEPS, norm, all, find, check, save, remove, removeAll, teach, badName, checkStep, reload: () => { list = null; } };
