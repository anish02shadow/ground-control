# Recipe: make it do something new

First look whether it exists already:

- Search `lib/commands/` for a word like `brightness`. Many commands there have no phrase yet.
- Search `DO = {` in `app/actions.js` for something close, like `scroll` or `media`.

Pick **A** for something about the laptop or Windows itself (battery, sound, power). Pick **B** for something in the app on screen,
or something Ground Control does by itself.

## A. A system command

Four places. The example is "how much memory is used".

1. **The command**, in the file in `lib/commands/` that fits. Skip this if it exists.

   ```js
   {
     id: 'memory_usage', tier: 1, keywords: ['memory', 'ram'],
     description: 'Current memory use.',
     handler: async () => { const m = await si.mem(); return { message: `Using ${gb(m.active)} of ${gb(m.total)} GB RAM.` }; }
   },
   ```

   `tier` is 1 for reading, 2 for changing, 3 for anything that can't be undone.
2. **Permission:** add the id to `ALLOWED` in `app/actions.js`. Without it the caption says "Not allowed in this test".
3. **The phrase:** a rule in `MORE` in `app/parse.js` that gives `run('memory_usage')`, or `run('set_volume', { percent })` with
   values. The names in the second part must be the names in the command's `params`. See [new phrase](new-phrase.md).
4. **The test:** `how much memory is used | run memory_usage` in `SAY` in `app/test.js`.

**If it is tier 3** (also when the command exists already: look at its `tier`), do all of these as well. The example is "empty the recycle bin":

- The rule says it back first: `confirm('empty the Recycle Bin. The files in it are deleted for good', run('empty_recycle_bin'))`.
  The words come after `Say "yes" to`.
- Add the id to the part of `ALLOWED` under the comment about a spoken "yes".
- `app/test.js` has a check named `'command ' + id` with a list of the tier 3 commands voice may run. Add the id there.
  A failure that says `command your_id` means this list.
  It is there so nobody adds one by accident. Never lower a tier to get past it.
- In `app/test-screen.js`, under "Said back first", add a check that nothing runs before "yes" and that it runs after it. Copy
  the one for `shut down the laptop`. That block replaces `reg.run` with a pretend one: add your id to its list of commands
  that ask, and keep your check between the two lines that replace and restore `reg.run`.

**Danger:** in `app/test-screen.js`, a phrase that gives `run ...` outside that block runs the real command on your computer.

## B. An action in app/actions.js

The example is "what is 25 times 4", which gives `{ id: 'calc', a: 25, op: '*', b: 4 }`.

1. **The phrase:** a rule in `app/parse.js` that returns an object with a new `id`. Use short lower-case names.
2. **The function**, in the section of `app/actions.js` that fits. The table in [docs/actions.md](../actions.md) lists them:

   ```js
   function calc({ a, op, b }) {
     if (op === '/' && b === 0) return no("Can't divide by zero");
     const r = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[op]; return ok(`${nice(a)} ${SIGN[op]} ${nice(b)} = ${nice(r)}`);
   }
   ```

   (The real one is a little longer.) Always return `ok(...)` or `no(...)`.
3. **The name:** add it to `DO` in `app/actions.js`. `calc,` is short for `calc: calc`. If the id and the function have different
   names, write both: `edge, scrollto: scrollTo`.
4. **Two tests:**
   - the phrase in `SAY` in `app/test.js`: `what is 25 times 4 | calc a=25 op=* b=4`
   - what it does, in `app/test-screen.js`, against a pretend screen:

   ```js
   s = scene({}); helper.ask = s.ask; r = await A.handle('what is 12 times 7'); eq(r.message, '12 × 7 = 84', 'times');
   ```

   For keys, clicks and typing, `s.did` lists what was pressed. `K('ctrl+g')` is how a key press looks in that list:

   ```js
   s = scene({ proc: 'chrome', title: 'News - Google Chrome' }); out = await run('show the bookmarks bar', s); eq(out.did, [K('ctrl+shift+b')], 'browser bookmarks bar');
   ```

Building blocks for B: `keys('ctrl+s', 1, 'Saved')`, `write(text)`, `locate(c.target, clicker({}))`, `named(['Send', 'Submit'])`,
`confirmStep(...)`. If none of them can do it, you need a [helper command](helper-command.md).

## Finish

Run `npm test` and `node app/sweep.js`. Add an example to `app/phrases.js`. Add a line to `docs/manual-test.md` if it does something a
test can't see: a press, a click, a change to the laptop.
