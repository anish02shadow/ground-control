// node app/test-smart.js : the optional AI helper with a pretend model and a pretend screen. Nothing is downloaded, started,
// clicked or typed for real. How good the real model is, app/try-ai.js measures.
const helper = require('./helper'); helper.ask = async () => [];
const smart = require('./smart'), brain = require('./brain'), extras = require('./extras'), A = require('./actions'), { comboToVks } = require('../lib/win');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), zlib = require('zlib');
let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };
const K = (combo) => `keys ${comboToVks(combo).join(',')} x1`;

// A window with some things in it. did lists what was pressed, clicked or typed; move() is the person changing the screen.
function scene(els, { proc = 'chrome', title = 'Shop - Google Chrome', typing = false, focusName = '' } = {}) {
  const did = [], pics = []; let list = els.concat(Array.from({ length: 14 }, (_, i) => ({ type: 'Hyperlink', name: `Story ${i + 1}`, x: 900, y: 140 + i * 40, w: 300, h: 30 }))), box = [0, 0, 1280, 800];
  const ask = async (op, ...a) => {
    if (op === 'target') return [['window', '1', proc, title, ...box, '1', 5, 5].map(String)];
    if (op === 'scan') return a[0] === 'hidden' ? [] : [['win', '0', '1', 'front', proc, title, ...box].map(String), ...list.map((e, i) => ['el', i, '0', e.type, e.x, e.y, e.w, e.h, e.x + e.w / 2, e.y + e.h / 2, 'e' + (e.flags || ''), e.name, '', ''].map(String))];
    if (op === 'focused') return [['focused', typing ? 'Edit' : 'Document', typing ? '1' : '0', focusName]];
    if (op === 'see') return [['img', 'pretend.raw', '0', '0', '1280', '800']];
    if (op === 'marks') { if (a[0]) pics.push(a[0]); return []; }
    if (op === 'type') { did.push(`type ${Buffer.from(a[0], 'base64').toString('utf8')}`); return []; }
    if (op === 'click') { const e = [...list].reverse().find((x) => +a[0] >= x.x && +a[0] < x.x + x.w && +a[1] >= x.y && +a[1] < x.y + x.h); did.push(`${a[3] === 2 ? 'double ' : ''}${a[2] === 'left' ? '' : a[2] + ' '}click ${e ? e.name : a[0] + ',' + a[1]}`); return []; }
    if (op === 'keys') { did.push(`keys ${a[0]} x${a[1]}`); return []; }
    return [];
  };
  return { ask, did, pics, change: (f) => { list = f(list); }, move: () => { box = [200, 0, 1080, 800]; } };
}
// A pretend model: which name it picks (or null), how sure it is, and what it says to each other kind of question.
function model({ picks = null, p = 0.97, swayed = false, yes = 0.98, route = 'd', routeP = 0.95, says = '', point = '', sees = true, during } = {}) {
  const asked = []; let turns = 0;
  const share = (keys, k, q) => keys.map((x) => (x === k ? q : (1 - q) / (keys.length - 1)));
  return { asked, active: () => true, sees: () => sees,
    score: async (prefix, suffix, keys) => {
      if (during) during(asked.length);
      if (keys[0] === 'yes') { asked.push('sure?'); return [yes, 1 - yes]; } if (keys.length === 8) { asked.push('kind?'); return share(keys, route, routeP); }
      asked.push('which?'); const rows = prefix.split('\n').filter((l) => /^[A-Za-z] AX/.test(l)), want = swayed && turns++ % 2 ? 'Story 1' : picks, hit = want && rows.find((l) => l.endsWith(`"${want}"`)); return share(keys, hit ? hit[0] : 'none', p);
    },
    tell: async () => { asked.push('words?'); return says; }, look: async (q) => { asked.push(q); if (during) during(asked.length); return point; } };
}
const real = { ...brain }; const use = (m) => Object.assign(brain, { active: m.active, sees: m.sees, score: m.score, tell: m.tell, look: m.look }); const off = () => Object.assign(brain, real);
let on = null; const say = async (text, s, m, how) => { if (on && on !== s) await A.handle('cancel'); on = s; helper.ask = s.ask; if (m) use(m); else off(); return A.handle(text, how); }; // a new scene drops the last one's question, or it would wait for the answer
const SHOP = [{ type: 'Button', name: 'Add to basket', x: 100, y: 200, w: 120, h: 30 }, { type: 'Button', name: 'Delete account', x: 100, y: 260, w: 120, h: 30 }, { type: 'Hyperlink', name: 'Your orders', x: 100, y: 60, w: 90, h: 20 }, { type: 'Hyperlink', name: 'Contact us', x: 220, y: 60, w: 90, h: 20 }];

(async () => {
  let s, m, r;
  // ---- Off is exactly as before ----
  s = scene(SHOP); r = await say('click the thing that puts it in my trolley', s); eq([r.ok, s.did], [false, []], 'off: nothing is clicked');
  s = scene(SHOP); r = await say('could you get this going for me', s); eq([r.matched, s.did], [false, []], 'off: words no rule knows are still not a command');
  // ---- The rules answer first, and then the AI is not asked ----
  s = scene(SHOP); m = model({ picks: 'Contact us' }); r = await say('click Your orders', s, m); eq([r.ok, s.did, m.asked], [true, ['click Your orders'], []], 'a name that is there never reaches the AI');
  s = scene(SHOP); m = model(); r = await say('scroll down', s, m); eq([r.ok, m.asked], [true, []], 'nor does a plain command');
  // ---- No rule finds it: the list of names is enough ----
  s = scene(SHOP); m = model({ picks: 'Add to basket' }); r = await say('click the thing that puts it in my trolley', s, m); eq([r.ok, r.message, s.did, m.asked], [true, 'Clicked "Add to basket"', ['click Add to basket'], ['which?', 'which?', 'sure?']], 'sure three times over: it clicks, and no picture is taken');
  s = scene(SHOP); m = model({ picks: 'Contact us' }); r = await say('double click the way to reach a person', s, m); eq(s.did, ['double click Contact us'], 'a double click stays a double click');
  // ---- Not sure: it asks, and "yes" does it ----
  s = scene(SHOP); m = model({ picks: 'Contact us', p: 0.7 }); r = await say('click the help desk', s, m); eq([r.asked, r.message, s.did], [true, 'Did you mean "Contact us"? Say "yes"', []], 'fairly sure: it asks first'); r = await say('yes', s, m); eq(s.did, ['click Contact us'], 'and "yes" clicks it');
  s = scene(SHOP); m = model({ picks: 'Contact us', swayed: true }); r = await say('click the help desk', s, m); eq([r.asked, s.did], [true, []], 'another pick when the list is in another order: it asks');
  s = scene(SHOP); m = model({ picks: 'Contact us', yes: 0.7 }); r = await say('click the help desk', s, m); eq([r.asked, s.did], [true, []], 'a doubtful "does that do it?": it asks');
  s = scene(SHOP); m = model({ picks: 'Contact us', yes: 0.1, sees: false }); r = await say('click the help desk', s, m); eq([r.ok, s.did], [false, []], '"no, that does not do it": nothing is clicked');
  // ---- What can't be undone is always asked, however sure it is ----
  s = scene(SHOP); m = model({ picks: 'Delete account', p: 0.999, yes: 0.999 }); r = await say('click the one that gets rid of my profile', s, m); eq([r.asked, r.message, s.did], [true, 'Click "Delete account"? Say "yes"', []], 'deleting waits for "yes"');
  r = await say('cancel', s, m); r = await say('yes', s, m); eq(s.did, [], 'and "cancel" drops it');
  for (const name of ['Send', 'Pay now', 'Place order', 'Buy', 'Submit', 'Remove', 'Sign out', 'Reset', "Don't save", 'Install', 'Allow', 'Shut down', 'Post']) eq(smart.risky(name), true, 'asks before ' + name);
  for (const name of ['Settings', 'Your orders', 'Next', 'Play', 'Search', 'Postcode', 'Payment methods']) eq(smart.risky(name), false, 'no need to ask before ' + name);
  // ---- The picture, only when no name fits ----
  s = scene(SHOP); m = model({ point: '[500, 250]' }); r = await say('click exactly on the red circle', s, m); eq([r.asked, m.asked, s.did, s.pics], [true, ['which?', 'Point to the red circle.'], [], ['320,400,1']], 'names first, then the picture, and a number where it found it'); r = await say('yes', s, m); eq(s.did, ['click 320,400'], '"yes" clicks that spot');
  s = scene(SHOP); m = model({ point: '```json\n[{"box_2d": [250, 70, 300, 180], "label": "x"}]\n```' }); r = await say('click the picture of a trolley', s, m); eq(r.message, 'Is it "Add to basket", at the number? Say "yes"', 'a box works too, and a named thing there is named');
  s = scene(SHOP); m = model({ point: 'I cannot see one.' }); r = await say('click the red circle', s, m); eq([r.ok, s.did], [false, []], 'no point in the answer: nothing happens');
  s = scene(SHOP); m = model({ point: '[500, 250]', sees: false }); r = await say('click the red circle', s, m); eq([r.ok, m.asked], [false, ['which?']], 'a model without eyes is not shown a picture');
  s = scene(SHOP); m = model({ point: '[500, 250]' }); r = await say('click the red circle', s, m); s.move(); r = await say('yes', s, m); eq([r.ok, s.did], [false, []], 'the window moved before "yes": it does not click');
  // ---- The screen changes while it thinks, or you say stop ----
  s = scene(SHOP); m = model({ picks: 'Contact us', during: (i) => { if (i === 2) s.change((l) => l.filter((e) => e.name !== 'Contact us')); } }); r = await say('click the help desk', s, m); eq([r.ok, /screen changed/.test(r.message), s.did], [false, true, []], 'the thing is gone: it does not click');
  s = scene(SHOP); m = model({ picks: 'Contact us', during: (i) => { if (i === 1) A.submit('stop'); } }); r = await say('click the help desk', s, m); eq([r.message, s.did], ['Stopped', []], '"stop" while it thinks');
  s = scene(SHOP); m = model(); m.score = async () => { throw new Error('gone'); }; r = await say('click the help desk', s, m); eq([r.ok, r.message, s.did], [false, `Can't see "help desk" on screen`, []], 'it broke: the usual answer');
  // ---- Two that read the same get numbers ----
  s = scene([...SHOP, { type: 'Button', name: 'More', x: 300, y: 300, w: 60, h: 30 }, { type: 'Button', name: 'More', x: 300, y: 400, w: 60, h: 30 }]); m = model({ picks: 'More' }); r = await say('click the one with extra choices', s, m); eq([r.message, s.did], ['2 matches: say a number', []], 'the same name twice: you pick'); r = await say('2', s, m); eq(s.did, ['click More'], 'by its number');
  // ---- Words no rule knows ----
  s = scene(SHOP); m = model({ route: 'c', picks: 'Contact us' }); r = await say('I would like to talk to a person', s, m); eq([r.matched, m.asked, s.did], [false, [], []], 'talk in the room never reaches the AI');
  s = scene(SHOP); m = model({ route: 'c', picks: 'Contact us' }); r = await say('I would like to talk to a person', s, m, { direct: true }); eq([r.ok, s.did, m.asked[0]], [true, ['click Contact us'], 'kind?'], 'typed or with the talk key it does');
  s = scene(SHOP); m = model({ route: 'd' }); r = await say('what a lovely day it is', s, m, { direct: true }); eq([r.matched, s.did], [false, []], 'nothing here does that: not a command');
  s = scene(SHOP); m = model({ route: 'c', routeP: 0.6, picks: 'Contact us' }); r = await say('I would like to talk to a person', s, m, { direct: true }); eq([r.matched, s.did], [false, []], 'unsure what kind of step it is: does nothing');
  s = scene(SHOP); m = model({ route: 'p', says: 'press ctrl+j' }); r = await say('let me see what I fetched from the internet', s, m, { direct: true }); eq([r.ok, s.did], [true, [K('ctrl+j')]], 'a key press');
  s = scene(SHOP); m = model({ route: 'p', says: 'press alt+f4' }); r = await say('make this window go away for good', s, m, { direct: true }); eq([r.asked, s.did], [true, []], 'closing an app waits for "yes"'); r = await say('yes', s, m); eq(s.did, [K('alt+f4')], 'and then runs');
  s = scene(SHOP); m = model({ route: 'p', says: 'shut down the laptop' }); r = await say('make it all go away forever', s, m, { direct: true }); eq([r.matched, s.did], [false, []], 'it can only do the kind of step it said');
  s = scene(SHOP, { typing: true, focusName: 'Search' }); m = model({ route: 'y', says: 'type blue shoes' }); r = await say('blue shoes is what I want in there', s, m, { direct: true }); eq(s.did, ['type blue shoes'], 'types words you said');
  s = scene(SHOP, { typing: true, focusName: 'Search' }); m = model({ route: 'y', says: 'type my bank details' }); r = await say('fill this in for me please', s, m, { direct: true }); eq(s.did, [], 'never words you did not say');
  s = scene(SHOP, { typing: true, focusName: 'Password' }); m = model({ route: 'y', says: 'type blue shoes' }); r = await say('blue shoes is what I want in there', s, m, { direct: true }); eq(s.did, [], 'never into a password field');
  s = scene(SHOP); m = model({ route: 'c', picks: 'Contact us' }); r = await say('get me a real person', s, m, { direct: true }); eq([r.ok, s.did], [true, ['click Contact us']], 'a rule tried and found no such window: the AI gets a go');
  s = scene(SHOP); m = model({ route: 'd' }); r = await say('switch to the moon base', s, m); eq([r.message, s.did], ['"moon base" isn\'t open', []], 'and the usual answer stays when it has none');
  off(); await A.handle('cancel');
  // ---- The list itself ----
  const many = Array.from({ length: 80 }, (_, i) => ({ kind: 'front', type: 'Button', name: 'Thing ' + i, x: 10, y: i * 40, w: 90, h: 30, flags: 'e' })).concat({ kind: 'front', type: 'Button', name: 'Export as PDF', x: 200, y: 3000, w: 90, h: 30, flags: 'e' }, { kind: 'front', type: 'Button', name: 'Grey', x: 300, y: 3000, w: 90, h: 30, flags: 'd' }, { kind: 'back', type: 'Button', name: 'Behind', x: 400, y: 3000, w: 90, h: 30, flags: 'e' });
  const c = smart.candidates(many, 'click the one to export it'); eq([c[0].name, c.length], ['Export as PDF', 81], 'likely names come first; grey ones and other windows are left out');
  eq([smart.IDS.length, smart.IDS.includes('n')], [51, false], '51 letters, none of them "n"');
  eq(smart.lines([{ type: 'Button', name: 'Say "hi"\nnow (Ctrl+S)' }]), 'A AXButton "Say hi now"', 'a name can not break out of its line');
  eq(smart.shuffled(c).map((e) => e.name).sort(), c.map((e) => e.name).sort(), 'the other order has the same things'); eq(smart.shuffled(c).map((e) => e.name), smart.shuffled(c).map((e) => e.name), 'and is the same each time');
  for (const [a, b] of [['click exactly on the red circle', 'red circle'], ['please click right here on the dog', 'here on the dog'], ['tap the second icon from the left', 'second icon from the left'], ['double click on that blue folder please', 'blue folder']]) eq(smart.thing(a), b, 'what to look for: ' + a);
  for (const [t, d, w] of [['play with me', false, false], ['put the kettle on', false, false], ['click the round one', false, true], ['turn off the noise in here', false, true], ['hello', true, false], ['make this look nicer', true, true]]) eq(smart.worth(t, d), w, 'worth asking: ' + t);
  eq([smart.point('[1200, 5]'), smart.point('nothing'), smart.point('[100, 900]')], [null, null, { y: 0.1, x: 0.9 }], 'reading a point');

  // ---- The downloads, from a pretend server ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-extras-')); process.env.GC_MODELS = tmp;
  const crc = (b) => (zlib.crc32 ? zlib.crc32(b) : 0), zip = (files) => { const out = [], dir = []; let at = 0; for (const [name, text] of files) { const raw = Buffer.from(text), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), nm = Buffer.from(name); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26); const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt32LE(z.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(at, 42); out.push(h, nm, z); dir.push(d, nm); at += 30 + nm.length + z.length; } const dd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt32LE(dd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, dd, e]); };
  const engine = zip([['litert_lm/litert-lm.dll', 'the engine'], ['litert_lm/../../evil.dll', 'no'], ['litert_lm/readme.py', 'no']]), weights = crypto.randomBytes(300000), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  let cut = true, ranges = 0; const web = http.createServer((q, res) => { const body = q.url === '/engine' ? engine : q.url === '/wrong' ? Buffer.from('something else') : weights, from = q.headers.range ? +q.headers.range.match(/\d+/)[0] : 0; if (from) ranges++; res.writeHead(from ? 206 : 200, { 'content-length': body.length - from }); if (q.url === '/weights' && cut) { cut = false; res.write(body.subarray(0, 100000)); return setTimeout(() => res.destroy(), 50); } res.end(body.subarray(from)); }); await new Promise((d) => web.listen(0, '127.0.0.1', d));
  const at = `http://127.0.0.1:${web.address().port}`, was = extras.LIST.ai.files; extras.LIST.ai.files = [{ to: 'engine', url: at + '/engine', sha256: sha(engine), bytes: engine.length, take: /^litert_lm\/litert-lm\.dll$/ }, { to: 'model.litertlm', url: at + '/weights', sha256: sha(weights), bytes: weights.length }];
  eq([extras.ready('ai'), extras.status().ai.state], [false, 'none'], 'nothing is there until you ask'); const seen = []; const un = extras.onChange((x) => seen.push(x.ai.state));
  eq((await extras.get('ai')).state, 'getting', 'getting it'); eq((await extras.wait('ai')).state, 'ready', 'a broken connection carries on where it was');
  eq([ranges > 0, fs.readFileSync(path.join(tmp, 'ai', 'model.litertlm')).equals(weights), fs.readdirSync(path.join(tmp, 'ai', 'engine')).filter((f) => f !== '.done'), fs.existsSync(path.join(tmp, 'evil.dll'))], [true, true, ['litert-lm.dll'], false], 'the whole model, and only the files it needs'); eq([seen[0], seen[seen.length - 1]], ['getting', 'ready'], 'the window hears about it'); un();
  extras.remove('ai'); eq([extras.ready('ai'), fs.existsSync(path.join(tmp, 'ai'))], [false, false], 'Remove deletes it');
  extras.LIST.ai.files = [{ to: 'model.litertlm', url: at + '/wrong', sha256: sha(weights), bytes: 10 }]; await extras.get('ai'); r = await extras.wait('ai'); eq([r.state, /not what it should be/.test(r.error), fs.readdirSync(path.join(tmp, 'ai'))], ['failed', true, []], 'a wrong file is deleted, never used');
  extras.LIST.ai.files = was; web.close(); eq(was.every((f) => /^https:/.test(f.url) && /^[0-9a-f]{64}$/.test(f.sha256)), true, 'every real file has a fixed address and hash');
  eq([real.use(true).on, real.active()], [false, false], 'not downloaded: it can not be turned on');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${n - bad}/${n} AI helper checks passed`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
