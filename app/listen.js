// The microphone side of the window: keeps the browser's speech recognition running, and gets it going again when it
// gets stuck. Works in the page (window.GroundListen) and in Node for the tests (require('./listen')).
//
// Chrome and Edge sometimes stop on a half-heard word, like "take": the grey word stays, nothing after it comes
// through, and the recognizer never says it has ended, so nothing restarts it. So:
//   - a word that sits unchanged for STUCK_MS, or a phrase that has not settled after LONG_MS, is settled by asking
//     the recognizer to stop (it then hands over what it heard and ends, and a fresh one starts);
//   - if it doesn't end within KILL_MS, it is thrown away and a new one starts;
//   - if a restart doesn't begin within START_MS, it is tried again with a new one.
// Every start uses a new recognizer, and anything an old one says late is ignored.
//
// Push-to-talk uses finish() when the key is let go: listening stops, but what was said still comes through. The
// recognizer is asked to stop, which makes it settle the last words; if it hasn't ended within KILL_MS, the words it
// was still hearing are handed over as they are.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.GroundListen = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const TIMES = { STUCK_MS: 3000, LONG_MS: 15000, KILL_MS: 1500, START_MS: 4000, GAP_MS: 1000 };
  const nop = () => {};
  // o: { Recognition, lang, track() (a microphone's audio track to hear, or null for the default one), onStart, onSound, onInterim(text), onFinal(alternatives), onReset(), onError(kind), clock, times }
  // onError kinds: 'blocked' (the microphone isn't allowed; it stops), 'network', 'mic' (no microphone to listen to).
  function create(o) {
    const T = { ...TIMES, ...(o.times || {}) };
    const clock = o.clock || { now: () => Date.now(), set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t) };
    const on = { start: o.onStart || nop, sound: o.onSound || nop, interim: o.onInterim || nop, final: o.onFinal || nop, reset: o.onReset || nop, error: o.onError || nop };
    let want = false, rec = null, closing = null, lang = o.lang || 'en-US', startedAt = 0, everStarted = false, seen = 0, words = '', since = 0, made = 0;
    const timer = { stuck: 0, kill: 0, wait: 0, again: 0 };
    const clear = (k) => { if (timer[k]) clock.clear(timer[k]); timer[k] = 0; };
    const later = (k, ms, f) => { clear(k); timer[k] = clock.set(() => { timer[k] = 0; f(); }, Math.max(0, ms)); };

    // Words still being heard. Nothing changing for a while, or a phrase that never settles, means it is stuck.
    function hearing(text) {
      text = text.trim();
      if (!text) { words = ''; clear('stuck'); return; }
      if (text === words) return;
      if (!words) since = clock.now();
      words = text; on.interim(text);
      later('stuck', Math.min(T.STUCK_MS, T.LONG_MS - (clock.now() - since)), unstick);
    }
    // The half-heard words were lost (the recognizer ended or was thrown away before it settled them).
    function lost() { clear('stuck'); if (words) { words = ''; on.reset(); } }

    function unstick() {
      if (!rec || !want) return;
      const r = rec;
      try { r.stop(); } catch { /* already stopping */ }
      later('kill', T.KILL_MS, () => { if (rec === r && want) { lost(); begin(); } });
    }

    // The recognizer let go by finish() is done: hand over any words it never settled, and throw it away.
    function settle(ended) {
      const r = closing; if (!r) return; closing = null; clear('kill'); clear('stuck');
      r.onstart = r.onsoundstart = r.onresult = r.onerror = r.onend = null;
      if (!ended) try { r.abort(); } catch { /* already ended */ }
      const w = words; words = ''; if (w) on.final([w]);
    }
    function forget() { // the same, but what it heard is thrown away too (push-to-talk cancelled)
      const r = closing; if (!r) return; closing = null; clear('kill');
      r.onstart = r.onsoundstart = r.onresult = r.onerror = r.onend = null;
      try { r.abort(); } catch { /* already ended */ }
    }

    function drop() {
      clear('stuck'); clear('kill'); clear('wait'); clear('again');
      const r = rec; rec = null; if (!r) return;
      r.onstart = r.onsoundstart = r.onresult = r.onerror = r.onend = null;
      try { r.abort(); } catch { /* never started */ }
    }

    // A new recognizer, started. The old one, if any, is cut off first.
    function begin() {
      drop(); if (!want) return;
      const r = new o.Recognition(); made++;
      r.continuous = true; r.interimResults = true; r.maxAlternatives = 5; r.lang = lang;
      const mine = (f) => (e) => { if (rec === r || closing === r) f(e); };
      r.onstart = mine(() => { clear('wait'); everStarted = true; seen = 0; on.start(); });
      r.onsoundstart = mine(() => on.sound());
      r.onresult = mine((e) => {
        let text = '';
        for (let i = Math.max(seen, e.resultIndex || 0); i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) { seen = i + 1; words = ''; clear('stuck'); on.final(Array.from(res, (x) => x.transcript)); }
          else text += res[0].transcript;
        }
        hearing(text);
      });
      r.onerror = mine((e) => {
        const k = e && e.error;
        if (k === 'not-allowed' || k === 'service-not-allowed') { want = false; on.error('blocked'); }
        else if (k === 'network') on.error('network');
        else if (k === 'audio-capture') on.error('mic');
      });
      r.onend = mine(() => {
        if (closing === r) return settle(true);
        lost(); clear('kill'); clear('wait');
        r.onstart = r.onsoundstart = r.onresult = r.onerror = r.onend = null; rec = null; // it is done; the next start makes a new one
        if (!want) return;
        later('again', T.GAP_MS - (clock.now() - startedAt), begin); // never more than one start a second
      });
      rec = r; seen = 0; startedAt = clock.now();
      // Once the microphone has worked, a start that doesn't begin is tried again. Not before: the first start may be
      // waiting for the person to allow the microphone.
      if (everStarted) later('wait', T.START_MS, () => { if (rec === r && want) begin(); });
      const tr = o.track && o.track();
      try { if (tr) r.start(tr); else r.start(); } catch { if (tr) try { r.start(); } catch { /* the check above builds another */ } } // older browsers: the default microphone
    }

    return {
      start(l) { settle(); if (l) lang = l; want = true; words = ''; begin(); },
      stop() { want = false; forget(); words = ''; drop(); },
      // Stop listening, but still hand over what was being said (push-to-talk: the key was let go).
      finish() {
        want = false; clear('wait'); clear('again'); clear('stuck');
        const r = rec; rec = null; if (!r) { lost(); return; }
        closing = r; try { r.stop(); } catch { /* already stopping */ }
        later('kill', T.KILL_MS, () => settle());
      },
      get listening() { return want; },
      get made() { return made; }, // how many recognizers it has used, for the tests
    };
  }
  return { create, TIMES };
});
