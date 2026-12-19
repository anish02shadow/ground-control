// node app/test-screen.js : runs real commands against a pretend screen, so the parts that find and press things
// can be checked without Windows. Each scene is one window with its elements; the helper's answers come from it.
const helper = require('./helper');
helper.ask = async () => [];
const P = require('./parse'), A = require('./actions'), { comboToVks } = require('../lib/win');

let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };
const K = (combo, times = 1) => `keys ${comboToVks(combo).join(',')} x${times}`;

// A scene: the window, the cursor, what has keyboard focus, and the elements. "show" elements appear only while the
// pointer is over the player (as YouTube's controls do); "below" elements are scrolled out of sight until scrolled to.
function scene({ proc = 'chrome', title = 'Lofi beats - YouTube', els = [], show = [], below = [], typing = false, focusable = true, focusName = '' }) {
  const W = { x: 0, y: 0, w: 1280, h: 800 }, did = []; let mouse = { x: 1270, y: 790 }, focusOnText = typing, scrolled = false;
  const player = els.find((e) => /player/i.test(e.name)) || null;
  const over = () => player && mouse.x >= player.x && mouse.x < player.x + player.w && mouse.y >= player.y && mouse.y < player.y + player.h;
  // enough ordinary page so the scan is not taken for a page that is still loading
  const filler = Array.from({ length: 14 }, (_, i) => ({ type: 'Hyperlink', name: `Related video ${i + 1}`, x: 900, y: 140 + i * 40, w: 300, h: 30 }));
  const row = (e, i, off) => ['el', String(i), '0', e.type, e.x, e.y, e.w, e.h, e.x + e.w / 2, e.y + e.h / 2, 'e' + (e.flags || '') + (off ? 'o' : ''), e.name, '', e.aid || ''].map(String);
  let ids = [];
  const ask = async (op, ...a) => {
    if (op === 'target') return [['window', '1', proc, title, W.x, W.y, W.w, W.h, '1', mouse.x, mouse.y].map(String)];
    if (op === 'scan') {
      const hidden = a[0] === 'hidden', list = hidden ? (scrolled ? [] : below) : [...els, ...filler, ...(over() ? show : []), ...(scrolled ? below : [])];
      if (!hidden) ids = list; else ids = ids.concat(list);
      const base = hidden ? ids.length - list.length : 0;
      return [['win', '0', '1', 'front', proc, title, W.x, W.y, W.w, W.h].map(String), ...list.map((e, i) => row(e, base + i, hidden))];
    }
    if (op === 'focused') return [['focused', focusOnText ? 'Edit' : 'Document', focusOnText ? '1' : '0', focusName]];
    if (op === 'type') { did.push(`type ${Buffer.from(a[0], 'base64').toString('utf8')}`); return []; }
    if (op === 'focusel') { const e = ids[+a[0]]; if (focusable && e === player) { focusOnText = false; did.push('focus player'); return []; } throw new Error('no'); }
    if (op === 'move') { mouse = { x: +a[0], y: +a[1] }; return []; }
    if (op === 'click') { const e = [...ids].reverse().find((x) => +a[0] >= x.x && +a[0] < x.x + x.w && +a[1] >= x.y && +a[1] < x.y + x.h); did.push(`click ${e ? e.name : a[0] + ',' + a[1]}`); return []; }
    if (op === 'keys') { did.push(`keys ${a[0]} x${a[1]}`); return []; }
    if (op === 'into') { const e = ids[+a[0]]; if (below.includes(e)) { scrolled = true; did.push(`scroll to ${e.name}`); return []; } throw new Error('no'); }
    if (op === 'media') return [['media', 'none']];
    return [];
  };
  return { ask, did };
}
const PLAYER = { type: 'Group', name: 'YouTube Video Player', x: 40, y: 120, w: 820, h: 460 };
const CC = { type: 'Button', name: 'Subtitles/closed captions', x: 700, y: 540, w: 40, h: 36 };
const SEARCH = { type: 'Edit', name: 'Search', x: 300, y: 60, w: 400, h: 36, flags: 'v' };
// Parses a phrase and does it on a pretend screen: { r: the last result, did: what was pressed, clicked or typed }.
// System commands ("run ..." in test.js) are NOT pretend here: replace reg.run first, as "Said back first" below does.
const run = async (said, sc) => { helper.ask = sc.ask; const c = P.parse(said); const r = []; for (const x of c) r.push(await A.DO[x.id](x)); return { r: r[r.length - 1], did: sc.did }; };

(async () => {
  let s, out;
  // ---- Video controls that hide until the pointer is over the picture ----
  s = scene({ els: [PLAYER], show: [CC] }); out = await run('captions on', s);
  eq([out.r.ok, out.did], [true, ['click Subtitles/closed captions']], 'captions: the pointer goes over the video, then the button shows and is pressed');
  s = scene({ els: [PLAYER] }); out = await run('captions on', s);
  eq([out.r.ok, out.did], [true, [K('c')]], 'captions on YouTube with no button: its own key');
  s = scene({ els: [PLAYER, SEARCH], typing: true }); out = await run('subtitles on', s);
  eq([out.r.ok, out.did], [true, ['focus player', K('c')]], 'the key goes to the player, not the search box');
  s = scene({ els: [PLAYER, SEARCH], typing: true, focusable: false }); out = await run('captions on', s);
  eq([out.r.ok, out.did, /text box/.test(out.r.message)], [false, [], true], 'never types a "c" into a text box');
  s = scene({ title: 'Some player - Vimeo', els: [{ ...PLAYER, name: 'Video player' }] }); out = await run('captions on', s);
  eq([out.r.ok, /mouse over the video/.test(out.r.message)], [false, true], 'an unknown player says what to do next');
  s = scene({ els: [PLAYER] }); out = await run('speed 1.5', s);
  eq(out.did, [K('shift+,', 8), K('shift+.', 5)], 'speed 1.5 on YouTube by its keys');
  s = scene({ els: [PLAYER] }); out = await run('speed 0.25', s); eq([out.did, out.r.message], [[K('shift+,', 8)], 'Speed 0.25x'], 'slowest speed');
  s = scene({ els: [PLAYER] }); out = await run('faster', s); eq(out.did, [K('shift+.')], 'faster');
  s = scene({ els: [PLAYER], show: [{ type: 'Button', name: 'Full screen', x: 820, y: 540, w: 36, h: 36 }] }); out = await run('full screen', s);
  eq(out.did, ['click Full screen'], 'full screen button that hides');
  s = scene({ title: 'Stranger Things | Netflix', els: [{ ...PLAYER, name: 'Video Player' }] }); out = await run('full screen', s);
  eq(out.did, [K('f')], 'Netflix full screen by its key');
  s = scene({ proc: 'vlc', title: 'movie.mkv - VLC media player', els: [] }); out = await run('subtitles on', s);
  eq(out.did, [K('v')], 'VLC subtitles by its key');
  s = scene({ els: [PLAYER], show: [{ type: 'Button', name: 'Skip Ad', x: 760, y: 470, w: 90, h: 36 }] }); out = await run('skip ad', s);
  eq(out.did, ['click Skip Ad'], 'skip ad once the controls show');

  s = scene({ els: [PLAYER] }); out = await run('skip ahead 30 seconds', s); eq(out.did, [K('right', 6)], 'skip ahead on YouTube with no seek bar showing: its arrow key, 5 seconds a press');
  // ---- Things scrolled out of sight ----
  s = scene({ title: 'Settings', proc: 'chrome', els: [], below: [{ type: 'Button', name: 'Delete account', x: 300, y: 700, w: 160, h: 36 }] }); out = await run('click Delete account', s);
  eq(out.did, ['scroll to Delete account', 'click Delete account'], 'a button below the fold is scrolled to, then clicked');

  // ---- Shortcuts that belong to one kind of app ----
  const T = (t) => `type ${t}`;
  s = scene({ proc: 'code', title: 'parse.js - ground-control - Visual Studio Code' }); out = await run('toggle the sidebar', s); eq(out.did, [K('ctrl+b')], 'VS Code: side bar');
  s = scene({ proc: 'winword', title: 'Report.docx - Word' }); out = await run('toggle the sidebar', s); eq([out.r.ok, out.did, /VS Code/.test(out.r.message)], [false, [], true], 'not in VS Code: says so and presses nothing (Ctrl+B would make text bold)');
  s = scene({ proc: 'code' }); out = await run('close all editors', s); eq(out.did, [K('ctrl+k'), K('ctrl+w')], 'a two-step shortcut');
  s = scene({ proc: 'notepad', title: 'notes.txt - Notepad' }); out = await run('go to line 42', s); eq(out.did, [K('ctrl+g'), T('42'), K('enter')], 'go to line in Notepad');
  s = scene({ proc: 'code' }); out = await run('go to file parse dot js', s); eq(out.did, [K('ctrl+p'), T('parse.js'), K('enter')], 'quick open with a spoken dot');
  s = scene({ proc: 'code' }); out = await run('search the project for TODO', s); eq(out.did, [K('ctrl+shift+f'), T('TODO'), K('enter')], 'search in files');
  s = scene({ proc: 'explorer', title: 'Downloads - File Explorer' }); out = await run('open terminal here', s); eq(out.did, [K('ctrl+l'), T('wt -d .'), K('enter')], 'a terminal in the open folder');
  s = scene({ proc: 'explorer', title: 'Downloads - File Explorer' }); out = await run('open this folder in vs code', s); eq(out.did, [K('ctrl+l'), T('code .'), K('enter')], 'the open folder in VS Code');
  s = scene({ proc: 'chrome', title: 'News - Google Chrome' }); out = await run('show the bookmarks bar', s); eq(out.did, [K('ctrl+shift+b')], 'browser bookmarks bar');
  s = scene({ proc: 'notepad', title: 'notes.txt - Notepad' }); out = await run('new file', s); eq(out.did, [K('ctrl+n')], 'new file');
  s = scene({ proc: 'explorer', title: 'Downloads - File Explorer' }); out = await run('new file', s); eq([out.r.ok, out.did], [false, []], 'new file in File Explorer would open a window instead: says so');
  s = scene({ proc: 'explorer', title: 'Downloads - File Explorer' }); out = await run('delete it permanently', s); eq([out.did, /say "yes"/.test(out.r.message)], [[K('shift+delete')], true], 'delete for good: Windows asks, and the caption says to answer "yes"');
  s = scene({ proc: 'chrome' }); out = await run('delete it permanently', s); eq([out.r.ok, out.did], [false, []], 'delete for good only in File Explorer');
  // ---- Terminals ----
  s = scene({ proc: 'windowsterminal', title: 'PowerShell' }); out = await run('git status', s); eq(out.did, [T('git status'), K('enter')], 'a git command is typed and run');
  s = scene({ proc: 'windowsterminal', title: 'PowerShell' }); out = await run('run npm run build dash dash watch', s); eq(out.did, [T('npm run build --watch'), K('enter')], 'spoken dashes');
  s = scene({ proc: 'windowsterminal', title: 'PowerShell' }); out = await run('commit with message fix the login and logout buttons', s); eq(out.did, [T('git commit -m "Fix the login and logout buttons"'), K('enter')], 'a commit message keeps its "and"');
  s = scene({ proc: 'code', focusName: '' }); out = await run('run npm test', s); eq(out.did, [K('ctrl+shift+p'), T('Terminal: Focus Terminal'), K('enter'), T('npm test'), K('enter')], 'VS Code: moves to its terminal first');
  s = scene({ proc: 'code', focusName: 'Terminal 1, powershell' }); out = await run('run npm test', s); eq(out.did, [T('npm test'), K('enter')], 'VS Code: already in the terminal');
  s = scene({ proc: 'chrome' }); out = await run('run npm test', s); eq([out.r.ok, out.did], [false, []], 'no terminal in front: types nothing');
  s = scene({ proc: 'windowsterminal' }); out = await run('stop the server', s); eq(out.did, [K('ctrl+c')], 'stop a running command');
  s = scene({ proc: 'cmd' }); out = await run('clear the terminal', s); eq(out.did, [T('cls'), K('enter')], 'clear the terminal');
  s = scene({ proc: 'windowsterminal' }); out = await run('run that again', s); eq(out.did, [K('up'), K('enter')], 'run the last command again');
  // ---- Said back first: deleting, publishing, power ----
  const reg = require('../lib/commands'), realRun = reg.run, ran = []; reg.run = async (id, args, o = {}) => { if (['shutdown', 'empty_recycle_bin'].includes(id) && !o.confirmId) return { ok: true, needsConfirmation: true, confirmId: 'c1', message: `Confirm: ${id === 'shutdown' ? 'Shut down the laptop.' : 'Empty the Recycle Bin.'}` }; ran.push(o.confirmId ? `confirmed ${o.confirmId}` : id); return { ok: true, message: 'done' }; };
  s = scene({ proc: 'windowsterminal' }); helper.ask = s.ask; let r = await A.handle('git push');
  eq([s.did, /Say "yes" to run "git push"/.test(r.message)], [[], true], 'git push waits for a spoken yes');
  r = await A.handle('yes'); eq(s.did, [T('git push'), K('enter')], 'then "yes" runs it');
  s = scene({ proc: 'windowsterminal' }); helper.ask = s.ask; await A.handle('run rm -rf build'); r = await A.handle('cancel'); eq([s.did, r.message], [[], 'Cancelled. Did nothing'], 'deleting files: "cancel" does nothing');
  s = scene({ proc: 'windowsterminal' }); helper.ask = s.ask; await A.handle('run del notes.txt'); await A.handle('scroll down'); r = await A.handle('yes'); eq([s.did.some((x) => /^type/.test(x)), r.ok], [false, false], 'a yes after something else said does not run the old command');
  s = scene({ proc: 'chrome' }); helper.ask = s.ask; r = await A.handle('shut down the laptop'); eq([ran, /Say "yes" to shut down the laptop/.test(r.message)], [[], true], 'shutting down is said back first');
  r = await A.handle('yes'); eq(ran, ['confirmed c1'], 'and runs only after "yes"');
  ran.length = 0; r = await A.handle('empty the recycle bin'); r = await A.handle('no'); eq([ran, r.message], [[], 'Cancelled. Did nothing'], '"no" cancels emptying the Recycle Bin');
  r = await A.handle('turn on do not disturb'); eq(ran, ['set_do_not_disturb'], 'do not disturb needs no yes');
  reg.run = realRun;
  // ---- Helpers that need no app ----
  s = scene({}); helper.ask = s.ask; r = await A.handle('what is 12 times 7'); eq(r.message, '12 × 7 = 84', 'times');
  r = await A.handle("what's 15 percent of 80"); eq(r.message, '15% of 80 is 12', 'percent of');
  r = await A.handle('what is 1250 divided by 4'); eq(r.message, '1,250 ÷ 4 = 312.5', 'divided by');
  r = await A.handle('set a timer for 5 minutes'); eq(r.message, 'Timer set for 5 minutes', 'timer');
  r = await A.handle('remind me in 1 hour to call mom'); eq(r.message, 'Timer set for 1 hour: call mom', 'reminder');
  r = await A.handle('how much time is left on the timer'); eq(/Timer: 5 minutes left|Timer: 4 minutes 59 seconds left/.test(r.message) && /call mom: (?:1 hour|59 minutes)/.test(r.message), true, 'time left');
  r = await A.handle('cancel the timer'); eq(r.message, 'Cancelled 2 timers', 'cancel timers');
  s = scene({ proc: 'notepad' }); helper.ask = s.ask; r = await A.handle("type today's date"); eq([s.did.length, /^type \S/.test(s.did[0] || '')], [1, true], 'types the date');

  // ---- What the window shows: a near miss gets the closest name, the line-up is told to the window ----
  const MAIL = [{ type: 'Button', name: 'Archive', x: 300, y: 80, w: 80, h: 30 }, { type: 'Button', name: 'Reply', x: 400, y: 80, w: 70, h: 30 }, { type: 'Button', name: 'Forward', x: 480, y: 80, w: 80, h: 30 }];
  s = scene({ proc: 'olk', title: 'Inbox - Mail', els: MAIL }); helper.ask = s.ask; r = await A.handle('click Archieve');
  eq([r.asked, r.message, r.suggest], [true, 'Not sure. Did you mean "Archive"? Say "yes"', { from: 'Archieve', to: 'Archive' }], 'a near miss asks, and tells the window the name it means');
  await A.handle('no'); r = await A.handle('click Settings'); eq([r.ok, r.message, r.suggest], [false, `Can't see "Settings" on screen`, undefined], 'nothing close: no suggestion');
  eq(A.closest([{ kind: 'front', type: 'Button', name: 'Send (Ctrl+Enter)' }, { kind: 'back', type: 'Button', name: 'Semd' }], 'semd'), 'Send', 'the closest name ignores windows behind and shortcut hints');
  eq(A.closest([{ kind: 'front', type: 'Button', name: 'Reply all' }], 'archive'), null, 'and offers nothing that is not close');
  eq(await A.front(), { app: 'Mail', page: 'Inbox', proc: 'olk' }, 'the window in front, for "Talking to"');
  const seenLines = []; const off = A.onQueue((l) => seenLines.push(l));
  let slow = true; s = scene({ proc: 'notepad' }); const base = s.ask; helper.ask = async (op, ...a) => { if (op === 'type' && slow) await new Promise((res) => setTimeout(res, 150)); return base(op, ...a); };
  const j1 = A.submit('type one'), j2 = A.submit('type two'), j3 = A.submit('type three');
  eq(A.lineUp().waiting.map((j) => j.text), ['type two', 'type three'], 'two wait while the first runs');
  eq(A.dropOne(j2.n), true, 'the × drops one waiting command'); eq(A.dropOne(j2.n), false, 'and only once');
  const [r1, r2, r3] = await Promise.all([j1.done, j2.done, j3.done]); slow = false;
  eq([r1.ok, r2.dropped, r2.message, r3.ok], [true, true, 'Cancelled', true], 'the dropped one never runs, the others do');
  eq(s.did.filter((x) => /^type/.test(x)).map((x) => x.replace(/\s+/g, ' ')), ['type one', 'type three'], 'only the kept ones are typed');
  const last = seenLines[seenLines.length - 1]; eq([seenLines.length > 3, last.running, last.waiting], [true, null, []], 'the window hears every change, ending empty'); off();

  // ---- Every phrase the app and the website list is understood and has something that carries it out ----
  global.window = {}; require('./phrases.js');
  for (const [head, list] of window.VoicePhrases) for (const raw of list) {
    const base = raw.replace(/\s*\(.*\)$/, ''); const first = base.split(' / ')[0];
    const tries = /^show grid, then/.test(base) ? ['show grid', 'click'] : base.split(' / ').map((x, i) => (i && x.split(' ').length <= 2 && first.split(' ').length > 1 && !P.parse(x) ? first.split(' ').slice(0, -1).concat(x).join(' ') : x));
    for (const t of tries) { const c = P.parse(t) || (P.correction(t) || {}).cmds || A.understand(t).cmds; eq([t, !!c && c.every((x) => !!A.DO[x.id] || ['pause', 'resume', 'repeat', 'unqueue', 'queue', 'stop', 'cancel', 'pick'].includes(x.id))], [t, true], `${head}: ${t}`); }
  }
  console.log(`${n - bad}/${n} screen checks passed`); process.exit(bad ? 1 : 0);
})();
