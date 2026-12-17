const crypto = require('crypto');
const { audit } = require('../store');

const MODULES = ['power', 'display', 'audio', 'apps', 'system', 'network'];

const commands = new Map();
for (const mod of MODULES) {
  for (const cmd of require('./' + mod)) {
    if (commands.has(cmd.id)) throw new Error(`Duplicate command id ${cmd.id}`);
    commands.set(cmd.id, { params: {}, keywords: [], category: mod, ...cmd });
  }
}

// ---- Confirmation for tier 3 ---------------------------------------------
// A tier 3 command never runs on the first request. It returns a one-time
// confirmation id; the phone shows the action and only a second request
// carrying that id (within 2 minutes) actually runs it.

const pending = new Map();

function requestConfirmation(cmd, params) {
  const confirmId = crypto.randomBytes(12).toString('base64url');
  pending.set(confirmId, { id: cmd.id, params, expires: Date.now() + 120000 });
  return {
    needsConfirmation: true,
    confirmId,
    command: cmd.id,
    params,
    message: `Confirm: ${cmd.description}`,
    // Shown prominently on the confirm card, e.g. "your phone can't wake it".
    ...(cmd.warning ? { warning: cmd.warning } : {}),
    // A safer command the card can offer instead (id of another command).
    ...(cmd.alternative ? { alternative: { id: cmd.alternative, label: commands.get(cmd.alternative)?.label || cmd.alternative } } : {})
  };
}

function validate(cmd, params) {
  const clean = {};
  for (const [name, spec] of Object.entries(cmd.params)) {
    let v = params?.[name];
    if (v === undefined || v === null || v === '') {
      if (spec.required) throw new Error(`Missing "${name}" for ${cmd.id}.`);
      continue;
    }
    if (spec.type === 'integer' || spec.type === 'number') {
      v = Number(v);
      if (!Number.isFinite(v) || (spec.type === 'integer' && !Number.isInteger(v))) throw new Error(`"${name}" must be a${spec.type === 'integer' ? 'n integer' : ' number'}.`);
      if ((spec.min !== undefined && v < spec.min) || (spec.max !== undefined && v > spec.max)) throw new Error(`"${name}" must be between ${spec.min ?? '-∞'} and ${spec.max ?? '∞'}.`);
    }
    if (spec.type === 'boolean') v = v === true || v === 'true';
    if (spec.type === 'string') v = String(v).slice(0, 50 * 1024 * 1024);
    if (spec.enum && !spec.enum.includes(v)) throw new Error(`"${name}" must be one of: ${spec.enum.join(', ')}.`);
    clean[name] = v;
  }
  return clean;
}

async function run(id, params = {}, { source = 'phone', confirmId } = {}) {
  let cmd;
  if (confirmId) {
    const p = pending.get(confirmId);
    pending.delete(confirmId);
    if (!p || p.expires < Date.now()) return { ok: false, error: 'That confirmation expired. Ask again.' };
    cmd = commands.get(p.id);
    params = p.params;
  } else {
    cmd = commands.get(id);
    if (!cmd) return { ok: false, error: `Unknown command "${id}".` };
  }

  let clean;
  try { clean = validate(cmd, params); } catch (e) { return { ok: false, error: e.message }; }

  if (cmd.tier >= 3 && !confirmId) {
    audit({ source, command: cmd.id, params: summarize(clean), status: 'awaiting-confirmation' });
    return { ok: true, ...requestConfirmation(cmd, clean) };
  }

  const started = Date.now();
  try {
    const result = await cmd.handler(clean);
    audit({ source, command: cmd.id, params: summarize(clean), status: 'ok', ms: Date.now() - started });
    return { ok: true, command: cmd.id, ...result };
  } catch (e) {
    audit({ source, command: cmd.id, params: summarize(clean), status: 'error', error: e.message });
    return { ok: false, command: cmd.id, error: e.message };
  }
}

// Keep large payloads (file uploads, typed passwords) out of the log.
function summarize(params) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (k === 'data') out[k] = `[${String(v).length} chars]`;
    else if (typeof v === 'string' && v.length > 200) out[k] = v.slice(0, 200) + '…';
    else out[k] = v;
  }
  return out;
}

// ---- Export to model tool formats ----------------------------------------

function jsonSchema(cmd) {
  const properties = {};
  const required = [];
  for (const [name, spec] of Object.entries(cmd.params)) {
    properties[name] = { type: spec.type, description: spec.description || name };
    if (spec.enum) properties[name].enum = spec.enum;
    if (spec.min !== undefined) properties[name].minimum = spec.min;
    if (spec.max !== undefined) properties[name].maximum = spec.max;
    if (spec.required) required.push(name);
  }
  return { type: 'object', properties, required };
}

const visible = () => [...commands.values()].filter((c) => !c.hidden);

function anthropicTools() {
  return visible().map((c) => ({
    name: c.id,
    description: `${c.description}${c.tier >= 3 ? ' Needs confirmation on the phone.' : ''}`,
    input_schema: jsonSchema(c)
  }));
}

// Gemini rejects an object schema with no properties, so parameterless commands omit it.
function geminiTools() {
  return visible().map((c) => ({
    name: c.id,
    description: `${c.description}${c.tier >= 3 ? ' Needs confirmation on the phone.' : ''}`,
    ...(Object.keys(c.params).length ? { parameters: jsonSchema(c) } : {})
  }));
}

function ollamaTools() {
  return visible().map((c) => ({
    type: 'function',
    function: { name: c.id, description: c.description, parameters: jsonSchema(c) }
  }));
}

function catalog() {
  return visible().map((c) => ({
    id: c.id, category: c.category, tier: c.tier, description: c.description,
    params: Object.fromEntries(Object.entries(c.params).map(([k, v]) => [k, { type: v.type, required: !!v.required, description: v.description, ...(v.enum && { enum: v.enum }), ...(v.choices && { choices: v.choices }), ...(v.min !== undefined && { min: v.min }), ...(v.max !== undefined && { max: v.max }) }]))
  }));
}

module.exports = { commands, run, anthropicTools, geminiTools, ollamaTools, catalog };
