// Your own commands in the window: the list, and the builder where you try each step and link the ones that worked.
// Steps hang off one line under "When I say", like connected blocks. Uses page.js's $, el, H, send, tint and state.
(function () {
  const view = $('mineView');
  let cmds = [], where = '', mode = null; // mode: null (closed), 'list' or 'build'
  // The command being built: its name, the name it had (when editing), its steps and what happened when each was tried.
  let ed = null;
  // Spoken words that answer or control Ground Control, so they never become steps.
  const CONTROL = new Set(['yes', 'cancel', 'clear', 'pause', 'resume', 'stop', 'queue', 'unqueue', 'repeat']);
  const api = (op, body) => fetch('/mine', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ op, ...body }) }).then((r) => r.json());
  const norm = (s) => String(s || '').toLowerCase().replace(/[“”"'’.,!?;:]/g, ' ').replace(/\s+/g, ' ').trim();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const icon = (d, w = 2) => svg(d, w);
  const MIC = 'M9 3h6v11H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21', CLOCK = 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', X = 'M6 6l12 12M18 6L6 18', GRIP = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01';

  // ---- The tile beside each step: the app's first letter in its colour, a clock for a wait ----------------------------
  function look(step) {
    const s = String(step).trim(), low = norm(s);
    if (/^(?:wait|pause|hold on)\b/.test(low)) return { clock: true };
    const own = cmds.find((c) => norm(c.name) === low); if (own) return { mic: true };
    let m = s.match(/^(?:open|launch|start|switch to|close|go to the)\s+(.+?)(?:\s+(?:app|window|tab))?$/i);
    if (m && !/\.\w{2,}$|^https?:/i.test(m[1])) { const w = m[1].split(/\s+/); const letter = w.length > 1 && /^[A-Z]/.test(w[1]) ? (w[0][0] + w[1][0]).toUpperCase() : w[0][0].toUpperCase(); return { letter, color: tint(m[1].toLowerCase()) }; }
    const BY = [[/^(?:go to|visit)\b|\.\w{2,}(?:\/|$)/i, 'W', '#1a73e8'], [/^(?:type|write|fill)\b/i, 'T', '#5b6b7a'], [/^(?:press|hit|hold|release)\b/i, 'K', '#3a3a3e'],
      [/^(?:click|tap|double|right click)\b/i, 'C', '#e8453c'], [/^(?:volume|mute|unmute|louder|quieter)\b/i, 'V', '#1aa34a'], [/^(?:search|google|find)\b/i, 'F', '#7a4fd6'], [/^scroll\b/i, 'S', '#0f8b8d']];
    for (const [r, letter, color] of BY) if (r.test(s)) return { letter, color };
    return { letter: (s.match(/[a-z0-9]/i) || ['?'])[0].toUpperCase(), color: '#6b6b70' };
  }
  function tile(step, cls = 'tl') {
    const t = el('span', cls), l = look(step);
    if (l.clock) { t.classList.add('soft'); t.append(icon(CLOCK, 1.8)); } else if (l.mic) { t.style.background = 'var(--or)'; t.append(icon(MIC, 1.9)); } else { t.style.background = l.color; t.textContent = l.letter; }
    return t;
  }
  const btn = (label, cls, f, aria) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = f; if (aria) b.setAttribute('aria-label', aria); return b; };

  // ---- The chips on the main window -------------------------------------------------------------------------------
  function chips() {
    // Always on the main window, so the first command is one click away too.
    $('mineSec').hidden = false;
    $('mineHint').textContent = cmds.length ? 'Say one to run it' : 'Many steps, one phrase';
    $('mineChips').replaceChildren(...cmds.map((c) => { const b = btn('', 'mc', () => send(c.name), `Run ${c.name}`); const ts = el('span', 'mt'); ts.append(...c.steps.slice(0, 3).map((s) => tile(s, 'tl xs'))); b.append(ts, el('span', '', c.name)); return b; }),
      cmds.length ? btn('+', 'mc add', () => build(), 'New command') : btn('+  New command', 'mc add first', () => build()));
  }
  async function refresh() { try { const j = await (await fetch('/mine', { headers: H })).json(); cmds = j.commands || []; where = j.where || ''; } catch {} chips(); if (mode === 'list') list(); }

  // ---- Opening and closing ---------------------------------------------------------------------------------------------
  function show(m) {
    mode = m; view.hidden = !m; document.body.classList.toggle('mine', !!m); $('mineBtn').setAttribute('aria-expanded', String(!!m));
    if (m === 'list') list(); else if (m === 'build') draw();
  }
  $('mineBtn').onclick = () => show(mode ? null : 'list');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode && !e.target.closest('input')) show(mode === 'build' ? 'list' : null); });

  // ---- The list --------------------------------------------------------------------------------------------------------
  function list() {
    const top = el('div', 'mv-top'); top.append(btn('‹  Back', 'back', () => show(null)), el('h1', '', 'Your commands'), el('p', 'sub', 'Say a name on its own to run all its steps. Saved in your Windows user folder, so a new version keeps them.'));
    const body = el('div', 'mv-body'); body.append(btn('+  New command', 'cta', () => build()));
    if (!cmds.length) { const e = el('div', 'empty'); e.append(el('p', 'b', 'No commands yet'), el('p', '', 'Press New command and try each step, or just say “when I say start work” and then each step.')); body.append(e); }
    for (const c of cmds) {
      const card = el('div', 'mcard'), hd = el('div', 'hd'), chain = el('div', 'chain'), acts = el('div', 'acts');
      hd.append(el('b', '', `“${c.name}”`), el('span', 'n', plural(c.steps.length, 'step')));
      chain.append(...c.steps.slice(0, 8).map((s) => tile(s, 'tl sm')));
      if (c.steps.length > 8) chain.append(el('span', 'more', `+${c.steps.length - 8}`));
      acts.append(btn('Try', 'p', () => { send(c.name); show(null); }), btn('Edit', '', () => build(c)), btn('Delete', '', async () => { if (!confirm(`Delete “${c.name}”?`)) return; await api('delete', { name: c.name }); refresh(); }));
      card.append(hd, chain, el('p', 'steps', c.steps.join(' · ')), acts); body.append(card);
    }
    const voice = el('div', 'voice'); voice.append(el('h2', 'sec', 'By voice'));
    for (const [act, rest, what] of [['when I say', 'start work', 'then say each step: it runs, and is added if it works'], ['when I say', 'start work, open Slack and open VS Code', 'adds both steps and runs them'], ['done', '', 'saves it'], ['remove', 'last step', 'takes it off again'], ['call it', 'focus time', 'changes the name'], ['delete', 'command start work', 'asks for “yes” first']]) {
      const p = el('p'); p.append(el('u', '', act), rest ? ` ${rest}` : '', el('span', '', what)); voice.append(p);
    }
    body.append(voice);
    if (cmds.length) body.append(btn('Delete all my commands', 'quiet', async () => { if (!confirm('Delete all your commands? This can’t be undone.')) return; await api('deleteAll', {}); refresh(); }));
    view.replaceChildren(top, body);
  }

  // ---- The builder -----------------------------------------------------------------------------------------------------
  const TILES = [['Open an app', 'open ', '#4a154b', 'A'], ['Go to a site', 'go to ', '#1a73e8', 'W'], ['Type text', 'type ', '#5b6b7a', 'T'], ['Press keys', 'press ', '#3a3a3e', 'K'],
    ['Click', 'click ', '#e8453c', 'C'], ['Wait', 'wait 2 seconds', null, 'wait'], ['Volume', 'volume ', '#1aa34a', 'V'], ['Your commands', null, null, 'mine']];
  function build(c) {
    ed = { name: c ? c.name : '', was: c ? c.name : '', steps: (c ? c.steps : []).map((t) => ({ text: t, ok: null, message: '' })), at: null, tried: null, last: null, record: false, checked: null, runN: 0, dirty: false };
    show('build'); setTimeout(() => { const n = $('mvName'); if (n && !ed.name) n.focus(); }, 30);
  }
  // Opened by voice ("when I say ..."): the steps said so far run now, and every step said after that runs and is added if it works.
  function openWith(name, steps) { build(null); ed.name = name || ''; ed.steps = (steps || []).map((t) => ({ text: t, ok: null, message: '' })); ed.dirty = true; ed.record = true; draw(); check(); runAll(); }
  const tell = (text, bad) => { ed.note = { text, bad: !!bad }; draw(); };
  const busy = () => $('now').childElementCount > 0; // something is still running or waiting
  const changed = () => { ed.dirty = true; ed.checked = null; draw(); check(); };
  function add(text, at) {
    text = String(text || '').trim(); if (!text || !ed) return;
    const i = at ?? ed.at ?? ed.steps.length; ed.steps.splice(i, 0, { text, ok: ed.tried && norm(ed.tried.text) === norm(text) ? ed.tried.ok : null, message: ed.tried && norm(ed.tried.text) === norm(text) ? ed.tried.message : '', fresh: true });
    ed.at = null; ed.reveal = true; ed.steps.forEach((s, j) => { if (j !== i) s.fresh = false; }); changed();
  }
  let checkT = 0;
  function check() { clearTimeout(checkT); checkT = setTimeout(async () => { if (!ed) return; try { ed.checked = await api('check', { name: ed.name, steps: ed.steps.map((s) => s.text), was: ed.was }); } catch {} if (mode === 'build') draw(true); }, 250); }
  async function save() {
    if (!ed) return; const r = await api('save', { name: ed.name, steps: ed.steps.map((s) => s.text), was: ed.was }).catch(() => null);
    if (!r) return; if (!r.ok) { ed.checked = r; tell(`Not saved: ${r.name || r.loop || r.many || r.none || 'fix the steps marked in orange'}`, true); return; }
    ed = null; await refresh(); show('list'); state(`Saved “${r.saved}”. Say it to run it`, document.body.dataset.mic);
  }
  async function runAll() {
    if (!ed || !ed.steps.length) return; ed.steps.forEach((s) => { s.ok = null; s.message = 'Trying…'; }); draw();
    const r = await api('run', { name: ed.name || 'new command', steps: ed.steps.map((s) => s.text) }).catch(() => null); if (r && r.ok) ed.runN = r.n;
  }
  function tryIt(text) { text = String(text || '').trim(); if (!text) return; ed.tried = { text, ok: null, message: 'Trying…', tile: ed.tried && ed.tried.tile }; draw(); send(text); }

  function draw(soft) {
    if (!ed) return; const c = ed.checked, focus = document.activeElement && document.activeElement.id, pos = focus && document.activeElement.selectionStart;
    view._f = focus; view._p = pos; void soft;
    const works = ed.steps.filter((s) => s.ok).length;
    const top = el('div', 'mv-top'); top.append(btn('‹  Your commands', 'back', () => { if (ed.dirty && ed.steps.length && !confirm('Leave without saving?')) return; ed = null; show('list'); }), el('h1', '', ed.was ? 'Edit command' : 'New command'));
    if (ed.steps.length) top.append(el('span', works === ed.steps.length ? 'badge ok' : 'badge', works ? `${works} of ${ed.steps.length} work` : plural(ed.steps.length, 'step')));
    view._top = top;
    const body = el('div', 'mv-body');
    // When I say
    const flow = el('div', 'flow'), trig = el('label', 'trig'), dot = el('span', 'dot'); dot.append(icon(MIC, 2));
    const name = el('input'); name.id = 'mvName'; name.placeholder = 'start work'; name.value = ed.name; name.autocomplete = 'off'; name.setAttribute('aria-label', 'When I say');
    name.oninput = () => { ed.name = name.value; ed.dirty = true; check(); const sv = $('mvSave'); if (sv) sv.textContent = ed.name.trim() ? `Save “${ed.name.trim()}”` : 'Save'; };
    const tx = el('span', 'tt'); tx.append(el('span', 'k', 'When I say'), name); trig.append(dot, tx, el('span', 'tag', 'Trigger')); flow.append(trig);
    if (c && c.name && ed.name.trim()) flow.append(el('p', 'note bad', c.name)); else if (!ed.name.trim()) flow.append(el('p', 'note', 'Say it on its own and every step below runs, in order.'));
    // the steps, joined by a line, with a + between any two
    ed.steps.forEach((s, i) => {
      const link = el('div', 'link' + (ed.at === i ? ' here' : '')); if (i) link.append(btn('', 'plus', () => { ed.at = ed.at === i ? null : i; draw(); $('mvTry')?.scrollIntoView?.({ block: 'nearest' }); }, `Add a step before step ${i + 1}`));
      flow.append(link);
      const why = c && c.steps && c.steps[i] && !c.steps[i].ok ? c.steps[i].why : '';
      const wait = /^(?:wait|pause|hold on)\b/i.test(s.text);
      const row = el('div', (wait ? 'step wait' : 'step') + (s.fresh ? ' fresh' : '') + (why ? ' bad' : '')); row.draggable = true; row.dataset.i = i;
      if (wait) { row.append(tile(s.text, 'tl xs'), el('span', 'w', cap(s.text))); }
      else {
        const t = el('div', 'tx'); t.append(el('b', '', cap(s.text)), el('span', '', why || s.message || (s.ok === null ? 'Not tried yet' : '')));
        row.append(tile(s.text), t);
        const mk = el('span', 'mk ' + (s.ok ? 'ok' : s.ok === false ? 'no' : '')); if (s.ok) mk.append(icon('M5 12.5l4.5 4.5L19 7.5', 2.6)); else if (s.ok === false) mk.append(icon('M12 6v7.5M12 18h.01', 2.6)); row.append(mk);
        if (s.fresh) row.append(el('span', 'new', 'Just added'));
      }
      const grip = el('span', 'grip'); grip.append(icon(GRIP, 2.6)); grip.title = 'Drag to move';
      row.append(grip, btn('', 'x', () => { ed.steps.splice(i, 1); changed(); }, `Remove step ${i + 1}`)); row.lastChild.append(icon(X, 2));
      row.ondragstart = (e) => { e.dataTransfer.setData('text/plain', String(i)); row.classList.add('drag'); };
      row.ondragend = () => row.classList.remove('drag');
      row.ondragover = (e) => { e.preventDefault(); row.classList.add('over'); }; row.ondragleave = () => row.classList.remove('over');
      row.ondrop = (e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isNaN(from) || from === i) return; const [m] = ed.steps.splice(from, 1); ed.steps.splice(i, 0, m); changed(); };
      flow.append(row);
    });
    const end = el('div', 'link' + (ed.at === null && ed.steps.length ? '' : '')); flow.append(end);
    const more = btn('', 'addstep', () => { ed.at = null; draw(); const t = $('mvTryIn'); if (t) t.focus(); else $('mvTiles')?.scrollIntoView?.({ block: 'nearest' }); });
    const pl = el('span', 'dot sm', '+'), how = ed.record ? 'say it, or pick one below' : 'pick one below, try it, then add it'; more.append(pl, ed.at !== null ? `Adding before step ${ed.at + 1}: ${how}` : ed.steps.length ? `Add a step: ${how}` : `Add your first step: ${how}`);
    flow.append(more); body.append(flow);
    // Try a step
    const th = el('h2', 'sec'); th.id = 'mvTry'; th.append('Try a step'); const sw = el('label', 'sw r'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = ed.record; cb.onchange = () => { ed.record = cb.checked; ed.note = null; draw(); }; sw.append('Add each one that works', cb, el('i')); th.append(sw); body.append(th);
    const card = el('div', 'trycard'), T = ed.tried, tl = T && T.tile;
    const hd = el('div', 'hd'); if (tl && tl[2]) { const t = el('span', 'tl'); t.style.background = tl[2]; t.textContent = tl[3]; hd.append(t); } hd.append(el('b', '', tl ? tl[0] : 'Any command'), el('span', '', tl ? 'Fill it in, then try it' : 'Type it here, or say it'));
    if (tl && tl[3] === 'mine') { // one of your other commands as a step
      const others = cmds.filter((x) => norm(x.name) !== norm(ed.was));
      if (!others.length) card.append(el('p', 'hint', 'Save a command first, then you can use it as a step in another.'));
      else { const f2 = el('div', 'tryf'), sel = el('select'); sel.setAttribute('aria-label', 'Which command'); sel.append(...others.map((x) => { const o = el('option', '', x.name); o.value = x.name; return o; })); f2.append(sel, btn('Add', 'p', () => { add(sel.value); ed.tried = null; draw(); })); card.append(f2); }
      body.append(card); return drawTiles(body, c);
    }
    const f = el('form', 'tryf'), inp = el('input'); inp.id = 'mvTryIn'; inp.autocomplete = 'off'; inp.placeholder = 'open Slack'; inp.value = T && T.draft !== undefined ? T.draft : T && T.ok === null && T.message !== 'Trying…' ? T.text : '';
    inp.oninput = () => { if (!ed.tried) ed.tried = { text: '', ok: null, message: '' }; ed.tried.draft = inp.value; };
    f.onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (v) { ed.tried = { text: v, ok: null, message: 'Trying…', tile: tl }; draw(); send(v); } };
    f.append(inp, btn('Try it', 'p', () => f.requestSubmit())); card.append(hd, f);
    if (typeof keyName === 'function' && keyName()) { const h = el('p', 'hint'); h.append('Or hold ', el('kbd', '', keyName()), ' and say any command'); card.append(h); }
    if (T && T.text && T.message) {
      const res = el('div', 'res ' + (T.ok ? 'ok' : T.ok === false ? 'no' : 'wait')); res.append(el('b', '', T.ok ? 'It worked' : T.ok === false ? 'That didn’t work' : 'Trying…'), el('span', '', `“${T.text}”${T.message && T.message !== 'Trying…' ? `: ${T.message}` : ''}`)); card.append(res);
      if (T.ok !== null) { const a = el('div', 'acts'); a.append(btn(`+  Add${ed.name.trim() ? ` to “${ed.name.trim()}”` : ' as a step'}`, T.ok ? 'cta' : '', () => { add(T.text); ed.tried = null; draw(); }), btn('Try again', '', () => tryIt(T.text))); card.append(a); }
    }
    body.append(card); drawTiles(body, c);
  }
  function drawTiles(body, c) {
    // the step tiles
    const tiles = el('div', 'tiles'); tiles.id = 'mvTiles'; const tt = el('h2', 'sec', 'Add a step'); body.append(tt);
    for (const t of TILES) {
      const b = btn('', 'tile', () => {
        if (t[3] === 'wait') return add(t[1]);
        if (t[3] === 'mine') { ed.tried = { text: '', ok: null, message: '', tile: t }; draw(); return; }
        ed.tried = { text: '', ok: null, message: '', tile: t, draft: t[1] }; draw(); const i = $('mvTryIn'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
      });
      const ic = el('span', 'tl'); if (t[3] === 'wait') { ic.classList.add('soft'); ic.append(icon(CLOCK, 1.8)); } else if (t[3] === 'mine') { ic.style.background = 'var(--or)'; ic.append(icon(MIC, 1.9)); } else { ic.style.background = t[2]; ic.textContent = t[3]; }
      b.append(ic, el('span', '', t[0])); tiles.append(b);
    }
    body.append(tiles);
    const foot = el('div', 'mv-foot'), ok = c ? c.ok : !!(ed.name.trim() && ed.steps.length);
    const run = btn(ed.steps.length ? `▶  Run all ${plural(ed.steps.length, 'step')}` : '▶  Run all', 'dark', runAll); run.disabled = !ed.steps.length;
    const sv = btn(ed.name.trim() ? `Save “${ed.name.trim()}”` : 'Save', 'cta', save); sv.id = 'mvSave'; sv.disabled = !ok;
    if (c && !c.ok && ed.name.trim() && ed.steps.length) sv.title = c.name || c.loop || c.many || c.none || 'Fix the steps marked in orange first';
    foot.append(run, sv);
    const y = view.querySelector('.mv-body') ? view.querySelector('.mv-body').scrollTop : 0;
    view.replaceChildren(view._top, voiceBar(), body, foot); body.scrollTop = y;
    if (ed.reveal) { ed.reveal = false; body.querySelector('.step.fresh')?.scrollIntoView({ block: 'nearest' }); }
    if (view._f && $(view._f)) { const e2 = $(view._f); e2.focus(); if (view._p != null && e2.setSelectionRange) try { e2.setSelectionRange(view._p, view._p); } catch {} }
  }

  // The strip under the title: what to say next, and what became of the last thing said.
  function voiceBar() {
    const n = ed.note, bar = el('div', 'vbar' + (n && n.bad ? ' bad' : '')); bar.setAttribute('role', 'status');
    const key = typeof keyName === 'function' ? keyName() : '';
    const how = on ? '' : key ? `Hold ${key} to speak. ` : 'Turn on Start listening to use your voice. ';
    bar.append(el('b', '', n ? n.text : ed.record ? 'Say a step: it runs, and is added if it works' : 'Say a command to try it, then “add that”'),
      el('span', '', `${how}“done” saves · “remove last step” · “call it …” · “discard command”`));
    return bar;
  }

  // ---- What happened: results of tries and of "Run all", and voice that opens the builder ------------------------------
  function result(r) {
    if (!r || r.type) return;
    if (r.builder && typeof r.builder === 'object') { openWith(r.builder.name, r.builder.steps); return; }
    if (r.builder === 'list') { refresh(); show('list'); return; }
    if (r.builder === 'changed' || r.id === 'forgetNow') { refresh(); return; }
    if (!ed || mode !== 'build' || r.dropped) return;
    if (ed.runN && r.n === ed.runN) { // "Run all": a tick for each step tried; the ones after a failure weren't tried
      const done = r.steps || []; ed.steps.forEach((s, i) => { const d = done[i]; s.ok = d ? d.ok : null; s.message = d ? d.message : r.ok ? '' : 'Not tried: an earlier step stopped'; }); ed.runN = 0;
      const all = ed.steps.every((s) => s.ok);
      tell(all ? `${ed.steps.length > 1 ? `All ${ed.steps.length} steps` : 'The step'} worked. Say another, or “done”` : r.message, !all); return saveIfAsked(all);
    }
    if (!r.matched) {
      if (ed.tried && ed.tried.message === 'Trying…') ed.tried = { ...ed.tried, text: r.text, ok: false, message: 'Not a command Ground Control knows' };
      tell(`“${r.text}” isn’t a command, so it isn’t added`, true); return saveIfAsked(false);
    }
    if (String(r.id || '').split('+').some((id) => CONTROL.has(id))) { // "yes" to a step that asked first keeps that step
      if (r.id === 'yes' && r.ok && ed.asking && ed.record) { const t = ed.asking; add(t); ed.tried = null; tell(`Added “${t}”`); }
      ed.asking = null; return;
    }
    const okd = !!r.ok && !r.asked;
    ed.asking = r.asked ? r.text : null;
    ed.tried = { text: r.text, ok: okd, message: r.message, tile: ed.tried && ed.tried.tile };
    if (okd) ed.last = r.text;
    if (okd && ed.record) { add(r.text); ed.tried = null; tell(`Added “${r.text}”`); }
    else if (okd) tell(`“${r.text}” worked. Say “add that” to keep it`);
    else tell(r.asked ? r.message : `Not added. “${r.text}”: ${r.message}`, true);
    saveIfAsked(okd);
  }
  // "done" said while the last step was still running: save once it has worked.
  function saveIfAsked(worked) {
    if (!ed || !ed.saveNext || busy()) return; ed.saveNext = false;
    if (worked) save(); else tell(`${ed.note.text}. Not saved yet${ed.steps.length ? ': say “done” to save without it' : ''}`, true);
  }
  // Said while the builder is open: these are for the builder, not for Windows.
  function heard(list) {
    if (mode !== 'build' || !ed) return false;
    const s = norm(list[0]);
    if (/^(?:add (?:that|it|this)(?: as a step)?|add step)$/.test(s)) { const t = ed.last || (ed.tried && ed.tried.ok && ed.tried.text); if (t) { add(t); ed.tried = null; tell(`Added “${t}”`); } else tell('Try a step first, then say “add that”', true); return true; }
    if (/^(?:run all|run (?:it|them|the steps|all steps)|try (?:it|all|them) all)$/.test(s)) { runAll(); return true; }
    if (/^(?:done|i m done|that s it|finished|save|save (?:it|that|command|the command|this command))$/.test(s)) { if (busy()) { ed.saveNext = true; tell('Saving when the last step finishes'); } else save(); return true; }
    if (/^(?:discard|cancel) (?:the |this )?command$/.test(s)) { ed = null; show(null); state('Discarded. Nothing was saved', document.body.dataset.mic); return true; }
    const called = String(list[0]).match(/^\s*(?:please )?(?:call|name) (?:it|this command)\s+(.+?)[.!?]*\s*$/i);
    if (called) { ed.name = called[1]; ed.note = { text: `Named “${ed.name}”` }; changed(); return true; }
    if (/^(?:remove|delete|undo) (?:the )?last step$/.test(s)) { const x = ed.steps.pop(); if (x) { ed.note = { text: `Removed “${x.text}”` }; changed(); } return true; }
    return false;
  }
  window.GroundMine = { result, heard, refresh, open: show };
  refresh();
})();
