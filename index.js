// Headless package API. Ground Control's own window remains available through npm start.
function create({ onCommand = () => null, onActivity = () => {} } = {}) {
  const actions = require('./app/actions');
  const progress = new Map();
  let started = false, closed = false, previous, probeBusy = false, serial = 0;
  actions.setActivity((cmd, args) => {
    if (cmd === 'click') onActivity(cmd, args.slice(0, 2));
    else if (cmd === 'drag' || cmd === 'type' || cmd === 'wheel') onActivity(cmd, []);
    else if (cmd === 'mouse' && args[0] === 'down') onActivity(cmd, ['down']);
  });
  const start = async () => {
    if (started || closed) throw new Error('Ground Control package already started or closed');
    started = true; previous = process.env.NOODLE_EMBEDDED; process.env.NOODLE_EMBEDDED = '1';
    await actions.init(); return actions.installed(); // no HTTP server or browser window
  };
  // how: { direct: true } when the words were certainly meant for the computer (typed, or said with the talk key or a name).
  // Only the AI helper looks at it, and only when no rule understood them.
  const submit = (heard, how) => {
    for (const raw of [].concat(heard || []).slice(0, 5)) {
      const text = String(raw || '').trim(), r = onCommand(text);
      if (r) { const n = --serial; return { n, text, waiting: 0, done: Promise.resolve({ n, matched: true, id: r.id, text, ok: true, message: r.say, ms: 0 }) }; }
    }
    return actions.submit(heard, null, how);
  };
  const run = (text, how) => submit(text, how).done;
  const find = async (names) => {
    const view = new actions.View(), els = await view.ui();
    for (const re of names) {
      const hit = els.find((e) => (e.kind === 'front' || e.kind === 'popup') && /^(Button|Hyperlink|MenuItem|Text|SplitButton)$/.test(e.type) && re.test(e.name.trim()));
      if (hit) return hit.name.trim();
    }
    return null;
  };
  const probe = (win) => progress.get(String(win.id)) || null;
  const refreshProbe = async (watches) => {
    if (probeBusy || !watches || !watches.length) { if (!watches || !watches.length) progress.clear(); return; }
    probeBusy = true;
    try {
      const view = new actions.View(), els = await view.ui(), front = view.front;
      if (!front || !watches.some((w) => String(w.id) === String(front.id))) return;
      const bar = els.find((e) => e.kind === 'front' && e.type === 'ProgressBar');
      if (!bar) { progress.delete(String(front.id)); return; }
      const row = (await actions.ask('range', bar.id)).find((r) => r[0] === 'range');
      const [value, min, max] = row ? row.slice(1, 4).map(Number) : [];
      if (Number.isFinite(value) && max > min) {
        const percent = Math.max(0, Math.min(100, (value - min) / (max - min) * 100));
        progress.set(String(front.id), { busy: percent < 100, percent });
      }
    } finally { probeBusy = false; }
  };
  const close = () => {
    if (closed) return; closed = true;
    actions.setActivity(null); if (started) {
      actions.stop();
      if (previous === undefined) delete process.env.NOODLE_EMBEDDED; else process.env.NOODLE_EMBEDDED = previous;
    }
  };
  return { start, close, submit, run, find, probe, refreshProbe, onKey: actions.onKey,
    pushToTalk: actions.pushToTalk, onQueue: actions.onQueue, lineUp: actions.lineUp,
    dropOne: actions.dropOne, front: actions.front, runSteps: actions.runSteps, commands: actions.mine };
}

async function listInstalled() {
  const actions = require('./app/actions');
  try { await actions.init(); return actions.installed(); } finally { actions.stop(); }
}
const speechSource = () => require('fs').readFileSync(require.resolve('./app/listen.js'), 'utf8');
const createSpeech = (options) => require('./app/listen').create(options);
const listen = (options) => require('./app/native-speech').create(options);
const listInputs = () => require('./app/native-speech').listInputs();
const listenWhisper = (options) => require('./app/whisper').create(options);
const whisperAvailable = () => require('./app/whisper').available();
const listenWhisperCpp = (options) => require('./app/whisper').create({ ...options, backend: 'cpp' });
const whisperCppAvailable = () => require('./app/whisper').cppAvailable();
const listenParakeet = (options) => require('./app/whisper').create({ ...options, backend: 'parakeet' });
const parakeetAvailable = () => require('./app/whisper').parakeetAvailable();
// The optional downloads: 'ai' (the AI helper) and 'speech' (Parakeet). Nothing is downloaded until get() is called.
const extras = {
  status: () => require('./app/extras').status(), get: (kind) => require('./app/extras').get(kind), stop: (kind) => require('./app/extras').stop(kind),
  remove: async (kind) => (kind === 'ai' ? require('./app/brain').remove() : require('./app/extras').remove(kind)), onChange: (f) => require('./app/extras').onChange(f),
};
// The AI helper: off until use(true), and that does nothing unless it is downloaded.
const ai = { status: () => require('./app/brain').status(), use: (on) => require('./app/brain').use(on), onChange: (f) => require('./app/brain').onChange(f) };
const mediaSessions = async () => (await require('./app/helper').ask('media-sessions'))
  .filter((r) => r[0] === 'session').map((r) => ({ app: r[1], status: r[2] }));
module.exports = { create, listInstalled, speechSource, createSpeech, listen, listenWhisper, whisperAvailable, listenWhisperCpp, whisperCppAvailable, listenParakeet, parakeetAvailable, extras, ai, listInputs, mediaSessions, takesAudio: true, apiVersion: 2 };
