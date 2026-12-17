// Words -> actions. Pure code: no AI, no screen access, same answer every time.
// parse("click the gear next to Search") ->
//   [{ id:'click', target:{ rel:'beside', text:'gear', to:{ text:'Search' } } }]
// Every rule must match the WHOLE phrase, so ordinary talk returns null.
const W = require('./words');
const { V, KIND, REL } = W;
const re = (body) => new RegExp(`^(?:${body})$`, 'i');
const longest = (s) => s.split('|').sort((a, b) => b.length - a.length).join('|');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- Numbers and times ----------------------------------------------------------
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function num(s) {
  s = String(s ?? '').toLowerCase().trim().replace(/-/g, ' ').replace(/\s+/g, ' '); if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const pt = s.match(/^(.+) point (.+)$/); if (pt) { const a = num(pt[1]), b = pt[2].split(' ').map(num); return a === null || b.some((x) => x === null || x > 9) ? null : Number(`${a}.${b.join('')}`); }
  let total = 0, cur = 0, any = false;
  for (const w of s.split(' ')) {
    if (w === 'and' && any) continue;
    if (w === 'a' && !any) { cur = 1; continue; }
    const one = ONES.indexOf(w), n = one >= 0 ? one : TENS[w] !== undefined ? TENS[w] : /^\d+$/.test(w) ? Number(w) : null;
    if (n !== null) { if (any && cur % 100 !== 0 && !(cur % 10 === 0 && n < 10 && cur % 100 >= 20)) return null; cur += n; any = true; } else if (w === 'hundred') { cur = (cur || 1) * 100; any = true; } else if (w === 'thousand') { total += (cur || 1) * 1000; cur = 0; any = true; } else return null;
  }
  return any ? total + cur : null;
}
const NW = `(?:\\d+(?:\\.\\d+)?|(?:(?:a|one|two|three|four|five|six|seven|eight|nine) )?hundred|(?:${Object.keys(TENS).join('|')})(?:[ -](?:${ONES.slice(1, 10).join('|')}))?|${ONES.slice().reverse().join('|')})`;
const COUNT = `(?: ?(${NW})(?: times| time|x)?| (once|twice|thrice|two times))?`; // "press down 5 times"
const count = (n, w) => (n ? num(n) : /twice|two/i.test(w || '') ? 2 : /thrice/i.test(w || '') ? 3 : 1);
const UNIT = { hour: 3600, hr: 3600, h: 3600, minute: 60, min: 60, m: 60, second: 1, sec: 1, s: 1 };
// "1:30", "5 minutes 20 seconds", "half a minute", "two and a half minutes", "minute 5" -> seconds
function duration(s) {
  s = String(s || '').toLowerCase().trim().replace(/^(?:the |about |around |exactly )+/, '').replace(/ mark$/, '');
  let m = s.match(/^(?:(\d+):)?(\d{1,2})[:.](\d{2})$/); if (m && (s.includes(':') || m[1])) return (Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3]);
  m = s.match(/^minute (.+)$/); if (m && num(m[1]) !== null) return num(m[1]) * 60;
  s = s.replace(/\bhalf an? (hour|minute)\b/g, (x, u) => `${UNIT[u] / 2} seconds`).replace(/\ban? (hour|minute|second)\b/g, 'one $1').replace(/\b(?:a )?couple(?: of)?\b/, 'two').replace(/\ba few\b/, 'five');
  let total = 0, rest = s, any = false;
  while (rest) {
    m = rest.match(new RegExp(`^(?:and )?(${NW}|.+?)( and a half)? ?(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?: and a (half))?(?: |$)`)); if (!m) return null;
    const n = num(m[1]); if (n === null) return null; const u = UNIT[m[3].replace(/s$/, '') || 's']; total += (n + (m[2] || m[4] ? 0.5 : 0)) * u; any = true; rest = rest.slice(m[0].length).trim();
  }
  return any ? total : null;
}

// ---- Keys ---------------------------------------------------------------------------
const tidyKey = (s) => s.toLowerCase().trim().replace(/\s+/g, ' ');
function oneKey(s, loose) { // -> { k, sure } ; sure=false when it could just as well be a button on screen
  s = tidyKey(s); if (!s) return null;
  const said = s, letter = s.match(/^(?:(?:just|only|the) )*([a-z0-9])(?: (?:key|letter))?$/); if (letter) return { k: letter[1], sure: true, ...(/\d/.test(letter[1]) ? { digit: Number(letter[1]) } : {}) }; // before "a" can be taken for an article
  for (const [ch, v] of Object.entries(W.MARKS)) if (said === ch || re(v).test(said)) return { k: ch, sure: true, mark: true };
  s = s.replace(/^(?:just |only |the |a |an )+(?=.)/, ''); // "just f", "only the f"
  const asKey = /^(?:key|letter|alphabet|character|digit) | (?:key|letter)$/.test(s); s = s.replace(/^(?:key|letter|alphabet|character|digit|number) /, '').replace(/ (?:key|letter)$/, '');
  const btn = / (?:button)$/.test(s); s = s.replace(/ button$/, '');
  let m = s.match(/^(?:f|ef|eff|function) ?(\d{1,2})$/) || s.match(new RegExp(`^(?:f|ef|eff|function) (${NW})$`)); if (m) { const n = num(m[1]); if (n >= 1 && n <= 24) return { k: 'f' + n, sure: true }; }
  if (/^[a-z]$/.test(s)) return { k: s, sure: !(s === 'x' && btn) }; // "the x button" closes something
  if (/^\d$/.test(s)) return { k: s, sure: true, digit: Number(s) };
  if (/^(?:a|e|i|o|u) ?(?:letter)$/.test(s)) return { k: s[0], sure: true };
  for (const [k, v] of Object.entries(W.KEYS)) if (re(v).test(s) || re(v).test(said)) return { k, sure: true };
  for (const [k, v] of Object.entries(W.KEYS_TOO)) if (re(v).test(s)) return { k, sure: asKey || !btn };
  const one = ONES.indexOf(s); if (one >= 0 && one < 10) return { k: String(one), sure: true, digit: one };
  for (const [ch, v] of Object.entries(W.MARKS)) if (s === ch || re(v).test(s)) return { k: ch, sure: true, mark: true };
  for (const [k, v] of Object.entries(W.LETTER)) if (re(v).test(s)) return asKey || loose || W.LETTER_SURE.has(s) ? { k, sure: true } : W.LETTER_MAYBE.has(s) ? { k, sure: false } : null;
  return null;
}
const MODALL = longest(Object.values(W.MODS).join('|')), CHORD = new RegExp(`^((?:(?:${MODALL})(?: and | plus | then | with | in | \\+ ?|\\+|-| ))+)(.+)$`, 'i'), ONLYMODS = new RegExp(`^(?:${MODALL})(?:(?: and | plus | \\+ |\\+| )(?:${MODALL}))*$`, 'i');
const modOf = (s) => Object.keys(W.MODS).find((k) => re(W.MODS[k]).test(s));
function mods(s) { const out = []; let rest = s.trim() + ' '; const one = new RegExp(`^(${MODALL})(?: and | and$| plus | then | with | in | \\+ ?|\\+|-| |$)`, 'i'); while (rest) { const m = rest.match(one); if (!m) return null; const k = modOf(m[1]); if (!out.includes(k)) out.push(k); rest = rest.slice(m[0].length).replace(/^\s+/, '').replace(/^(?:and|plus|then|with|in|\+|-) *$/, ''); } return out; }
const keyName = (k) => (k === '+' ? 'plus' : k);
function keys(s) { // -> { combo, sure }
  s = tidyKey(s).replace(/ (?:together|at the same time|at once|combination|combo|shortcut|keys|buttons)$/, '').replace(/^(?:the |just |only )+/, '').replace(/^(?:keys?|combination|shortcut) /, '');
  const single = oneKey(s); if (single && (single.sure || !CHORD.test(s))) return { combo: single.k, sure: single.sure, digit: single.digit, mark: single.mark };
  const c = s.match(CHORD); if (c) { const m = mods(c[1]), k = oneKey(c[2], true); if (m && k) return { combo: [...m, keyName(k.k)].join('+'), sure: true, chord: true }; }
  if (ONLYMODS.test(s) && / /.test(s)) { const m = mods(s); if (m && m.length > 1) return { combo: m.join('+'), sure: true, chord: true }; }
  if (single) return { combo: single.k, sure: single.sure, digit: single.digit, mark: single.mark };
  return null;
}

// ---- Targets: what to act on ------------------------------------------------------------
const KIND_OF = new Map(); for (const [k, [names]] of Object.entries(KIND)) for (const n of names.split('|')) KIND_OF.set(n, k);
const KINDS = longest([...KIND_OF.keys()].join('|')), ORDS = longest(Object.keys(W.ORD).join('|'));
const PLACE_V = { top: 0.06, upper: 0.2, bottom: 0.94, lower: 0.8, middle: 0.5, center: 0.5, centre: 0.5, central: 0.5 }, PLACE_H = { left: 0.04, right: 0.96, middle: 0.5, center: 0.5, centre: 0.5 };
const AREA = '(?:the |this |my |your )?(screen|window|page|display|monitor|desktop|video|player|app|map|image)';
function place(s) { // "top right corner", "middle of the screen", "anywhere"
  s = s.toLowerCase().replace(/^(?:(?:on|at|in|to|near|towards?) )?(?:the |a |any )?/, '').replace(/^(?:very |exact |dead |absolute )/, '');
  let m = s.match(re(`(?:anywhere|(?:anywhere|somewhere) (?:empty|blank|else)|somewhere|any ?place|any spot|random spot|empty (?:space|area|spot)|blank (?:space|area|spot)|screen|window|page|display)(?: (?:on|in) ${AREA})?`)); if (m) return { x: 0.5, y: 0.5, of: m[1] || 'window', sure: !/^(?:window|page|display)$/.test(s) };
  m = s.match(re(`(${NW}) ?(?:%|percent) (?:from the left|across)(?: and)? (${NW}) ?(?:%|percent) (?:from the top|down)`)); if (m) return { x: num(m[1]) / 100, y: num(m[2]) / 100, of: 'screen', sure: true };
  m = s.match(re(`(?:(top|upper|bottom|lower|middle|center|centre)[ -]?)?(?:(left|right|middle|center|centre)(?:[ -]?hand)?)?(?:[ -]?(most))?(?: ?(corner|side|edge|part|half|area|portion|section|end))?(?: (?:of|on|in) ${AREA})?`)); if (!m || (!m[1] && !m[2])) return null;
  if (m[3]) return null; const one = (m[1] ? 1 : 0) + (m[2] ? 1 : 0) === 1, mid = /^(middle|center|centre)$/i.test(m[1] || m[2]);
  return { x: PLACE_H[m[2]] ?? 0.5, y: PLACE_V[m[1]] ?? 0.5, of: m[5] || 'screen', sure: !one || mid || !!m[4] || !!m[5] };
}
const regionOf = (s) => { const v = /top|upper/i.test(s) ? 'top' : /bottom|lower/i.test(s) ? 'bottom' : '', h = /left/i.test(s) ? 'left' : /right/i.test(s) ? 'right' : '', c = !v && !h && /middle|cent/i.test(s) ? 'middle' : ''; return [v, h, c].filter(Boolean).join(' '); };
const lead = (s) => s.trim().replace(/^(?:(?:on|onto|at|to) )?(?:(?:the|a|an|that|this|my|your|some|its) )?/i, '').trim();
const HERE = re('here|it|this|that|there|this one|that one|right here|this spot|the mouse|where (?:the|my) (?:mouse|cursor|pointer) is|at (?:the )?(?:cursor|mouse|pointer)(?: position)?|current position|the cursor');
function target(raw, deep = 0) {
  const full = raw.trim().replace(/^(?:(?:on|onto|at|to) )?(?:(?:the|a|an) )?/i, '').trim(), short = lead(raw); if (HERE.test(raw.trim()) || HERE.test(full)) return { here: true };
  const T = { text: short, full }; if (!full) return null;
  const p = place(raw.trim()); if (p && p.sure) return { place: p }; if (p) T.placeElse = p;
  let m = full.match(re(`(?:(?:coordinates?|position|point|pixels?) )?(\\d{1,4})(?:, ?| | by | and )(\\d{2,4})`)); if (m) return { xy: [Number(m[1]), Number(m[2])] };
  // "N pixels left of X"
  m = full.match(re(`(?:(${NW}) (?:pixels?|px) |just |slightly |a (?:bit|little)(?: bit)? )(?:to the )?(left|right|above|below|under|over|up|down)(?: from| of| to)? (.+)`)); if (m && deep < 2) return { full, off: m[2].toLowerCase(), px: num(m[1]) || 30, to: target(m[3], deep + 1) };
  let s = short;
  m = s.match(re(`(.+?) (?:(?:that|which) (?:says|reads|is called|is named|is labell?ed)|called|named|labell?ed|saying|with the (?:text|label|name)) (.+)`)); if (m && KIND_OF.has(lead(m[1]).toLowerCase())) return { ...T, kind: KIND_OF.get(lead(m[1]).toLowerCase()), text: lead(m[2]) };
  // where on the screen: "... at the top right", "... in the taskbar"
  m = s.match(re(`(.+?) (?:on|in|at|from|near)(?: the)? (?:(top|bottom|upper|lower|middle|center)?[ -]?(left|right|middle|center)?(?: ?hand)?(?: (?:corner|side|edge|part|half|area|end))?)(?: (?:of|on|in) ${AREA})?`)); if (m && (m[2] || m[3])) { T.region = regionOf(`${m[2] || ''} ${m[3] || ''}`); s = m[1]; }
  m = s.match(re('(.+?) (?:on|in|from|at)(?: the)? (?:windows )?(task ?bar|system tray|tray|title ?bar|desktop)(?: area)?')); if (m) { T.zone = /desktop/i.test(m[2]) ? 'desktop' : /title/i.test(m[2]) ? 'title' : 'taskbar'; s = m[1]; }
  // compared with something else: "gear beside Search", "below Search", "checkbox for Remember me"
  if (deep < 3 && !new RegExp(`^(?:${ORDS.split('|').filter((o) => / /.test(o)).join('|')}) `, 'i').test(s)) {
    let best = null; for (const [dir, words] of Object.entries(REL)) { const r = new RegExp(`(?:^|(?<= ))(?:${longest(words)})(?= )`, 'i').exec(s); if (r && (r.index > 0 || !['in', 'of'].includes(dir)) && !(['in', 'of'].includes(dir) && KIND_OF.has(s.slice(r.index + r[0].length).trim().toLowerCase()) && !/ (?:the|a|this) /i.test(raw.slice(raw.toLowerCase().lastIndexOf(r[0].toLowerCase())))) && (!best || r.index < best.at || (r.index === best.at && r[0].length > best.len))) best = { dir, at: r.index, len: r[0].length }; }
    if (best) { const a = lead(s.slice(0, best.at).replace(/\b(?:is|that is|thats|that's|which is|just|right|located|present|directly|immediately)\s*$/i, '')), b = s.slice(best.at + best.len).trim(); if (b) return { ...T, ...describe(a), rel: best.dir, to: target(b, deep + 1) }; }
  }
  return { ...T, ...describe(s) };
}
function describe(s) { // name, kind, ordinal and colour, e.g. "second red play button"
  const o = { text: s }; let m; if (!s) return { text: '' };
  if ((m = s.match(new RegExp(`^(left|right|top|bottom)[ -]?most\\b ?`, 'i')))) { o.most = m[1].toLowerCase(); s = s.slice(m[0].length); }
  if ((m = s.match(new RegExp(`^(?:the )?(${ORDS})(?: |$)`, 'i'))) && !/^(?:top|bottom|initial|final)$/i.test(s)) { o.nth = W.ORD[m[1].toLowerCase()]; s = s.slice(m[0].length); }
  if ((m = s.match(new RegExp(`^(.+?) (?:number |no\\.? |#)(${NW})$`, 'i'))) && num(m[2])) { o.nth = num(m[2]); s = m[1]; }
  if ((m = s.match(new RegExp(`^(?:the )?(?:(?:big|small|large|little|tiny|round|circular|square|huge|main|light|dark) )*(${W.COLORS})(?: colou?r(?:ed)?)? (?=.)`, 'i')))) { o.color = m[1].toLowerCase(); s = s.slice(m[0].length); }
  s = s.replace(/^(?:big|small|large|little|tiny|round|circular|huge) (?=.)/i, '');
  if ((m = s.match(new RegExp(`^(.*?)(?:^| )(${KINDS})$`, 'i')))) { o.kind = KIND_OF.get(m[2].toLowerCase()); o.kindWord = m[2].toLowerCase(); s = m[1].trim(); } // "play button"
  else if ((m = s.match(new RegExp(`^(button|link|tab|icon|text|word|words|checkbox|option|file|folder) (?:for |of )?(.+)$`, 'i')))) { o.kind = KIND_OF.get(m[1].toLowerCase()); o.kindWord = m[1].toLowerCase(); o.kindFirst = true; s = m[2]; } // "button play"
  o.text = s.replace(/^(?:the|a|an) /i, '').trim();
  if (!o.text && o.kind && o.nth === undefined && !o.color && !o.most) { o.text = o.kindWord; o.kindOnly = true; } // "click documents" may be its name
  return o;
}

// ---- Phrases with one fixed meaning -------------------------------------------------------
const THE = '(?:the |this |my |that |current |a )?', WIN = '(?:window|windows|app|application|program|screen)';
const run = (id, args) => ({ id: 'run', cmd: id, args: args || {} });
const key = (combo, times, say) => ({ id: 'key', combo, times: times || 1, ...(say ? { say } : {}) });
const media = (what) => ({ id: 'media', what });
const MEDIA = '(?:song|track|music|video|episode|movie|show|film|clip|audio|media|playback|player|podcast|it|that|this)';
const FIXED = [
  ['stop listening|pause listening|stop hearing|go to sleep mode|mute yourself|stop voice control|turn off voice control', { id: 'pause' }], ['start listening|resume listening|wake up|start voice control|listen again|continue listening', { id: 'resume' }],
  [`(?:show|display|put|give me)(?: me)?(?: the| all)?(?: the)? (?:numbers|labels|hints|tags|numbering)(?: on (?:the )?screen| everywhere)?|number everything|label everything|numbers on`, { id: 'numbers' }],
  ['(?:show|open|display)(?: me)?(?: the| a)? (?:grid|mouse grid)|mouse grid|grid on', { id: 'grid' }],
  ['(?:hide|remove|clear|close)(?: the)? (?:numbers|labels|hints|grid|mouse grid|tags)|never ?mind|forget it|leave it|numbers off|grid off', { id: 'clear' }], ['cancel', { id: 'cancel' }],
  ['yes|yeah|yep|yup|correct|that one|yes that one|yes please|right that one', { id: 'yes' }],
  ['repeat|repeat that|do (?:it|that) again|again please|same again|one more time|repeat (?:the )?last (?:command|action)|once more|do the same(?: thing)?(?: again)?', { id: 'repeat' }],
  ['stop|stop it|stop that|stop scrolling|stop moving|halt|freeze|enough|stop there', { id: 'stop' }],
  ['(?:cancel|remove|drop|delete|forget|undo|skip) (?:the |my )?(?:last|previous|next|that|this) (?:one|command|task|action|step)|cancel (?:that|it|this)|not that(?: one)?|no not that(?: one)?|don\'t do that|do not do that', { id: 'unqueue' }], ['(?:clear|empty|cancel|drop|delete) (?:the |my )?(?:queue|list of commands|commands|all commands|waiting commands)|cancel (?:everything|all(?: of (?:it|them))?)|stop (?:everything|all(?: of (?:it|them))?)|forget (?:everything|all of it)', { id: 'stop' }], ['(?:show |what(?:\'s| is) (?:in )?)(?:the |my )?(?:queue|waiting|next in line|pending)(?: commands)?', { id: 'queue' }],
  // windows
  [`(?:minimi[sz]e|minimi[sz]ed|hide|put down)(?: ${THE}(?:${WIN}|it))?`, { id: 'state', to: 'min' }], [`(?:maximi[sz]e|maximi[sz]ed|enlarge)(?: ${THE}(?:${WIN}|it))?|make (?:it|${THE}window) (?:big|bigger|full size|large)`, { id: 'state', to: 'max' }],
  [`(?:restore|un ?maximi[sz]e|restore down)(?: ${THE}(?:${WIN}|it))?|make (?:it|${THE}window) (?:small|smaller)`, { id: 'state', to: 'restore' }],
  [`(?:${V.close})(?: (?:the |this |that |my |current )?(?:${WIN}|it|this|that))?`, { id: 'close' }],
  [`(?:minimi[sz]e|hide) (?:all(?: ${THE}?(?:windows|apps|applications|of them))?|everything)|(?:show|go to|see|open)(?: me)? ${THE}desktop|clear the screen`, run('show_desktop')],
  ['(?:restore|bring back|unhide|un ?minimi[sz]e|show)(?: all)?(?: the)? (?:all windows|windows|everything)', run('restore_minimized')],
  [`(?:switch|change|next|swap|toggle|other|previous|last)(?: to)?(?: the| my)?(?: next| other| previous| last)? (?:windows?|apps?|applications?|programs?)|go to (?:the )?(?:next|other|previous|last) (?:window|app|application)`, { id: 'nextwin' }],
  ['task view|(?:show|open)(?: me)?(?: the)? task view', key('win+tab', 1, 'Task view')], ['(?:show|open|list)(?: me)?(?: the)?(?: all)?(?: the| my| open)* (?:all windows|open windows|windows|open apps)|(?:show|see) what(?:\'s| is) open|what (?:all )?(?:applications|apps|windows) are open|list (?:all )?(?:the )?(?:open )?(?:windows|applications|apps)', { id: 'listwin' }],
  [`(?:snap|move|put|dock|send|push|tile)(?: ${THE}(?:window|app|it|this|that))?(?: to)?(?: the)? (left|right)(?: (?:side|half)(?: of the screen)?)?`, (m) => run(`snap_${m[1].toLowerCase()}`), (m, s) => /^(?:snap|dock|tile)/i.test(s) || /window|app|it|this|that|side|half/i.test(s)],
  [`(?:move|send|put|throw|take)(?: ${THE}(?:window|app|it|this|that))?(?: to)?(?: the| my)? (?:other|second|next|another|external) (?:monitor|screen|display)`, run('move_window_next_monitor')],
  ['(?:create |open |make )?(?:a )?new (?:virtual )?desktop', run('new_virtual_desktop')], ['(?:go to |switch to )?(?:the )?next (?:virtual )?desktop', run('next_virtual_desktop')], ['(?:go to |switch to )?(?:the )?previous (?:virtual )?desktop', run('previous_virtual_desktop')], ['close (?:the |this )?(?:virtual )?desktop', run('close_virtual_desktop')],
  // Windows itself
  ['(?:open|show|launch|go to|bring up)?(?: ?the| ?me the)? ?(?:start menu|windows menu|windows start(?: menu)?)|(?:open|show|launch|close) (?:the )?(?:start|windows)', key('win', 1, 'Start menu')],
  ['(?:open|launch|show)(?: the)? (?:file )?(?:explorer|file manager|files|my files|file explorer)|file (?:explorer|manager)', key('win+e', 1, 'File Explorer')],
  ['(?:open|launch|show|go to)(?: the)? (?:windows|system|pc|laptop|computer) settings', key('win+i', 1, 'Windows Settings')], ['(?:open|launch|show)(?: the)? task manager|task manager', key('ctrl+shift+esc', 1, 'Task Manager')],
  ['(?:open|show|see|check)(?: the| my| me the)? (?:notifications?|notification cent(?:er|re)|action cent(?:er|re)|quick settings)', key('win+a', 1, 'notifications')],
  ['(?:open|show)(?: the| my)? clipboard(?: history)?|clipboard history', key('win+v', 1, 'clipboard history')], ['(?:open|show)(?: the)? (?:emojis?|emoji (?:panel|picker|keyboard|list))|emoji (?:panel|picker|keyboard)', key('win+.', 1, 'emoji panel')], ['(?:open|show)(?: the)? run(?: dialog| box| command| window)?|run dialog', key('win+r', 1, 'Run')],
  ['(?:open|show)(?: the)? (?:windows search|search menu|taskbar search)|windows search|search windows|search (?:the |my )?(?:laptop|computer|pc)', key('win+s', 1, 'Windows search')], ['(?:open|show)(?: the)? (?:power (?:user )?menu|quick link menu)', key('win+x')], ['(?:take (?:a )?|start (?:a )?)?(?:snip|screen snip|snipping tool|partial screen ?shot)|(?:open|launch)(?: the)? snipping tool|snip (?:the )?screen', key('win+shift+s', 1, 'screen snip')],
  ['(?:project|projection|display mode|projector)(?: menu| options)?|(?:open|show)(?: the)? project(?:ion)? menu', key('win+p')],
  [`(?:take |capture |grab |save |click )?(?:a |the )?(?:screen ?shot|screen capture|screen grab)(?: of (?:the |my )?screen| on my screen| please)?|capture (?:the |my )?screen|print (?:the )?screen`, run('save_screenshot')], [`lock(?: ${THE}(?:laptop|computer|screen|pc|system))?|lock it`, run('lock_screen')],
  ['(?:what(?:\'s| is) the time|what time is it|tell me the time|time please|what(?:\'s| is) (?:the |today\'s )?date(?: today)?|what day is it)(?: now| right now)?', run('get_date_time')], ['(?:what(?:\'s| is)|how much|check|show|tell me)(?: is)?(?: the| my| me the)? (?:laptop )?battery(?: level| percentage| status| left| is left)?|how much (?:battery|charge)(?: is| do i have)?(?: left| remaining)?', run('get_battery')],
  ['(?:turn on|switch on|enable|start|connect)(?: the| my)? (?:bluetooth|blue tooth)|(?:bluetooth|blue tooth) on', run('set_bluetooth', { on: true })], ['(?:turn off|switch off|disable|stop)(?: the| my)? (?:bluetooth|blue tooth)|(?:bluetooth|blue tooth) off', run('set_bluetooth', { on: false })], ['(?:turn|switch) on(?: the| my)? (?:wi-?fi|wi fi)|enable wi-?fi|wi-?fi on', run('set_wifi', { on: true })], ['(?:turn|switch) off(?: the| my)? (?:wi-?fi|wi fi)|disable wi-?fi|wi-?fi off', run('set_wifi', { on: false })],
  ['(?:turn on|switch on|enable|use|switch to|go)(?: the)? (?:dark|night) (?:mode|theme)|dark mode(?: on)?', run('set_dark_mode', { dark: true })], ['(?:turn off|switch off|disable)(?: the)? (?:dark|night) (?:mode|theme)|(?:turn on |switch to |enable |use )?(?:the )?light (?:mode|theme)(?: on)?|dark mode off', run('set_dark_mode', { dark: false })],
  // tabs and pages
  ['(?:open |create |make |start |add )?(?:a |one |another )?(?:new|fresh|blank|another) tab|open tab|add tab', key('ctrl+t', 1, 'new tab')], [`(?:${V.close}|remove)(?: ${THE}| one )?tab`, key('ctrl+w', 1, 'closed the tab')],
  ['(?:re ?open|restore|undo close|bring back|open)(?: the| my)?(?: last| closed| recently| previous| old| last closed| recently closed)* ?tab', key('ctrl+shift+t', 1, 'reopened the tab'), (m, s) => !/^open tab$/i.test(s)],
  ['(?:(?:go to|switch to|switch|move to|open|show|change)(?: the)? )?(?:next|right|other) tab|(?:switch|change) tabs?|tab right|switch (?:the|my) tabs?', key('ctrl+tab', 1, 'next tab')], ['(?:(?:go to|switch to|switch|move to|open|show|change|go back to)(?: the)? )?(?:previous|prev|left|last used) tab|tab left|back (?:a|one) tab', key('ctrl+shift+tab', 1, 'previous tab')],
  ['(?:duplicate|copy)(?: the| this)? tab', { id: 'seq', of: [key('ctrl+l'), key('alt+enter')] }],
  ['(?:open |create |start )?(?:a )?new (?:browser |chrome |edge )?window', key('ctrl+n', 1, 'new window')], ['(?:open |start |go )?(?:a |an )?(?:new )?(?:incognito|in cognito|private|inprivate)(?: mode)?(?: window| tab| browser| page)?', key('ctrl+shift+n', 1, 'private window')],
  [`(?:refresh|reload|reloaded|refreshed)(?: ${THE}(?:page|tab|site|website|screen|it|browser))?|load (?:the page |it )?again`, key('f5', 1, 'refreshed')], [`hard (?:refresh|reload)`, key('ctrl+shift+r')],
  ['(?:go |navigate |take me |move )(?:one page |a page )?back(?:wards?)?(?: (?:one |a )?page| once| to (?:the )?(?:previous|last) (?:page|screen|one))?|(?:go to |open )?(?:the )?(?:previous|last) page|back page', { id: 'back' }], ['(?:go |navigate |move )(?:one page |a page )?forwards?(?: (?:one |a )?page| once)?|(?:go to )?(?:the )?next page', { id: 'forward' }],
  ['(?:go to |focus |open |click |select |click on )?(?:the )?(?:address bar|url bar|url|search or url bar|omnibox)', key('ctrl+l', 1, 'address bar')], ['bookmark(?: this| the)?(?: page| tab| site)?|add(?: a)? bookmark|save (?:this )?page as (?:a )?bookmark', key('ctrl+d', 1, 'bookmark')], ['(?:open |show )(?:the |my )?(?:browser )?history|browser history', key('ctrl+h', 1, 'history')], ['(?:open |show )(?:the |my )?(?:browser )?downloads(?: list| page)?|browser downloads', { id: 'downloads' }], ['(?:open |show )?(?:the )?(?:developer|dev) tools|inspect(?: element| page)?', key('f12')],
  ['zoom in(?: (?:the )?(?:page|screen))?|(?:make|increase)(?: the)? (?:text|font|everything|page|it) (?:bigger|larger|size)|zoom in (?:a )?(?:bit|little)', key('ctrl+=', 1, 'zoomed in')], ['zoom out(?: (?:the )?(?:page|screen))?|(?:make|decrease)(?: the)? (?:text|font|everything|page|it) (?:smaller|tinier)|zoom out (?:a )?(?:bit|little)', key('ctrl+-', 1, 'zoomed out')], ['(?:reset|normal|default|actual)(?: the)? (?:zoom|size)|zoom reset|zoom (?:to )?normal', key('ctrl+0', 1, 'normal zoom')],
  // editing
  ['copy(?: (?:that|this|it|the (?:text|selection|selected text|file)|selected text|selection|to clipboard))?', key('ctrl+c', 1, 'Copied')], ['cut(?: (?:that|this|it|the (?:text|selection|selected text|file)|selection))?', key('ctrl+x', 1, 'Cut')], ['paste(?: (?:that|this|it|here|the text|it here|that here|the (?:copied )?text|from clipboard))?', key('ctrl+v', 1, 'Pasted')], ['paste (?:as |without )(?:plain text|formatting|text only)|plain paste', key('ctrl+shift+v', 1, 'Pasted as plain text')],
  ['copy (?:all|everything)(?: of it)?', { id: 'seq', of: [key('ctrl+a'), key('ctrl+c', 1, 'Copied everything')] }],
  [`undo(?: (?:that|this|it|last|the last (?:action|change|thing)|one|once))?|reverse that`, key('ctrl+z', 1, 'Undone')], ['redo(?: (?:that|this|it))?', key('ctrl+y', 1, 'Redone')], ['(?:select|highlight|mark|choose) (?:all|everything)(?: (?:the |of )?(?:text|files|items|it))?|select all of (?:it|them)', key('ctrl+a', 1, 'Selected all')],
  [`save(?: ${THE}(?:it|that|this|file|document|doc|changes|work|page|sheet|project))?`, key('ctrl+s', 1, 'Save')], ['save (?:it |this |the file |file )?as', key('ctrl+shift+s', 1, 'Save as')], [`print(?: ${THE}(?:page|document|file|it|this))?`, key('ctrl+p', 1, 'Print')], [`find|(?:open |show )(?:the )?find(?: box| bar)?|find (?:in|on) (?:the |this )?page`, key('ctrl+f', 1, 'Find')], ['find next|next match|next (?:search )?result', key('f3', 1, 'next match')], ['find previous|previous match', key('shift+f3', 1, 'previous match')], ['(?:open |show )?(?:the )?(?:find and replace|replace)(?: box| dialog)?', key('ctrl+h', 1, 'Replace')],
  ['(?:make (?:it|this|that|the text) )?bold(?: (?:it|this|that|text))?', key('ctrl+b', 1, 'Bold')], ['(?:make (?:it|this|that|the text) )?italics?(?: (?:it|this|that|text))?', key('ctrl+i', 1, 'Italic')], ['underline(?: (?:it|this|that|text))?|make (?:it|this|that) underlined?', key('ctrl+u', 1, 'Underline')],
  ['(?:scratch|erase|undo|delete|remove|strike) (?:that|what i (?:just )?(?:typed|said)|the last (?:thing|bit|part|sentence))', { id: 'scratch' }], ['delete (?:it|this|the (?:selection|selected text|selected|file|selected files?|item)|selected|this file|these files|these)', key('delete', 1, 'Delete')],
  ['(?:select|highlight|mark) (?:this |the |that |current )?word', { id: 'edit', what: 'select word' }], ['(?:select|highlight|mark) (?:the |this |that |current |whole |entire )*line', { id: 'edit', what: 'select line' }], ['(?:select|highlight|mark) (?:the |this |that |current |whole |entire )*paragraph', { id: 'edit', what: 'select paragraph' }], ['(?:delete|remove|erase|clear) (?:the |this |that |current |whole |entire )*line', { id: 'edit', what: 'delete line' }],
  ['(?:delete|remove|erase) (?:the |this |that )?(?:last |previous )?word', key('ctrl+backspace', 1, 'Deleted the word')], ['(?:delete|remove|erase) (?:the |this |that )?(?:last |previous )?(?:letter|character)', key('backspace', 1, 'Deleted a letter')],
  [`(?:go to |move to |jump to |cursor to )?(?:the )?end of (?:the |this )?line`, key('end')], [`(?:go to |move to |jump to |cursor to )?(?:the )?(?:start|beginning) of (?:the |this )?line`, key('home')], [`(?:go to |move to |jump to |cursor to )(?:the )?end of (?:the |this )?(?:document|file|text|doc)`, key('ctrl+end')], [`(?:go to |move to |jump to |cursor to )(?:the )?(?:start|beginning|top) of (?:the |this )?(?:document|file|text|doc)`, key('ctrl+home')], ['next word', key('ctrl+right')], ['previous word', key('ctrl+left')],
  ['(?:new|next) line|line break|go to (?:the )?next line', key('enter', 1, 'New line')], ['new paragraph', key('enter', 2, 'New paragraph')], ['(?:go to |move to )?(?:the )?next (?:field|box|input|text box)|tab over', key('tab', 1, 'next field')], ['(?:go to |move to )?(?:the )?previous (?:field|box|input|text box)', key('shift+tab', 1, 'previous field')],
  [`(?:${V.down.split('|')[0]}|clear|empty|erase|wipe)(?: out)?(?: ${THE}(?:text|field|box|input|search|search box|search bar|text box|it|everything|all|all the text|typed text))?|clear (?:all|everything)|(?:delete|remove|erase) (?:everything|all(?: (?:the )?text)?|all of it)`, { id: 'clearfield' }, (m, s) => !/^decrease/i.test(s)],
  ['rename(?: (?:it|this|that|the file|this file|the folder|file|folder))?', key('f2', 1, 'Rename')], ['(?:create |make )?(?:a )?new folder', { id: 'newfolder' }], ['(?:go )?up (?:a |one )(?:folder|level)|parent folder|go to (?:the )?parent folder', key('alt+up', 1, 'parent folder')], ['(?:show |open )?(?:the )?(?:file )?properties', key('alt+enter', 1, 'Properties')],
  ['(?:send|submit|post|send it|submit it|send (?:the |this |that )?(?:message|email|mail|reply|text)|submit (?:the |this )?(?:form|answer)|post it|send that|send this)', { id: 'send' }],
  // popups
  ['(?:close|dismiss|hide|remove|cancel|get rid of|clear)(?: the| this| that| any)? (?:pop ?ups?|pop-ups?|dialog(?:ue)?(?: box)?|dialog box|modal|message box|banner|overlay|notification|alert|prompt|notice|menu|ad|advertisement|panel|toast|card|suggestion|tooltip)|dismiss(?: (?:it|this|that))?|no thanks|not now|maybe later|got it', { id: 'dismiss' }],
  ['(?:accept|allow|agree to|agree|ok)(?: the| all| all the)?(?: cookies?| cookie (?:banner|popup|notice))(?: all)?|accept all(?: cookies)?|accept cookies', { id: 'cookies', yes: true }], ['(?:reject|decline|deny|refuse|disallow|no)(?: the| all| all the)? cookies?|reject all(?: cookies)?|only necessary cookies', { id: 'cookies', yes: false }],
  // media
  [`(?:pause|paws|pose|positive)(?: (?:the |this |my )?${MEDIA})?|stop (?:the |this |my )?(?:song|track|music|video|episode|movie|show|playback|audio|player|playing)`, media('pause'), (m, s) => !/^(?:pose|positive|paws)/i.test(s)], [`(?:play|resume|un ?pause|continue|keep playing|continue playing|start playing|carry on)(?: (?:the |this |my )?(?:${MEDIA}|again))?|start (?:the |this )?(?:song|track|music|video|episode|movie|playback)`, media('play'), (m, s) => !/^(?:continue|carry on)$/i.test(s)], ['play ?(?:/|or|and)? ?pause', media('playpause')],
  ['(?:play |go to |skip to |watch |start |switch to |open )?(?:the )?next (?:song|track|music|one)|skip (?:this |the )?(?:song|track|one|music)|skip|play next|next (?:song|track) please|change (?:the |this )?(?:song|track|music)', media('next')], ['(?:play |go to |go back to |switch to )?(?:the )?(?:previous|last|prev) (?:song|track|music|one)(?: again)?|play previous', media('previous')],
  ['(?:play |go to |skip to |watch |start |open )?(?:the )?next (?:episode|video|part|short|reel|clip|movie)|skip (?:this )?(?:episode|video)', media('nextep')], ['(?:play |go to |go back to |watch )?(?:the )?(?:previous|last|prev) (?:episode|video|part|short|reel|clip|movie)', media('prevep')], ['next', media('nextany')], ['previous', media('prevany')],
  ['skip (?:the |this )?(?:intro|introduction|opening|opening song|theme song|title song)', { id: 'skipbtn', what: 'intro' }], ['skip (?:the |this )?(?:recap|summary)', { id: 'skipbtn', what: 'recap' }], ['skip (?:the |this )?(?:credits|outro|ending)', { id: 'skipbtn', what: 'credits' }], ['skip (?:the |this |these )?(?:ads?|advert|advertisements?|add|adds|commercials?)', { id: 'skipbtn', what: 'ad' }],
  [`(?:go |enter |make (?:it |this |the video )?|open |view |click |click on |press |turn on |switch to |watch in |put (?:it |the video )?(?:in|on) )?(?:the )?(?:full ?screen|full size screen)(?: mode| view| button| icon| the video| video| it)?(?: on)?|toggle full ?screen|maximi[sz]e (?:the )?video`, media('full')], [`(?:exit|leave|close|quit|get out of|come out of|end|turn off|stop|undo|cancel|minimi[sz]e)(?: the| from)? full ?screen(?: mode| view)?|un ?full ?screen|minimi[sz]e (?:the )?video`, media('unfull')],
  ['(?:theatre|theater|cinema)(?: mode| view)?|(?:turn on |enter |toggle )(?:theatre|theater|cinema) mode', media('theater')], ['(?:mini ?player|picture in picture|pip)(?: mode)?|(?:open|toggle|turn on|start|go to) (?:the )?(?:mini ?player|picture in picture)', media('mini')],
  [`(?:mute|silence|muted|mute it|shut up|be quiet)(?: ${THE}?(?:sound|volume|audio|laptop|computer|it|speakers?|music))?|turn off (?:the )?(?:sound|volume|audio)|sound off|volume off`, run('mute')], [`(?:un ?mute|unmuted|un mute)(?: ${THE}?(?:sound|volume|audio|laptop|computer|it|speakers?|music))?|turn on (?:the )?(?:sound|volume|audio)|sound on`, run('unmute')], ['(?:mute|unmute|un mute|turn (?:on|off))(?: the| my)? (?:mic|microphone|mike)|mic (?:on|off)', { id: 'clickname', names: ['Turn off microphone', 'Turn on microphone', 'Mute microphone', 'Unmute microphone', 'Mute', 'Unmute', 'Microphone'], icon: ['mic', 'mic_off'] }], ['(?:turn (?:on|off)|toggle)(?: the| my)? (?:camera|video camera|webcam)|camera (?:on|off)', { id: 'clickname', names: ['Turn off camera', 'Turn on camera', 'Start Video', 'Stop Video', 'Camera', 'Video'], icon: ['video', 'camera'] }],
  ["what(?:'s| is)(?: this| that)? (?:playing|song(?: is (?:this|playing))?)(?: right)?(?: now)?|which song is (?:this|playing)", run('now_playing')],
  ['(?:like|thumbs up)(?: (?:the |this |that )?(?:video|song|post|it|photo|track|comment|reel|short))', { id: 'clickname', names: ['like this video', 'like', 'thumbs up', 'favourite', 'favorite'], icon: ['thumbs_up', 'heart'] }], ['(?:dislike|thumbs down)(?: (?:the |this |that )?(?:video|song|post|it|track))', { id: 'clickname', names: ['dislike this video', 'dislike', 'thumbs down'], icon: ['thumbs_down'] }], ['subscribe(?: to)?(?: (?:the |this |that )?(?:channel|it))', { id: 'clickname', names: ['Subscribe', 'Subscribe to'] }],
  // the mouse where it is
  [V.click.split('|').filter((x) => /^(?:click|tap|left click|left-click|single click|mouse click)$/.test(x)).join('|'), { id: 'click', target: { here: true } }], ['clear (?:the |this |my )?search', { id: 'clearfield' }],
  ['(?:move|go|jump)(?: the cursor)? to (?:the )?(?:start|beginning)|(?:go|move) (?:all the way )?to (?:the )?(?:very )?top|(?:scroll )?(?:all the way )(?:up|to the top)|top of (?:the )?page|(?:go|scroll|jump|move|take me|get)(?: back)?(?: all the way)? (?:to )?(?:the )?(?:very )?top(?: of (?:the |this )?(?:page|list|screen|document))?|scroll (?:up )?to (?:the )?(?:beginning|start)(?: of (?:the )?page)?', { id: 'edge', dir: 'up' }], ['(?:scroll )?(?:all the way )(?:down|to the (?:bottom|end))|bottom of (?:the )?page|(?:go|scroll|jump|move|take me|get)(?: down)?(?: all the way)? (?:to )?(?:the )?(?:very )?(?:bottom|end|last)(?: of (?:the |this )?(?:page|list|screen))?', { id: 'edge', dir: 'down' }]
].map(([body, out, ok]) => ({ r: re(body), out, ok }));

// ---- Phrases with something to fill in ---------------------------------------------------------
const any = (v) => `(?:${longest(v)})`;
const DIR = { up: 'up|upwards?|upside|app|higher', down: 'down|downwards?|town|dawn|done|lower|below|don', left: 'left|leftwards?|to the left', right: 'right|rightwards?|to the right' };
const dirOf = (s) => (s ? Object.keys(DIR).find((d) => re(DIR[d]).test(s.trim())) : null), DIRS = longest(Object.values(DIR).join('|'));
const PCT = '(?: ?%| percent| per cent| percentage)?', VOL = '(?:the |my |laptop |system |computer |sound |speaker |video |music |song |movie |player )*(?:volume|sound|audio|loudness)', BRI = '(?:the |my |screen |display |laptop )*(?:brightness|screen brightness|display brightness)';
const level = (s) => { s = String(s).toLowerCase().trim().replace(/ ?(?:%|percent|per cent|percentage)$/, ''); if (/^(?:full|max|maximum|highest|the max|the maximum|hundred)$/.test(s)) return 100; if (/^(?:min|minimum|lowest|the minimum)$/.test(s)) return 0; if (/^(?:half|the middle|middle|medium)$/.test(s)) return 50; const n = num(s); return n !== null && n >= 0 && n <= 100 ? n : null; };
const LEVEL = `((?:the )?(?:full|max|maximum|highest|min|minimum|lowest|half|middle|medium)|${NW}${PCT})`;
const BIT = { bit: 2, lot: 15 }, AMOUNT = `(?: (?:by )?(a (?:tiny |little |small )?(?:bit|little|tad|notch)(?: more)?|slightly|little|bit|a lot(?: more)?|lots|much|far|way|more|further|again|fast|quickly|slowly|half (?:a )?(?:page|screen)|(?:one |a |an? (?:full |whole |entire ))(?:page|screen)|${NW}(?: times| time| pages?| screens?| lines?| steps?| notches)?|twice|thrice))?`;
function amount(s) { if (!s) return { notches: 5 }; s = s.toLowerCase(); if (/half/.test(s)) return { pages: 0.5 }; if (/^(?:one|an?)\b.*(?:page|screen)/.test(s)) return { pages: 1 }; const m = s.match(/^(.+?)(?: (times|time|pages?|screens?|lines?|steps?|notches))?$/), n = /twice/.test(s) ? 2 : /thrice/.test(s) ? 3 : num(m[1]); if (n !== null) return /page|screen/.test(m[2] || '') ? { pages: Math.min(n, 30) } : /line|step|notch/.test(m[2] || '') ? { notches: Math.min(n, 100) } : { notches: Math.min(n * 5, 100) }; return /bit|little|slight|tad|notch|slow/.test(s) ? { notches: BIT.bit } : /lot|much|far|way|fast|quick/.test(s) ? { notches: BIT.lot } : { notches: 5 }; }
const SEEKV = '(?:seek|seeks|sik|seat|jump|skip|go|move|fast ?forward|forward|rewind|scrub|take (?:it|the video|me)|play|start|drag|set|put|continue|bring (?:it|the video))', VID = '(?: ?(?:the |this )?(?:video|song|movie|episode|music|track|playback|seek ?bar|player|slider|it))?';
const FIELDK = 'field|box|text box|textbox|bar|search box|search bar|input|text field|input field|area|text area|column|form|cell|blank|address bar|message box|chat box|chat';
const click = (t, extra) => (t ? { id: 'click', target: t, ...extra } : null);
const typed = (text, extra) => ({ id: 'type', text, ...extra });
function typing(body) { // text, then maybe "in the search box" and "and press enter"
  let text = body.trim(), enter = false, m;
  if ((m = text.match(/^(.+?)[,.]? (?:and |then |and then )+(?:press |hit |tap |click )?(?:on )?(?:the )?(enter|return|send|submit|send it|submit it|search|go)(?: (?:key|button))?$/i))) { text = m[1]; enter = true; }
  const out = typed(text, enter ? { enter } : {});
  m = text.match(new RegExp(`^(.+) (?:in|into|in to|on|inside|to|under|for) (?:the |this |that |my |your |a )?(.*?)(?:^| )?(${FIELDK})$`, 'i')) || text.match(/^(.+) (?:into|in to|inside) (?:the |my |your )?(.+?)()$/i);
  if (m) { out.whole = text; out.text = m[1]; out.field = `${m[2]} ${m[3]}`.trim(); }
  return out;
}

// Things a player has that are on or off, and things it has a list for. Said any way round: "turn on X", "X off", "no X".
const SWITCHES = { captions: '(?:closed )?captions?|sub ?titles?|subs|cc', autoplay: 'auto ?play', loop: 'loop|looping|repeat mode', shuffle: 'shuffle|shuffling|random play' }, SWITCH = Object.values(SWITCHES).join('|'), switchOf = (w) => Object.keys(SWITCHES).find((k) => re(SWITCHES[k]).test(w));
const LISTS = { quality: '(?:video |picture |playback |stream(?:ing)? )?(?:quality|resolution)', subtitles: '(?:closed )?(?:captions?|sub ?titles?|subs)(?: language| track)?', audio: '(?:audio|sound|voice|dub|dubbing)(?: language| track)?|language' }, LIST = Object.values(LISTS).join('|'), listOf = (w) => Object.keys(LISTS).find((k) => re(LISTS[k]).test(w));
const LANG = 'english|hindi|japanese|spanish|french|german|italian|portuguese|korean|chinese|mandarin|cantonese|tamil|telugu|kannada|malayalam|marathi|bengali|gujarati|punjabi|urdu|arabic|russian|turkish|thai|indonesian|vietnamese|polish|dutch|swedish', RES = '(?:144|240|360|480|720|1080|1440|2160|4320) ?p?(?:60)?|[248] ?k|full hd|ultra hd|uhd|hd|sd', THING = '(?:video|song|movie|episode|show|track|playlist|album|clip|music)';
const option = (what, value) => ({ id: 'playeroption', what, value: value.toLowerCase().replace(/^(?:the )/, '') }), flip = (what, on) => ({ id: 'playerswitch', what, ...(on === undefined ? {} : { on }) });
const PLAYER = [
  [`(?:turn|switch|put) (on|off) (?:the |my )?(${SWITCH})|(?:turn|switch|put) (?:the |my )?(${SWITCH}) (on|off)`, (m) => flip(switchOf(m[2] || m[3]), /on/i.test(m[1] || m[4]))], [`(?:the )?(${SWITCH}) (on|off)`, (m) => flip(switchOf(m[1]), /on/i.test(m[2]))],
  [`(show|enable|display|add|start|hide|disable|remove|stop|no) (?:the |me the )?(${SWITCH})`, (m) => flip(switchOf(m[2]), !/hide|disable|remove|stop|no/i.test(m[1]))], [`(?:toggle )?(?:the )?(${SWITCH})`, (m) => flip(switchOf(m[1]))], [`(loop|repeat|shuffle) (?:the |this |my |these )?(?:${THING}s?|it|all)`, (m) => flip(/shuffle/i.test(m[1]) ? 'shuffle' : 'loop', true)],
  [`(mute|unmute|un mute) (?:the |this )?(?:${THING}|player|tab)`, (m) => flip('mute', !/^un/i.test(m[1]))],
  [`(?:(?:set|change|switch|put|make|turn|select|choose) )?(?:the |my )?(${LIST}) (?:to |in |into |as |on )?(?:the )?(${RES}|${LANG}|auto(?:matic)?|high(?:est)?|best|max(?:imum)?|low(?:est)?|worst|min(?:imum)?|original|off)`, (m) => (/^language$/i.test(m[1]) && !re(LANG).test(m[2]) ? null : option(listOf(m[1]), m[2]))],
  [`(?:(?:set|change|switch|turn on|show|enable|play|watch|use|select|choose|put on) )?(?:the |it |this |in |to |with )*(${LANG}) (subtitles?|captions?|subs|audio|dub|dubbing|sound|voice)`, (m) => option(/aud|dub|sound|voice/i.test(m[2]) ? 'audio' : 'subtitles', m[1])], [`(?:play|watch|listen to) (?:it |this |the ${THING} )?in (${LANG})`, (m) => option('audio', m[1])],
  [`(?:(?:play|watch|set|change|switch|put|show|give me|select|use) )?(?:it |this |the ${THING} )?(?:in |to |at |the |on )*(?:(${RES})(?: (?:quality|resolution|video))?|(highest|best|max(?:imum)?|lowest|worst|low|high|auto(?:matic)?) (?:quality|resolution))`, (m, s) => (m[2] || /^(?:play|watch|switch|set|change|put|show|select|use|give)|quality|resolution|\dp$/i.test(s) ? (re(RES).test(s) && !/p$|k$|hd|sd/i.test(s) ? null : option('quality', m[1] || m[2])) : null)],
  [`(?:(?:go to|skip to|jump to|play) )?(?:the )?(next|previous|last) (chapter|frame)`, (m) => media((/next/i.test(m[1]) ? 'next' : 'prev') + m[2].toLowerCase())], [`(?:go |step |move |skip )?(forward|ahead|back|backward)s? (?:one|a|1) frame|(?:go |step |move )(?:one|a) frame (forward|ahead|back|backward)s?`, (m) => media((/back/i.test(m[1] || m[2]) ? 'prev' : 'next') + 'frame')],
  [`how (?:much|long)(?: time)?(?: is| does it have)?(?: there)?(?: still)? (?:left|remaining)(?: (?:in|of|on) (?:the |this )?${THING})?|(?:time|how much time) (?:left|remaining)|when does (?:it|this|the ${THING}) (?:end|finish)`, () => ({ id: 'playerinfo', what: 'left' })], [`how long is (?:this|the|it)(?: ${THING})?|(?:what is the |${THING} )?(?:length|duration)(?: of (?:the|this) ${THING})?`, () => ({ id: 'playerinfo', what: 'length' })], [`(?:where are we|where am i|what(?:'s| is) the (?:current )?(?:time|position))(?: (?:in|of) (?:the |this )?(?:${THING}|player))`, () => ({ id: 'playerinfo', what: 'position' })],
  [`(?:save|bookmark|add) (?:this |the |it )?(?:${THING} )?(?:to|for|in|into) (?:the |my )?(?:watch ?later|watch ?list|list|my list|library|playlist|later|favou?rites)|save (?:this |the )${THING}`, () => ({ id: 'clickname', names: ['Save to playlist', 'Save to Watch later', 'Watch later', 'Add to Watchlist', 'Add to My List', 'Add to list', 'Add to library', 'Save', 'Add to favorites'], icon: ['bookmark'] })],
  [`(?:cast|stream|play|show|put) (?:it |this |the ${THING} )?(?:on|to) (?:the |my )?(?:tv|television|chromecast|big screen)|cast(?: (?:it|this|the ${THING}))?`, () => ({ id: 'clickname', names: ['Play on TV', 'Cast', 'Cast to device', 'Connect to a device', 'Google Cast'], icon: ['cast'] })],
  [`(?:skip|go|jump|forward|seek|move) (?:the ${THING} )?(?:all the way )?to (?:the )?(?:very )?end`, (m, s) => (/^(?:go|move|jump)/i.test(s) && !new RegExp(THING, 'i').test(s) ? null : { id: 'seek', pct: 0.985 })], [`(?:go|skip|jump|move|take (?:it|the ${THING})) (?:a (?:bit|little)(?: bit)?|slightly) (ahead|forward|back|backward)s?`, (m) => ({ id: 'seek', by: /back/i.test(m[1]) ? -10 : 10 })], [`(?:play|start|watch) (?:it|this|that|the ${THING}) (?:again|over)(?: again)?`, () => ({ id: 'seek', at: 0 })]
].map(([body, f]) => ({ r: re(body), f }));

// [pattern, what it means]. The first rule that returns something wins.
// Words that sound like another word: "quick on", "lick on" for "click on"; "dress", "price" for "press".
const bones = (w) => w.toLowerCase().replace(/ck|c|q/g, 'k').replace(/z/g, 's').replace(/(.)\1+/g, '$1').replace(/[aeiouyhw]/g, '');
function near(w, v) { const a = bones(w), b = bones(v); if (Math.abs(a.length - b.length) > 1 || a.length < 2) return false; let i = 0, j = 0, miss = 0; while (i < a.length || j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++miss > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } return true; }
const KNOWN = re(longest([V.click, V.choose, V.open, V.close, V.hover, V.type, V.search, V.find, V.drag, V.check, V.uncheck, V.hold, V.release, V.right, V.double, 'the|a|an|and|or|to|on|my|your|this|that|is|was|what|how|select|delete'].join('|').split('|').filter((w) => !/ /.test(w)).join('|')));
const RULES = [
  [`(?:wait|hold on|pause) (?:for )?(.+)`, (m, s) => { const d = duration(m[1].replace(/^(?:a )?(?:moment|bit|second)$/i, 'one second')); return d === null ? null : { id: 'wait', secs: Math.min(d, 600) }; }],
  // numbers on screen
  [`(?:(?:${longest(`${V.click}|${V.choose}`)}) )?(?:on )?(?:the )?(?:number |option |no )(${NW})`, (m) => ({ id: 'pick', n: num(m[1]), said: m[1] })],
  [`(${NW})`, (m) => ({ id: 'pick', n: num(m[1]), bare: true, said: m[1] })],
  [`(?:${longest(`${V.click}|${V.choose}`)}) (?:on )?(${NW}|to|too|for|won)`, (m) => ({ id: 'pick', n: num(m[1]) ?? { to: 2, too: 2, for: 4, won: 1 }[m[1].toLowerCase()], said: m[1] })],
  // keyboard
  [`(?:${longest(V.hold)}) (?:the )?(.+?)(?: (?:key|button))?(?: down)?(?: for (.+))?`, (m, s) => { if (/^keep\b/i.test(s) && !/^keep (?:pressing|holding)/i.test(s)) return null; const body = s.replace(/ for [^ ]+ [^ ]+$/i, (x) => (duration(x.slice(5)) === null ? x : '')); let k = null; for (const v of V.hold.split('|')) if (!k && body.toLowerCase().startsWith(v + ' ')) { const t = keys(body.slice(v.length + 1)); if (t && t.sure) k = t; } return k && k.sure ? { id: 'hold', combo: k.combo, secs: duration(m[2]) || 0 } : /^hold/i.test(s) && !/^(?:on|that|this|it|up|your|my|onto)\b/i.test(m[1]) && m[2] ? { id: 'click', target: target(m[1]), hold: duration(m[2]) || 1 } : null; }],
  [`(?:${longest(V.release)}) (?:the |all )?(.+?)(?: (?:key|button))?`, (m, s) => { if (/^lift/i.test(s)) return null; if (/^(?:it|everything|keys|all|them)$/i.test(m[1])) return { id: 'release' }; const k = keys(m[1]); return k && k.sure ? { id: 'release', combo: k.combo } : null; }],
  [`(?:${longest(V.press)}) (?:on )?(.+?)${COUNT}`, (m, s) => {
    let n = 1, k = null; const all = s.replace(new RegExp(`^(?:${longest(V.press)}) `, 'i'), ''), whole = keys(all); // all of it as a key first ("F 5", "control 3"), then as a key with a count ("down 5 times")
    if (whole && (whole.sure || !m[2])) k = whole; else { k = keys(m[1]); n = count(m[2], m[3]); if (k && m[2] && !/ (?:times?|x)$/i.test(s) && k.combo.length === 1) k = null; if (!k) { k = whole; n = 1; } }
    if (/ on /i.test(s.slice(0, 9)) && k && !k.chord && k.combo.length === 1 && !k.digit) k = { ...k, sure: false };
    if (!k) return null;
    if (k.digit !== undefined && k.sure) return { id: 'digit', n: k.digit, times: n };
    if (k.mark) return typed(k.combo, { literal: true });
    if (k.sure) return key(k.combo, n); // the rule: "press" + a key name is always that key
    return { id: 'click', target: target(all), else: key(k.combo, n) };
  }],
  [`([a-z]+) (?:the )?(.+)`, (m, s) => { // any misheard verb in front of something that can only be a key: "dress control c", "play left arrow"
    if (KNOWN.test(m[1]) || (keys(s) || {}).sure) return null; const k = keys(m[2]); return k && k.sure && !k.mark && (k.chord || /^f\d/.test(k.combo) || (/ /.test(m[2].trim()) && k.combo.length > 1) || (near(m[1], 'press') && k.combo.length > 2)) ? key(k.combo) : null;
  }],
  [`(?:${longest(V.press)}) (\\d{2,})`, (m) => typed(m[1], { literal: true })],
  [`(?:${longest(V.press)}) (?:the )?back(?: (button|icon|arrow))?`, (m) => ({ id: 'back', press: !m[1], button: !!m[1] })],
  [`(?:${longest(V.press)}|${longest(V.click)}) (?:on )?(?:the )?(play|pause|next|previous|stop|mute|unmute)(?: button| icon| key)?`, (m, s) => ({ id: 'click', target: target(s.replace(/^\S+ (?:on )?/i, '')), else: media({ play: 'play', pause: 'pause', next: 'next', previous: 'previous', stop: 'pause', mute: 'mute', unmute: 'mute' }[m[1].toLowerCase()]) })],
  [`(?:${longest(V.click)}) (?:on )?(?:the )?(enter|return|escape|space ?bar|backspace|back space)(?: key| button)?${COUNT}`, (m) => ({ id: 'click', target: { text: m[1], full: m[1], exact: true }, else: key(oneKey(m[1]).k, count(m[2], m[3])) })],
  // keys that work without "press"
  [`(enter|return|back ?space|space ?bar|space|delete|escape|tab|page up|page down|caps lock|(?:up|down|left|right) arrow|arrow (?:up|down|left|right)|f ?\\d{1,2})(?: key)?${COUNT}`, (m) => key(oneKey(m[1]).k, count(m[2], m[3]))],
  [`((?:control|ctrl|alt|shift|windows|win)(?: key)?(?: and | plus | ?\\+ ?|-| )(?:.+))`, (m) => { const k = keys(m[1]); return k && k.chord && k.sure ? key(k.combo) : null; }],
  // typing
  [`(?:in|into|inside) (?:the |my )?(.+?) (?:type|write|enter|put|fill in|input) (?:in )?(.+)`, (m) => ({ ...typing(m[2]), field: m[1] })],
  [`(?:${longest(V.type)}|spell|spell out) (?:the (?:letters|word|words|text|sentence|number|numbers|message) )?(?:in )?(all caps|in all caps|in capitals|capital letters?|caps|capital|in capital letters) (.+)`, (m) => typed(m[2].length === 1 || !/^capital$/i.test(m[1]) ? m[2].toUpperCase() : m[2][0].toUpperCase() + m[2].slice(1), { literal: true })],
  [`(?:spell|spell out|type (?:the )?letters?) ((?:\\S+ ?)+)`, (m) => { const l = m[1].trim().split(/\s+/).map((w) => oneKey(w, true)); return l.every((k) => k && k.k.length === 1) ? typed(l.map((k) => k.k).join(''), { literal: true }) : null; }],
  [`(?:${longest(V.type)}) (.+)`, (m, s) => (/^write click/i.test(s) ? null : typing(m[1]))],
  [`(?:enter|put|insert|add) (.+)`, (m, s) => { if (/^enter (?:full|the full)/i.test(s)) return null; const t = typing(m[1]); return t.field ? { ...t, strict: true } : /^enter/i.test(s) && !keys(m[1]) ? { ...t, strict: false } : null; }],
  [`(?:fill|fill in|fill up|fill out|populate) (?:in )?(?:the )?(.+?) (?:with|as) (.+)`, (m) => ({ ...typing(m[2]), field: m[1], replace: true })],
  [`(?:set|change|update|edit|replace) (?:the )?(.+?(?: (?:${FIELDK}))) (?:to|with|as) (.+)`, (m) => ({ ...typing(m[2]), field: m[1], replace: true })],
  [`(?:clear|empty|erase|wipe)(?: out)? (?:the |my )?(.+?)(?: (?:${FIELDK}))?`, (m, s) => ({ id: 'clearfield', field: s.replace(/^\S+(?: out)? /i, '').replace(/^(?:the|my) /i, '') })],
  [`paste (?:it |that |this )?(?:in|into|inside|in to) (?:the |my )?(.+)`, (m) => ({ id: 'seq', of: [click(target(m[1])), key('ctrl+v', 1, 'Pasted')] })],
  // search
  [`(?:search|look up|find|look for|search for) (?:for )?(.+?) (?:on|in|at|using|with) (google|youtube music|youtube|you tube|amazon|flipkart|wikipedia|google maps|maps|bing|github|reddit|netflix|spotify|the internet|the web|internet|the browser|browser|chrome|crunchyroll|twitter|linkedin|images|google images)`, (m) => ({ id: 'search', text: m[1], where: m[2].toLowerCase() })],
  [`(?:search|open) (google|youtube music|youtube|you tube|amazon|flipkart|wikipedia|google maps|maps|bing|github|reddit|netflix|spotify|the internet|the web)(?: and search)? for (.+)`, (m) => ({ id: 'search', text: m[2], where: m[1].toLowerCase() })],
  [`(?:google|google for|google search(?: for)?|web search(?: for)?|do a google search for|search the web for|search the internet for|search online for|search on google for) (.+)`, (m) => ({ id: 'search', text: m[1], where: 'google' })],
  [`(?:${longest(V.find)}) (?:for )?(.+?)(?: (?:on|in) (?:the |this )?(?:page|document|file|text))?`, (m, s) => (/^(?:find me|find out)\b/i.test(s) ? null : { id: 'find', text: m[1] })],
  [`(?:${longest(V.search)}) (?:for )?(.+)`, (m) => ({ id: 'search', text: m[1] })],
  // volume and brightness
  [`(?:(?:${longest(V.set)}) )?${VOL} (?:to |at |on |is |level |up to |down to )*${LEVEL}`, (m) => { const v = level(m[1]); return v === null ? null : run('set_volume', { percent: v }); }],
  [`(?:(?:${longest(V.set)}) )?${BRI} (?:to |at |on |is |level |up to |down to )*${LEVEL}`, (m) => { const v = level(m[1]); return v === null ? null : run('set_brightness', { percent: v }); }],
  [`${LEVEL} (volume|brightness)`, (m) => { const v = level(m[1]); return v === null ? null : run('set_' + m[2].toLowerCase(), { percent: v }); }],
  ...[['volume', VOL], ['brightness', BRI]].flatMap(([what, name]) => [
    [`(?:${longest(`${V.up}|${V.down}|make|turn|bring`)}) (?:it |${name} ?)(?:(up|down|higher|lower|louder|quieter|brighter|dimmer|softer) ?)?(?:(?:by|to) ${LEVEL})?(?:a (?:bit|little|lot)(?: more)?|slightly|more)?`, (m, s) => {
      const named = new RegExp(what === 'volume' ? 'volume|sound|audio|loud|quiet|soft' : 'bright|dim', 'i').test(s), bare = /^(?:turn|make|bring) it (?:up|down)\b/i.test(s); if (!named && !(bare && what === 'volume')) return null;
      const up = /^(?:increase|raise|boost|higher|pump|push up|lift|bump|crank|turn up)/i.test(s) || /\b(?:up|higher|louder|brighter)\b/i.test(m[1] || ''), down = /^(?:decrease|lower|reduce|turn down|bring down|drop|cut|dim|soften|tone down|down)/i.test(s) || /\b(?:down|lower|quieter|dimmer|softer)\b/i.test(m[1] || ''); if (up === down) return null;
      const v = m[2] ? level(m[2]) : null; if (m[2] && v === null) return null; if (v !== null && / to /i.test(s)) return run('set_' + what, { percent: v });
      return { id: 'nudge', what, by: (up ? 1 : -1) * (v ?? (/ a lot/i.test(s) ? 25 : / (?:a (?:bit|little)|slightly)/i.test(s) ? 5 : 10)) };
    }],
    [`(?:turn )?${name} (up|down|higher|lower|louder)(?: by)?(?: ${LEVEL})?(?: a (?:bit|little|lot))?`, (m) => ({ id: 'nudge', what, by: (/up|high|loud/i.test(m[1]) ? 1 : -1) * ((m[2] && level(m[2])) || 10) })]
  ]),
  ['(?:make (?:it |the (?:video|music|song|movie|sound|episode) |this )?)?(louder|quieter|softer|brighter|dimmer|more volume|less volume|more brightness|less brightness)(?: please)?', (m) => ({ id: 'nudge', what: /bright|dim/i.test(m[1]) ? 'brightness' : 'volume', by: /loud|^bright|more/i.test(m[1]) ? 10 : -10 })],
  // video: go to a moment
  [`${SEEKV}${VID} (?:directly |straight |back |ahead |forward )?(?:to|at|till|until|from|towards) (?:the )?(.+?)(?: (?:in|of|on|into) (?:the |this )?(?:video|song|movie|episode|music|track|seek ?bar|timeline))?`, (m, s) => {
    const t = m[1].toLowerCase().replace(/ (?:mark|point|timestamp)$/, ''), d = duration(t); if (d !== null) return { id: 'seek', at: d };
    const p = t.match(re(`(${NW}) ?(?:%|percent|per cent)(?: mark)?`)); if (p && num(p[1]) <= 100 && !/^set/i.test(s)) return { id: 'seek', pct: num(p[1]) / 100 };
    const vid = /\b(?:video|song|movie|episode|track|seek ?bar|timeline|player|playback|seek|scrub|rewind)\b/i.test(s); if (/^(?:half ?way|half|middle|center|centre)(?: point)?$/.test(t) && (vid || /half/.test(t))) return { id: 'seek', pct: 0.5 }; if (vid && /^(?:beginning|start|very beginning|top)$/.test(t)) return { id: 'seek', at: 0 }; if (vid && /^(?:end|very end|last part)$/.test(t)) return { id: 'seek', pct: 0.985 }; return null;
  }],
  ['(?:restart|replay|start over|play (?:it |this |the (?:video|song|episode|movie) )?from (?:the )?(?:start|beginning)|start (?:the |this )?(?:video|song|episode|movie|it) (?:over|again|from (?:the )?(?:start|beginning)))(?: (?:the |this )?(?:video|song|episode|movie|it))?', () => ({ id: 'seek', at: 0 })],
  [`(?:seek|skip|jump|go|move|fast ?forward|forward|advance|take (?:it|the video))${VID}(?: (?:forwards?|ahead|further|front))?(?: by)? (.+?)(?: (?:forwards?|ahead|further|more|front))?${VID}`, (m, s) => { const back = /\b(?:back|backwards?|behind|previous)\b/i.test(s); const d = duration(m[1].replace(/^(?:back|backwards?)(?: by)? | (?:back|backwards?|behind|before)$/i, '').replace(/^by /i, '')); return d === null ? null : { id: 'seek', by: back ? -d : d }; }],
  [`(?:rewind|go back|back|skip back|jump back|reverse|replay|seek back|move back)${VID}(?: by)?(?: the)?(?: last)? (.+)`, (m) => { const d = duration(m[1]); return d === null ? null : { id: 'seek', by: -d }; }],
  [`(?:fast ?forward|skip ahead|skip forward|jump ahead|seek forward|forward)${VID}(?: a (?:bit|little))?`, (m, s) => (/^forward$/i.test(s) ? null : { id: 'seek', by: 10 })], [`(?:rewind|skip back|jump back|seek back(?:ward)?)${VID}(?: a (?:bit|little))?`, () => ({ id: 'seek', by: -10 })],
  [`(?:(?:set|change|make|put|turn|play|watch) )?(?:the |it |this )?(?:(?:playback |play |video )?speed(?: to| at)?|at|on) (${NW}|normal|double|half) ?(?:x|times|speed|ex)?(?: speed)?`, (m, s) => { if (!/speed|x$|times/i.test(s)) return null; const v = { normal: 1, double: 2, half: 0.5 }[m[1].toLowerCase()] ?? num(m[1]); return v >= 0.25 && v <= 4 ? { id: 'speed', to: v } : null; }],
  [`(?:play |watch )?(?:it |this |the video )?(?:at |in )?(normal|double|half) speed|(${NW}) ?x speed`, (m) => ({ id: 'speed', to: m[1] ? { normal: 1, double: 2, half: 0.5 }[m[1].toLowerCase()] : num(m[2]) })], ['(?:speed (?:it |the video |this )?up|play (?:it )?faster|faster|increase (?:the )?(?:playback |video )?speed)', () => ({ id: 'speed', by: 1 })], ['(?:slow (?:it |the video |this )?down|play (?:it )?slower|slower|(?:decrease|reduce) (?:the )?(?:playback |video )?speed)', () => ({ id: 'speed', by: -1 })],
  // scrolling
  [`(?:keep|start|continue|auto|auto ?matically|continuously) scroll(?:ing)?(?: (${DIRS}))?|auto ?scroll(?: (${DIRS}))?|keep (?:going|moving) (${DIRS})`, (m) => ({ id: 'autoscroll', dir: dirOf(m[1] || m[2] || m[3]) || 'down' })],
  [`(?:scroll|keep scrolling|go|move)(?: (?:up|down))? (?:until|till|untill) (?:you |i |we )?(?:can )?(?:see|find|reach|get to|hit|spot|show)? ?(?:the )?(.+?)(?: (?:appears|is visible|shows up|comes|is shown|is on screen))?`, (m, s) => ({ id: 'scrollto', target: target(m[1]), dir: /^\S+ up/i.test(s) ? 'up' : 'down' })],
  [`scroll(?: (up|down))?(?: back)? to (?:the )?(.+)`, (m) => ({ id: 'scrollto', target: target(m[2]), dir: m[1] || 'down' })],
  [`(?:${longest(V.scroll)})(?: (?:the |this )?(?:page|screen|it))? ?(${DIRS})?${AMOUNT}(?: more)?(?: (${DIRS}))?`, (m, s) => { const d = dirOf(m[1]) || dirOf(m[3]); if (!d && !/^scroll(?:ing|s|ed)?\b/i.test(s)) return null; if (/^(?:go|move|page|slide|roll)/i.test(s) && !dirOf(m[1] || m[3])) return null; if (/^(?:go|move|slide|roll)/i.test(s) && /^(?:left|right)/.test(d) && !m[2]) return null; if (/^page (?:up|down)/i.test(s)) return { id: 'scroll', dir: d, pages: num((m[2] || '1').replace(/ times?/, '')) || 1 }; if (/^school|^stroll|^crawl|^shroud|^scrawl/i.test(s) && !m[1]) return null; return { id: 'scroll', dir: d || 'down', ...amount(m[2]) }; }],
  [`swipe(?: the (?:page|screen))? (${DIRS})${AMOUNT}`, (m) => ({ id: 'scroll', dir: { up: 'down', down: 'up', left: 'right', right: 'left' }[dirOf(m[1])], ...amount(m[2]) })], // like a finger on glass
  [`scroll (?:(${DIRS}) )?(?:(?:in|inside|on|within|over) )?(?:the )?(.+?)(?: (${DIRS}))?${AMOUNT}`, (m, s) => { const d = dirOf(m[1]) || dirOf(m[3]); if (!d && !/ (?:in|inside|on|within|over) /i.test(s)) return null; return { id: 'scroll', dir: d || 'down', ...amount(m[4]), over: target(m[2]) }; }],
  [`open (?:the |a |this )?(.+?) in (?:a |the )?(?:new|another|separate) (tab|window)`, (m) => ({ id: 'click', target: target(m[1]), button: 'middle' })],
  // tabs by number or name
  [`(?:(?:go to|switch to|open|select|click|click on|show|jump to|press|move to)(?: the)? )?(?:tab (?:number )?(${NW})|(${longest(Object.keys(W.ORD).filter((k) => !/top|bottom|initial|final|next/.test(k)).join('|'))}) tab)`, (m, s) => { const n = m[1] ? num(m[1]) : W.ORD[m[2].toLowerCase()]; return { id: 'tab', n }; }],
  [`(?:${longest(V.close)}) (?:the |my )?(.+) tab`, (m) => ({ id: 'tab', name: m[1], close: true })],
  [`(?:${longest(`${V.switch}|${V.goto}|select|open the|click on the|click the|click on`)}) (?:the |my )?(.+) tab`, (m) => ({ id: 'tab', name: m[1] })],
  // windows by name
  [`(minimi[sz]e|maximi[sz]e|restore) (?:the )?(.+?)(?: (?:window|app|application))?`, (m) => ({ id: 'state', to: /min/i.test(m[1]) ? 'min' : /max/i.test(m[1]) ? 'max' : 'restore', name: m[2] })],
  [`(?:snap|move|put|dock) (.+?) (?:to |on )?(?:the )?(left|right)(?: (?:side|half)(?: of the screen)?)`, (m) => ({ id: 'seq', of: [{ id: 'switch', name: m[1] }, run('snap_' + m[2].toLowerCase())] })],
  // closing, opening, going
  [`(?:${longest(V.close)}) (?:the |my )?(.+?)`, (m, s) => (/^(?:everything|all|all .+|down|other .+)$/i.test(m[1]) || /^(?:end|kill|terminate|shut|start) /i.test(s) && !/^(?:kill|terminate) /i.test(s) ? null : { id: 'closeapp', name: m[1] })],
  [`(?:open|expand|show|click|click on|drop down) (?:the )?(.+?)? ?(?:drop ?down|drop-down|combo ?box)(?: menu| list)?`, (m) => ({ id: 'click', target: { ...target(m[1] ? m[1] + ' dropdown' : 'dropdown'), kind: 'dropdown' } })],
  [`(?:${longest(V.choose)}|set) (?:the )?(.+?) (?:from|in|as|under) (?:the )?(.+?)(?: (?:drop ?down|menu|list|options|combo ?box|selector|picker))(?: menu| list)?`, (m, s) => ({ id: 'choose', option: m[1], from: target(m[2] + ' ' + (s.match(/(drop ?down|menu|list|options|combo ?box|selector|picker)(?: menu| list)?$/i) || [''])[0]) })],
  [`(?:open|go to|show) (?:the |my )?(${longest(Object.keys(W.FOLDERS).join('|'))})(?: folder| directory)`, (m) => ({ id: 'folder', name: m[1].toLowerCase() })],
  [`(?:${longest(V.goto)}|open|open up|launch) (?:the )?(?:website |site |page )?((?:https?:\\/\\/)?(?:[a-z0-9-]+(?:\\.| dot ))+(?:com|in|org|net|io|ai|co|gov|edu|tv|app|dev|me|info|uk)(?:\\/\\S*)?)(?: website| site)?`, (m, s) => ({ id: 'url', url: m[1].toLowerCase().replace(/ dot /g, '.').replace(/\s+/g, ''), ...(/^(?:open|launch)/i.test(s) ? { fresh: true } : {}) })],
  [`(?:${longest(V.open)}) (?:up )?(?:the |a |an |my )?(.+)`, (m, s) => { if (/^(?:show|show me|run|start|load|execute|boot)\b/i.test(s) && /^(?:scrolling|listening|typing|away|into|out|for|with|it|this|that)\b/i.test(m[1])) return null; return { id: 'open', name: m[1].replace(/ (?:app|application|program|software)$/i, ''), target: target(m[1]) }; }],
  [`(?:${longest(V.switch)}) (?:the |my )?(.+)`, (m, s) => (/^(?:bring|focus|show|activate) (?:it|me|that|this)$/i.test(s) ? null : /^move to|^jump to/i.test(s) ? { id: 'goto', name: m[1], target: target(m[1]) } : { id: 'switch', name: m[1].replace(/ (?:app|application|window|program)$/i, ''), ...(/^show/i.test(s) ? { target: target(m[1]) } : {}) })],
  [`(?:${longest(V.goto)}) (?:the |my )?(.+)`, (m) => ({ id: 'goto', name: m[1], target: target(m[1]) })],
  // sliders, switches and values
  [`(?:${longest(V.set)}) (?:the )?(.+?) (?:slider |bar |level |dial )?(?:to|at) (?:the )?${LEVEL}`, (m) => { const v = level(m[2]); return v === null ? null : { id: 'set', target: target(m[1]), value: v, pct: /%|percent|full|max|half|middle|min|high|low|medium/i.test(m[2]) }; }],
  [`(increase|raise|decrease|lower|reduce|turn up|turn down) (?:the )?(.+?)(?: slider| bar| level)?(?: by ${LEVEL})?`, (m) => ({ id: 'set', target: target(m[2]), by: (/incr|raise|up/i.test(m[1]) ? 1 : -1) * ((m[3] && level(m[3])) || 10) })],
  [`(?:${longest(V.check)}) (?:the |on )?(?:(?:check|tick) ?box (?:for |of |next to |beside |called )?)?(.+?)(?: (?:check|tick) ?box)?`, (m) => ({ id: 'toggle', on: true, target: target(m[1]) })],
  [`(?:${longest(V.uncheck)}) (?:the |on )?(?:(?:check|tick) ?box (?:for |of |next to |beside |called )?)?(.+?)(?: (?:check|tick) ?box)?`, (m) => ({ id: 'toggle', on: false, target: target(m[1]) })],
  [`turn (.+) (on|off)`, (m) => ({ id: 'toggle', on: /on/i.test(m[2]), target: target(m[1]) })],
  [`(expand|collapse|unfold|fold) (?:the )?(.+)`, (m) => ({ id: 'expand', open: /^(?:expand|unfold)/i.test(m[1]), target: target(m[2]) })],
  [`(?:sort|filter|group|order)(?: it| them)? by (.+)`, (m, s) => ({ ...click(target(s)), also: target(m[1]) })],
  // mouse
  [`(?:${longest(V.double)})(?: (?:on )?(.+))?`, (m) => click(m[1] ? target(m[1]) : { here: true }, { count: 2 })], [`(?:${longest(V.triple)})(?: (?:on )?(.+))?`, (m) => click(m[1] ? target(m[1]) : { here: true }, { count: 3 })],
  [`(?:${longest(V.right)})(?: (?:on )?(.+))?`, (m) => click(m[1] ? target(m[1]) : { here: true }, { button: 'right' })], [`(?:${longest(V.middle)})(?: (?:on )?(.+))?`, (m) => click(m[1] ? target(m[1]) : { here: true }, { button: 'middle' })],
  [`(?:move|nudge|shift|push|take|bring)(?: the| my)? (?:mouse|cursor|pointer) (${DIRS})(?: (?:by )?(a (?:bit|little|lot)|${NW})(?: pixels?| px)?)?`, (m) => { const a = (m[2] || '').toLowerCase(); return { id: 'mousemove', dir: dirOf(m[1]), px: /bit|little/.test(a) ? 30 : /lot/.test(a) ? 400 : num(a) || 100 }; }],
  [`(?:move|nudge)(?: the)? (?:cursor|caret) (left|right|up|down)(?: ${NW})?`, () => null],
  [`(?:drag|pull) (?:the )?(.+?) (?:to the )?(up|down|left|right)(?: (?:by )?(${NW})(?: pixels?)?)?`, (m) => ({ id: 'drag', from: target(m[1]), dir: m[2].toLowerCase(), px: num(m[3]) || 200 })], [`(?:drag|pull)(?: and drop)? (?:the )?(.+?) (?:to|onto|into|over to|and drop (?:it )?(?:on|in|at|to|into)) (?:the )?(.+)`, (m) => ({ id: 'drag', from: target(m[1]), to: target(m[2]) })],
  [`(?:${longest(V.hover)}) (?:the )?(.+)`, (m) => ({ id: 'hover', target: target(m[1]) })],
  // selecting: text where you are typing, or something on the screen
  [`(?:select|highlight|mark|delete|remove|erase) (?:the )?(?:last|previous) (?:(${NW}) )?(words?|letters?|characters?|lines?)`, (m, s) => ({ id: 'key', combo: `${/^(?:delete|remove|erase)/i.test(s) ? '' : 'shift+'}${{ w: 'ctrl+', l: '', c: '' }[m[2][0].toLowerCase()]}`.replace(/\+$/, '') + (/^line/i.test(m[2]) ? '+up' : /^(?:delete|remove|erase)/i.test(s) ? '+backspace' : '+left'), times: num(m[1]) || 1 })],
  [`(?:delete|remove|erase) (?:the )?(?:word|words|text) (.+)`, (m) => ({ id: 'selecttext', text: m[1], del: true })], [`(?:select|highlight) (?:the )?(?:word|words|text) (.+)|highlight (?:the )?(.+)`, (m) => ({ id: 'selecttext', text: m[1] || m[2] })],
  [`(?:${longest(V.choose)}) (?:on )?(?:the )?(.+)`, (m, s) => (/^mark /i.test(s) && !/^mark as/i.test(s) ? null : { id: 'choose', option: s.replace(/^\S+ /, '').replace(/^out /i, ''), text: m[1], target: target(m[1]) })],
  // play <something on screen>
  [`(?:play|watch|listen to|put on) (.+) on (youtube music|youtube|you tube|spotify|netflix|crunchyroll)`, (m) => ({ id: 'search', text: m[1], where: m[2].toLowerCase() })],
  [`(?:play|watch|start playing|listen to|put on) (?:the )?(.+)`, (m) => ({ id: 'play', target: target(m[1]), text: m[1] })],
  // clicking: last, so every clearer meaning above wins
  [`(?:${longest(`${V.click}|${V.press}`)}) (?:(?:on|onto|at|to) )?(.+?) (twice|two times|thrice|three times)`, (m) => click(target(m[1]), { count: /two|twice/i.test(m[2]) ? 2 : 3 })],
  [`(?:${longest(`${V.click}|${V.press}`)}) (.+)`, (m) => (/^(?:on|onto|at|to|the|a|an|on the)$/i.test(m[1].trim()) ? null : click(target(m[1])))],
  [`([a-z]+) on (?:the )?(.+)`, (m) => (!KNOWN.test(m[1]) && near(m[1], 'click') ? click(target(m[2])) : null)], // "click on", misheard
  // things people say without a verb
  [`((?:sign|log) ?(?:in|out|up|off)|login|logout|sign ?up|add to cart|buy now|check ?out|load more|show more|see more|read more|view all|see all|learn more|download now|try again|go home|place order|continue watching)`, (m) => ({ ...click(target(m[1])), strict: true })],
  [`(?:menu|side menu|main menu|hamburger menu|open menu)`, () => click(target('menu button'))],
  ['(?:go )?home(?: page| screen)?|go to (?:the )?home ?page', () => ({ ...click(target('home')), strict: true })]
].map(([body, f]) => ({ r: re(body), f }));

// ---- One phrase, then chains of phrases -----------------------------------------------------------
const PRE = new RegExp(`^(?:${longest(W.BEFORE)})[, ]+(?=\\S)`, 'i'), POST = new RegExp(`[, ]+(?:${longest(W.AFTER)})$`, 'i');
const FREE = new RegExp(`^(?:(?:in|into|inside) (?:the |my )?.+? (?:type|write|enter) |${longest(V.type)}|search|google|find|look up|fill)\\b`, 'i'); // the rest is the person's own text
const VERBONLY = re(`(?:${longest([V.click, V.press, V.choose, V.double, V.right, V.hover, V.open, V.find, V.middle, V.triple].join('|'))})(?: on)?(?: the)?`); // "press ok" keeps its ok
const OPENEND = new RegExp(` (?:${longest([...Object.values(REL), 'to|the|a|an|called|named|says|with|and'].join('|'))})$`, 'i'); // "next to ok" keeps its ok
const tidy = (s) => String(s || '').normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
function strip(s) {
  for (let i = 0; i < 6 && PRE.test(s) && !FIXED.some((x) => x.r.test(s)); i++) s = s.replace(PRE, ''); if (FREE.test(s)) return s;
  s = s.replace(/[.!?,;]+$/, ''); for (let i = 0; i < 4 && POST.test(s) && !VERBONLY.test(s.replace(POST, '')) && !OPENEND.test(s.replace(POST, '')); i++) s = s.replace(POST, ''); return s.trim();
}
function one(s) {
  if (!s) return null;
  for (const x of FIXED) { const m = s.match(x.r); if (m && (!x.ok || x.ok(m, s))) return typeof x.out === 'function' ? x.out(m) : x.out; }
  for (const x of [...PLAYER, ...RULES]) { const m = s.match(x.r); if (m) { const hit = x.f(m, s); if (hit) return hit; } }
  return null;
}
const CHAIN = new RegExp(`^(?:${longest('click|tap|press|hit|type|open|launch|close|scroll|go to|go back|switch to|search|search for|select|play|pause|double click|right click|maximize|minimize|copy|paste|save|wait|mute|full screen|enter|refresh|choose|send|drag|move|turn|set|exit|unmute|skip|seek|check|uncheck|undo')})\\b`, 'i');
const ALONE = re('copy|paste|save|pause|play|mute|unmute|go back|enter|refresh|full ?screen|maximi[sz]e|minimi[sz]e|undo|copy (?:it|that)|paste (?:it|that)(?: here)?|send(?: it)?|save it|close (?:it|the .+|this .+)|select all');
function split(s) { // "open notepad and type hello" is two commands; "click save and exit" is one
  const parts = []; let rest = s;
  for (;;) {
    let cut = null; const r = /,? (and then|after that|then|and|followed by) (?:then )?/gi; let m;
    while ((m = r.exec(rest))) {
      const a = rest.slice(0, m.index), b = rest.slice(r.lastIndex), strong = !/^and$/i.test(m[1]); if (!a || !(strong ? parse(b) : CHAIN.test(strip(b)))) continue; if (/^wait\b/i.test(strip(a))) { cut = [a, b]; break; }
      const typing = /^(?:type|write|enter|search|google|find|fill|input)\b/i.test(a), tail = strip(b);
      if (/(?:control|ctrl|alt|shift|windows|win)$/i.test(a)) continue; // "press control and enter" is one shortcut
      if (typing && !strong && !/^(?:press|hit|click|tap) (?:on )?(?:the )?(?:enter|send|search|submit|tab|save|go|return|ok|first|post|escape)\b/i.test(tail)) continue;
      if (typing && /^(?:press |hit )?(?:enter|send|submit|search|go|return)$/i.test(tail)) continue; // handled with the text itself
      if (!strong && !ALONE.test(tail) && tail.split(' ').length < 2) continue;
      if (one(strip(a)) && one(tail.replace(/ (?:and|then|after that)\b.*$/i, '')) | 0 || one(strip(a)) && (strong || one(tail) || /\b(?:and|then)\b/i.test(tail))) { cut = [a, b]; break; }
    }
    if (!cut) { parts.push(rest); return parts; } parts.push(cut[0]); rest = cut[1];
  }
}
const MAXWORDS = 60;
// "Buy now" may be a button, "scroll down now" is only impatience: the dropped word stays in the full name.
const SOFT = /[, ]+((?:right )?now|okay|ok|once|na|quickly|immediately)$/i;
function keepTail(s, cmds) { const m = tidy(s).replace(/[.!?,;]+$/, '').match(SOFT); if (!m || !cmds) return cmds; return cmds.map((c, i) => { if (i < cmds.length - 1 || !c.target || !c.target.full || c.target.full.toLowerCase().endsWith(m[1].toLowerCase())) return c; const add = (T) => ({ ...T, full: `${T.full} ${m[1]}`, ...(T.to ? { to: add(T.to) } : {}) }); return { ...c, target: add(c.target) }; }); }
function parse(text) { return keepTail(text, parseAll(text)); }
function parseAll(text) {
  const s = strip(tidy(text)); if (!s || s.split(' ').length > MAXWORDS) return null;
  const parts = split(s); if (parts.length === 1) { const hit = one(s); return hit ? [hit] : null; }
  const out = []; for (const p of parts) { const w = strip(p); const wait = w.match(re(`wait(?: for)? ?(.+)?`)); const hit = wait ? { id: 'wait', secs: Math.min(duration(wait[1] || '1 second') || 1, 60) } : one(w); if (!hit) return null; out.push(hit); }
  return out;
}
// Changing your mind: "no, click Save", "I meant scroll up", "open Chrome instead". -> { how, cmds }
const FIX = re('(?:no(?:pe)?(?: no)*(?: wait)?|wait(?: no)?|sorry|oops|i mean|i meant|i said|actually|rather|change (?:that|it|the last (?:one|command)) to|not that|instead(?: of that)?)[, ]+(?:i (?:mean|meant|said) )?(.+)|(.+) instead');
function correction(text) { const m = strip(tidy(text).replace(/^(?:ok|okay|hey) /i, '')).match(FIX) || tidy(text).replace(/[.!?]+$/, '').match(FIX); if (!m || FREE.test(tidy(text)) || /^wait \d|^wait (?:for|a|one|two|three|four|five|ten)\b/i.test(tidy(text))) return null; const cmds = parse(m[1] || m[2]); return cmds && cmds[0].id !== 'stop' ? { how: 'replace', cmds } : null; }
module.exports = { parse, correction, target, keys, num, duration, describe, place };
