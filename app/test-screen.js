// node app/test-screen.js : runs real commands against a pretend screen, so the parts that find and press things
// can be checked without Windows. Each scene is one window with its elements; the helper's answers come from it.
const helper = require('./helper');
helper.ask = async () => [];
const P = require('./parse'), A = require('./actions'), { comboToVks } = require('../lib/win');

let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };
const K = (combo, times = 1) => `keys ${comboToVks(combo).join(',')} x${times}`;

// A scene: the window, the cursor, what has keyboard focus, and the elements. "show" elements appear only while the
// pointer is over the player (as YouTube's controls do); "below" elements are scrolled out of sight until scrolled to.
function scene({ proc = 'chrome', title = 'Lofi beats - YouTube', els = [], show = [], below = [], typing = false, focusable = true }) {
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
    if (op === 'focused') return [['focused', focusOnText ? 'Edit' : 'Document', focusOnText ? '1' : '0', '']];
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

  // ---- Every phrase the app and the website list is understood and has something that carries it out ----
  global.window = {}; require('./phrases.js');
  for (const [head, list] of window.VoicePhrases) for (const raw of list) {
    const base = raw.replace(/\s*\(.*\)$/, ''); const first = base.split(' / ')[0];
    const tries = /^show grid, then/.test(base) ? ['show grid', 'click'] : base.split(' / ').map((x, i) => (i && x.split(' ').length <= 2 && first.split(' ').length > 1 && !P.parse(x) ? first.split(' ').slice(0, -1).concat(x).join(' ') : x));
    for (const t of tries) { const c = P.parse(t) || (P.correction(t) || {}).cmds; eq([t, !!c && c.every((x) => !!A.DO[x.id] || ['pause', 'resume', 'repeat', 'unqueue', 'queue', 'stop', 'cancel', 'pick'].includes(x.id))], [t, true], `${head}: ${t}`); }
  }
  console.log(`${n - bad}/${n} screen checks passed`); process.exit(bad ? 1 : 0);
})();
