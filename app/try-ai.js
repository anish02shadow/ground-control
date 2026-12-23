// How much does the AI helper add on this laptop? Runs requests against made-up screens twice, with the rules alone and then with
// the AI helper, and prints both. Nothing on your real screen is looked at, clicked or typed.
//   node app/try-ai.js            needs the AI helper to be downloaded (the gear in Ground Control's window)
//   node app/try-ai.js --rules    the rules alone, without a model
//   node app/try-ai.js --list     also prints what each request did
const fs = require('fs'), os = require('os'), path = require('path');
const { comboToVks } = require('../lib/win');

// A pretend window with some things in it. did lists what was pressed, clicked or typed; move() is the person changing the screen.
function scene(els, { proc = 'chrome', title = 'Shop - Google Chrome', typing = false, focusName = '', fill = true, picture = 'pretend.raw' } = {}) {
  const did = [], pics = []; let list = fill ? els.concat(Array.from({ length: 14 }, (_, i) => ({ type: 'Hyperlink', name: `Story ${i + 1}`, x: 900, y: 140 + i * 40, w: 300, h: 30 }))) : els, box = [0, 0, 1280, 800];
  const ask = async (op, ...a) => {
    if (op === 'target') return [['window', '1', proc, title, ...box, '1', 5, 5].map(String)];
    if (op === 'scan') return a[0] === 'hidden' ? [] : [['win', '0', '1', 'front', proc, title, ...box].map(String), ...list.map((e, i) => ['el', i, '0', e.type, e.x, e.y, e.w, e.h, e.x + e.w / 2, e.y + e.h / 2, 'e' + (e.flags || ''), e.name, '', ''].map(String))];
    if (op === 'focused') return [['focused', typing ? 'Edit' : 'Document', typing ? '1' : '0', focusName]];
    if (op === 'see') return [['img', picture, '0', '0', '1280', '800']];
    if (op === 'marks') { if (a[0]) pics.push(a[0]); return []; }
    if (op === 'type') { did.push(`type ${Buffer.from(a[0], 'base64').toString('utf8')}`); return []; }
    if (op === 'click') { const e = [...list].reverse().find((x) => +a[0] >= x.x && +a[0] < x.x + x.w && +a[1] >= x.y && +a[1] < x.y + x.h); did.push(`${a[3] === 2 ? 'double ' : ''}${a[2] === 'left' ? '' : a[2] + ' '}click ${e ? e.name : a[0] + ',' + a[1]}`); return []; }
    if (op === 'keys') { did.push(`keys ${a[0]} x${a[1]}`); return []; }
    return [];
  };
  return { ask, did, pics, change: (f) => { list = f(list); }, move: () => { box = [200, 0, 1080, 800]; } };
}

const B = 'Button', L = 'Hyperlink', M = 'MenuItem', T = 'TabItem', E = 'Edit', C = 'CheckBox', I = 'ListItem';
const place = (rows) => rows.flatMap(([type, names]) => names.split('|').map((name) => ({ type, name }))).map((e, i) => ({ ...e, x: 20 + (i % 5) * 245, y: 60 + Math.floor(i / 5) * 60, w: 200, h: 34 }));
// Each request: the words, then the thing it should end on. null: nothing here does that, so nothing should be clicked.
const SCREENS = [
  { title: 'Inbox - Gmail - Google Chrome', els: [[B, 'Compose|Refresh|More email options|Archive|Report spam|Delete|Mark as unread|Snooze|Add to tasks|Support|Settings|Google apps'], [L, 'Inbox 4 unread|Starred|Sent|Drafts 2|Purchases|Social|Promotions'], [E, 'Search mail'], [I, 'Priya, lunch on Friday?|GitHub, build failed on main|Netflix, new sign-in']],
    asks: [['click the button to write a new email', 'Compose'], ['click the letters I already sent', 'Sent'], ['open the message about lunch', 'Priya, lunch on Friday?'], ['click the unfinished ones', 'Drafts 2'], ['click the message where the build broke', 'GitHub, build failed on main'], ['remind me about this one later', 'Snooze'], ['click the button that plays music', null]] },
  { title: 'Lofi beats to relax - YouTube - Google Chrome', els: [[B, 'Play (k)|Next (SHIFT+n)|Mute (m)|Subtitles/closed captions (c)|Settings|Theater mode (t)|Full screen (f)|Subscribe|like this video along with 12,340 other people|Dislike this video|Share|Clip|Save to playlist|Create|Notifications'], [L, 'Home|Shorts|Subscriptions|History|Watch later|Rainy night jazz 3 hours|Study with me 2 hours']],
    asks: [['click the thumbs up', 'like this video along with 12,340 other people'], ['click the thumbs down', 'Dislike this video'], ['click the video with rain', 'Rainy night jazz 3 hours'], ['click the bell', 'Notifications'], ['click what I watched before', 'History'], ['click the one that makes the player wider', 'Theater mode (t)'], ['click the button to translate the comments', null]] },
  { title: 'Red running shoes - Amazon - Google Chrome', els: [[B, 'Add to Cart|Buy Now|Add to Wish List|See all photos|Size 9|Size 10|Size 11|Decrease quantity|Increase quantity'], [L, 'Returns & Orders|Cart 2 items|Hello, sign in|4.4 out of 5 stars 2,318 ratings|Visit the Nike Store|Free returns|Customer Service|Gift Cards'], [E, 'Search Amazon']],
    asks: [['click the trolley', 'Cart 2 items'], ['click what other buyers thought of it', '4.4 out of 5 stars 2,318 ratings'], ['click one more pair', 'Increase quantity'], ['click keep this for later', 'Add to Wish List'], ['click the biggest size', 'Size 11'], ['click the help pages', 'Customer Service'], ['click pay for it right now', 'Buy Now'], ['click the blue suede jacket', null]] },
  { proc: 'WINWORD', title: 'Report.docx - Word', els: [[T, 'File|Home|Insert|Draw|Design|Layout|References|Mailings|Review|View|Help'], [B, 'Bold|Italic|Underline|Strikethrough|Align Left|Center|Align Right|Bullets|Numbering|Line and Paragraph Spacing|Font Color|Format Painter|Find|Replace|Dictate|Editor|Share|Comments']],
    asks: [['click the one that makes letters thicker', 'Bold'], ['click the slanted letters', 'Italic'], ['click the line through the words', 'Strikethrough'], ['click the list with dots', 'Bullets'], ['click put it in the middle', 'Center'], ['click the spell checker', 'Editor'], ['click the tab where I can add a picture', 'Insert'], ['click send it to the printer in the hall', null]] },
  { proc: 'explorer', title: 'Downloads - File Explorer', els: [[B, 'Back|Forward|Up to "This PC"|Cut|Copy|Paste|Rename|Share|Delete|New|Sort|View|Details'], [I, 'invoice-march.pdf|holiday-beach.jpg|setup-obs.exe|resume-final-v3.docx|budget 2026.xlsx|band-demo.mp3|backup.zip'], ['TreeItem', 'Desktop|Documents|Pictures|Music']],
    asks: [['double click my CV', 'resume-final-v3.docx'], ['double click the photo from the beach', 'holiday-beach.jpg'], ['double click the spreadsheet', 'budget 2026.xlsx'], ['double click the song', 'band-demo.mp3'], ['click give this file another name', 'Rename'], ['click the bill', 'invoice-march.pdf'], ['double click the video of my dog', null]] },
  { proc: 'ApplicationFrameHost', title: 'Settings', els: [[I, 'System|Bluetooth & devices|Network & internet|Personalization|Apps|Accounts|Time & language|Gaming|Accessibility|Privacy & security|Windows Update'], [B, 'Rename|Display|Sound|Notifications|Focus|Power & battery|Storage|Multitasking|Troubleshoot|Recovery|Clipboard|About'], [E, 'Find a setting']],
    asks: [['click where I change the wallpaper', 'Personalization'], ['click where I connect my headphones without a wire', 'Bluetooth & devices'], ['click how much disk space is left', 'Storage'], ['click the screen brightness page', 'Display'], ['click where I turn off the pop ups', 'Notifications'], ['click the page that shows which laptop this is', 'About'], ['click the weather', null]] },
];
// One picture for the last step: no names at all, only shapes, drawn here.
const SHAPES = [['the red circle', 320, 400, [40, 40, 220]], ['the blue square', 900, 250, [220, 90, 30]], ['the green circle', 960, 620, [60, 170, 40]]];
function drawing(file) {
  const W = 1280, H = 800, px = Buffer.alloc(W * H * 4, 245);
  for (const [name, X, Y, c] of SHAPES) for (let y = Y - 45; y < Y + 45; y++) for (let x = X - 45; x < X + 45; x++) if (/square/.test(name) || Math.hypot(x - X, y - Y) < 45) { const i = (y * W + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; }
  fs.writeFileSync(file, px);
}

async function round(A, helper, list) {
  const n = { right: 0, asked: 0, wrong: 0, 'asked about the wrong thing': 0, nothing: 0, kept: 0, clicked: 0 }, times = [];
  const one = async (said, want, s, hit) => {
    helper.ask = s.ask; const t = Date.now(), r = await A.handle(said, { direct: true }); times.push(Date.now() - t); let how;
    if (r.asked && !s.did.length) { await A.handle(/say a number/.test(r.message) ? 'cancel' : 'yes'); how = s.did.length ? (want && hit(s.did[0]) ? 'asked' : 'asked about the wrong thing') : 'nothing'; } else how = !s.did.length ? 'nothing' : want && hit(s.did[0]) ? 'right' : 'wrong';
    if (!want) how = how === 'nothing' ? 'kept' : how === 'wrong' ? 'clicked' : how; n[how]++; if (list) console.log(`   ${how.padEnd(28)} ${said}   (${s.did[0] || r.message})`);
  };
  for (const w of SCREENS) for (const [said, want] of w.asks) await one(said, want, scene(place(w.els), { proc: w.proc, title: w.title, fill: false }), (d) => d.replace(/^double /, '') === `click ${want}`);
  const file = path.join(os.tmpdir(), `gc-try-${process.pid}.raw`); drawing(file);
  try { for (const [name, x, y] of SHAPES) await one(`click exactly on ${name}`, name, scene([[B, 'Undo|Redo|Pencil|Eraser|Zoom in|Zoom out|Save|Open|New|Print|Layers|Crop']].flatMap((r) => place([r]).map((e, i) => ({ ...e, x: 10 + i * 60, y: 5, w: 50, h: 30 }))), { proc: 'mspaint', title: 'Untitled - Paint', picture: file }), (d) => { const m = d.match(/(\d+),(\d+)$/); return m && Math.hypot(m[1] - x, m[2] - y) < 45; }); } finally { fs.rmSync(file, { force: true }); }
  times.sort((a, b) => a - b); return { ...n, middle: times[times.length >> 1], slowest: times[times.length - 1] };
}
async function main() {
  const helper = require('./helper'); helper.ask = async () => []; const A = require('./actions'), brain = A.brain, list = process.argv.includes('--list');
  const real = SCREENS.reduce((k, s) => k + s.asks.filter((a) => a[1]).length, SHAPES.length), none = SCREENS.reduce((k, s) => k + s.asks.filter((a) => !a[1]).length, 0);
  const show = (name, r) => console.log(`${name}\n   did the right thing: ${r.right} of ${real}, and ${r.asked} more after asking you first\n   did or offered the wrong thing: ${r.wrong + r['asked about the wrong thing']} (${r.wrong} without asking)\n   nothing on screen fits: left alone ${r.kept} of ${none}\n   time for one request: ${r.middle} ms in the middle, ${r.slowest} ms at most\n`);
  show('Rules alone', await round(A, helper, list)); if (process.argv.includes('--rules')) return;
  if (!brain.usable()) return console.log('The AI helper is not downloaded. Get it under the gear in Ground Control, then run this again.');
  console.log('Starting the AI helper. The first time takes a few minutes...'); const t = Date.now(); brain.use(true);
  while (['asleep', 'starting', 'off'].includes(brain.status().state)) await new Promise((r) => setTimeout(r, 200)); const s = brain.status(); if (s.state !== 'ready') return console.log(`It could not start: ${s.problem}`);
  console.log(`Ready after ${((Date.now() - t) / 1000).toFixed(1)} s, on the ${s.using === 'gpu' ? 'graphics card' : 'processor'}${s.sees ? '' : ', without pictures'}.\n`); show('Rules, then the AI helper', await round(A, helper, list));
}
if (require.main === module) main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
module.exports = { scene, comboToVks, SCREENS, round };
