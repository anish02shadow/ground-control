// node app/test-listen.js : checks app/listen.js with a pretend speech recognizer and a pretend clock, including the
// case where recognition gets stuck on one word ("take") and nothing after it comes through.
const { create } = require('./listen');
let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };

// A clock that only moves when the test says so.
function Clock() {
  let t = 0, id = 0; const due = new Map();
  return {
    now: () => t, set: (f, ms) => { due.set(++id, { at: t + ms, f }); return id; }, clear: (i) => due.delete(i),
    tick(ms) { const end = t + ms; for (;;) { let next = null; for (const [i, d] of due) if (d.at <= end && (!next || d.at < next[1].at)) next = [i, d]; if (!next) break; due.delete(next[0]); t = next[1].at; next[1].f(); } t = end; },
  };
}
// A recognizer like Chrome's. say() sends a result; isFinal marks the words as settled.
function Rig(o = {}) {
  const made = [], opt = { stopEnds: true, starts: true, ...o };
  class Rec {
    constructor() { made.push(this); this.results = []; this.calls = []; }
    start(t) { this.calls.push(t ? 'start ' + t : 'start'); if (opt.starts) this.onstart && this.onstart(); }
    stop() { this.calls.push('stop'); if (!opt.stopEnds) return; const last = this.results[this.results.length - 1]; if (last && !last.isFinal) { last.isFinal = true; this.emit(this.results.length - 1); } this.onend && this.onend(); }
    abort() { this.calls.push('abort'); this.onend && this.onend(); }
    emit(from) { this.onresult && this.onresult({ resultIndex: from, results: this.results }); }
    say(text, final = false) { const last = this.results[this.results.length - 1], r = Object.assign([{ transcript: text }, { transcript: text + ' x' }], { isFinal: final }); if (last && !last.isFinal) this.results[this.results.length - 1] = r; else this.results.push(r); this.emit(this.results.length - 1); }
    end() { this.onend && this.onend(); }
  }
  const clock = Clock(), got = [];
  const ear = create({ Recognition: Rec, lang: 'en-IN', clock, track: () => opt.track || null, onStart: () => got.push('start'), onInterim: (t) => got.push('~' + t), onFinal: (a) => got.push('=' + a[0]), onReset: () => got.push('reset'), onError: (k) => got.push('!' + k) });
  return { made, clock, got, ear, opt, cur: () => made[made.length - 1] };
}

{ // a normal phrase: grey words, then settled ones, sent once
  const r = Rig(); r.ear.start(); const a = r.cur();
  eq([a.continuous, a.interimResults, a.maxAlternatives, a.lang], [true, true, 5, 'en-IN'], 'recognizer set up');
  a.say('open'); r.clock.tick(300); a.say('open note'); r.clock.tick(300); a.say('open notepad', true); a.emit(0); r.clock.tick(10000);
  eq(r.got, ['start', '~open', '~open note', '=open notepad'], 'a phrase is heard once'); eq(a.calls, ['start'], 'nothing stopped while it works');
}
{ // stuck on "take": it is settled after 3 s and a new recognizer takes the next words
  const r = Rig(); r.ear.start(); const a = r.cur();
  a.say('take'); r.clock.tick(2900); eq(a.calls, ['start'], 'not before 3 s');
  r.clock.tick(200); eq(a.calls, ['start', 'stop'], 'stuck word: asked to stop');
  r.clock.tick(1000); const b = r.cur(); eq([r.made.length, b.calls], [2, ['start']], 'a new recognizer starts');
  b.say('take a screenshot', true); eq(r.got, ['start', '~take', '=take', 'start', '=take a screenshot'], 'new words come through after the stuck one');
}
{ // stuck and the recognizer doesn't even end when asked: it is thrown away
  const r = Rig({ stopEnds: false }); r.ear.start(); const a = r.cur();
  a.say('take'); r.clock.tick(3000 + 1500);
  eq([a.calls, r.made.length], [['start', 'stop', 'abort'], 2], 'hung recognizer replaced'); eq(r.got.slice(-2), ['reset', 'start'], 'stuck word cleared off the screen');
  a.say('ghost words', true); eq(r.got.includes('=ghost words'), false, 'the old one is ignored after that');
  r.cur().say('scroll down', true); eq(r.got[r.got.length - 1], '=scroll down', 'and the new one is heard');
}
{ // words that keep changing but never settle are settled after 15 s
  const r = Rig(); r.ear.start(); const a = r.cur();
  for (let i = 1; i <= 8; i++) { a.say('word '.repeat(i).trim()); r.clock.tick(2000); }
  eq(a.calls, ['start', 'stop'], 'phrase that never settles is stopped at 15 s');
}
{ // the recognizer ends by itself: it starts again, no more than once a second
  const r = Rig(); r.ear.start(); const a = r.cur();
  a.say('open'); a.end(); eq(r.got.slice(-1), ['reset'], 'unsettled words cleared when it ends');
  r.clock.tick(900); eq(r.made.length, 1, 'waits'); r.clock.tick(200); eq(r.made.length, 2, 'starts again');
  r.clock.tick(5000); r.cur().end(); r.clock.tick(0); eq(r.made.length, 3, 'at once when it ran for a while');
}
{ // a restart that never begins is tried again with a new recognizer
  const r = Rig(); r.ear.start(); r.opt.starts = false; r.cur().end(); r.clock.tick(1000); const b = r.cur();
  r.opt.starts = true; r.clock.tick(3900); eq(r.made.length, 2, 'gives it 4 s'); r.clock.tick(100);
  eq([r.made.length, b.calls], [3, ['start', 'abort']], 'restart that hangs is replaced'); eq(r.got.slice(-1), ['start'], 'and the new one runs');
}
{ // the microphone is blocked: it says so and stops
  const r = Rig(); r.ear.start(); const a = r.cur(); a.onerror({ error: 'not-allowed' }); a.end(); r.clock.tick(10000);
  eq([r.got.slice(-1)[0], r.made.length, r.ear.listening], ['!blocked', 1, false], 'blocked microphone stops');
}
{ // no internet: it says so and keeps trying
  const r = Rig(); r.ear.start(); const a = r.cur(); a.onerror({ error: 'network' }); a.end(); r.clock.tick(1000);
  eq([r.got.includes('!network'), r.made.length], [true, 2], 'network error tries again');
}
{ // stop: nothing restarts and late words are ignored
  const r = Rig(); r.ear.start(); const a = r.cur(); a.say('open'); r.ear.stop(); r.clock.tick(20000);
  eq([r.made.length, a.calls], [1, ['start', 'abort']], 'stopped stays stopped'); a.say('close', true); eq(r.got.includes('=close'), false, 'late words ignored');
}
{ // the first start can wait for the person to allow the microphone, so it is not restarted then
  const r = Rig({ starts: false }); r.ear.start(); r.clock.tick(60000); eq(r.made.length, 1, 'no restarts before the microphone is allowed');
}

{ // push-to-talk: the key is let go mid-phrase, and the last words still come through once
  const r = Rig(); r.ear.start(); const a = r.cur(); a.say('open note'); r.ear.finish();
  eq([r.got.slice(-1)[0], a.calls], ['=open note', ['start', 'stop']], 'let go: asked to stop and the words are settled');
  r.clock.tick(20000); eq([r.made.length, r.ear.listening], [1, false], 'nothing starts again after letting go');
  a.say('late', true); eq(r.got.includes('=late'), false, 'nothing after it ended');
}
{ // push-to-talk: the recognizer doesn't end when asked, so the half-heard words are handed over as they are
  const r = Rig({ stopEnds: false }); r.ear.start(); const a = r.cur(); a.say('volume thirty'); r.ear.finish();
  r.clock.tick(1400); eq(r.got.includes('=volume thirty'), false, 'waits for the recognizer first');
  a.say('volume 30', true); eq(r.got.slice(-1), ['=volume 30'], 'its own settled words win if they come in time');
  r.clock.tick(200); eq([a.calls, r.got.filter((g) => g[0] === '=').length], [['start', 'stop', 'abort'], 1], 'then thrown away, words sent once');
}
{ // push-to-talk: no settled words in time
  const r = Rig({ stopEnds: false }); r.ear.start(); const a = r.cur(); a.say('scroll down'); r.ear.finish(); r.clock.tick(1500);
  eq(r.got.slice(-1), ['=scroll down'], 'half-heard words handed over after 1.5 s');
}
{ // push-to-talk: pressed again before the last phrase was settled; the last one is sent first, then the new one listens
  const r = Rig({ stopEnds: false }); r.ear.start(); const a = r.cur(); a.say('open notepad'); r.ear.finish(); r.clock.tick(300);
  r.ear.start(); const b = r.cur(); eq([r.got.slice(-2), r.made.length], [['=open notepad', 'start'], 2], 'old phrase sent, new recognizer started');
  b.say('type hello', true); eq(r.got.slice(-1), ['=type hello'], 'new phrase heard');
}
{ // push-to-talk: cancelled (another key was pressed while holding): what was heard is dropped
  const r = Rig({ stopEnds: false }); r.ear.start(); const a = r.cur(); a.say('copy'); r.ear.finish(); r.ear.stop(); r.clock.tick(5000);
  eq(r.got.some((g) => g[0] === '='), false, 'nothing sent after a cancel');
  const q = Rig(); q.ear.start(); q.cur().say('copy'); q.ear.stop(); q.clock.tick(5000); eq(q.got.some((g) => g[0] === '='), false, 'nor when cancelled while held');
}
{ // push-to-talk: let go before the recognizer even began
  const r = Rig({ starts: false }); r.ear.start(); r.ear.finish(); r.clock.tick(5000); eq([r.got.length, r.made.length], [0, 1], 'nothing sent, nothing restarted');
}

{ // a picked microphone: every recognizer hears its track
  const r = Rig({ track: 'headset' }); r.ear.start(); r.cur().say('take'); r.clock.tick(4000);
  eq([r.made[0].calls[0], r.made[1].calls[0]], ['start headset', 'start headset'], 'the picked microphone is used, also after a restart');
}

console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
