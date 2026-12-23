# Actions: running the commands

File: `app/actions.js`. To add an action, use the [new action recipe](recipes/new-action.md).

## From a phrase to a result

`submit()` works out what was said (`understand()`) and puts a job in `queue`. `work()` takes jobs one at a time and calls
`runJob()`, which calls `doOne()` for each command. `doOne()` tidies up (old numbers, old questions) and calls `act()`, which
calls `DO[c.id](c, o)`.

- `c` is the command object from the parser.
- `o` is what the runner knows. `o.sure` is true after a spoken "yes".

Every action returns `ok('Saved')` or `no("Can't see a Save button")`. The text is the caption, so say what happened in a few
words. Extra fields: `ok(text, { asked: true })` means it now waits for an answer.

Some commands never wait in the queue and are handled inside `submit()`: `pause`, `resume`, `stop`, `queue`, `unqueue`.

## Who draws the caption

`say(text)` draws it, and it is called from more than one place. A change to the caption has to think of all of them:

- `runJob`: the result of every command that waited its turn, including questions (`r.asked`).
- `submit`: "Not a command", "Next: ...", and, through `now()`, the answers of commands that never wait ("Paused", "Stopped").
- `ring`: "Time's up".
- `app/helper.cs` draws "Listening..." by itself while the push-to-talk key is held (`OnKey`).

## Where things are in actions.js

Search for the section title, or for the function name.

| Section (`// ---- ...`) | Functions |
| --- | --- |
| (top of the file) | `ok`, `no`, `say` (caption), `nap`, `ALLOWED`, `run` (system commands), `confirmStep` |
| Which app is in front | `GROUPS`, `inGroup`, `shortcut`, `keyType`, `shell` |
| Small helpers | `timer`, `calc`, `stamp` |
| The window and the keyboard | `target` (the window in front), `focused`, `keys`, `write` (types text) |
| Seeing | `View`: `ui()` reads the window, `all()` adds words and icons from the picture, `find()` |
| Numbers and the grid | `number`, `grid`, `clear`, `shown` |
| From a target to a point | `locate` (find it, then act on it), `clicker` (the click), `named` (first of several names), `closest` |
| The AI helper | `aiPick` (the thing you mean), `think` (words no rule knew), `askFirst`, `still` ([guide](ai-helper.md)) |
| Apps and windows | `open`, `openApp`, `switchTo`, `goto`, `tab`, `state`, `close`, `visit` (a web address), `folder` |
| Typing | `type`, `spoken` (says "comma", types ","), `field`, `edit`, `scratch`, `clearField` |
| Search | `search`, `findText`, `FINDERS` |
| Video and music | `media`, `seek`, `speed`, `playerOption`, `playerSwitch`, `PLAYER_KEYS`, `wake`, `playerButton` |
| Scrolling | `scroll`, `edge`, `scrollTo` |
| Switches, sliders, menus | `toggle`, `setValue`, `nudge`, `expand`, `choose` |
| Popups | `dismiss`, `COOKIES` |
| Each action | `DO`: the list from a command's `id` to the function that does it |
| Your own commands | `runMine`, `teachDo`, `forget`, `act`, `doOne` |
| One phrase | `understand`, `own`, `submit`, `work`, `runJob`, `dropOne`, `front` |
| Push-to-talk | `TALK_KEYS`, `pushToTalk`, `init`, `stop` |

## Asking for yes

Anything that deletes, publishes, or takes the laptop away from the person waits for a spoken "yes". `confirmStep(what, then)`
keeps the command in `pending` for 20 seconds. "yes" runs it with `o.sure`; anything else said drops it. Three ways to get there:

1. **In the parser:** `confirm('restart the laptop', run('restart'))`. The caption says: Say "yes" to restart the laptop, or "cancel".
2. **In an action:** `if (!o.sure) return confirmStep('delete your command', c);` as `shell` does for risky commands.
3. **System commands with `tier: 3`** ask by themselves, in `run()`. Keep this even when the parser asks as well: `o.sure`
   answers both, so the person is asked once. The question is then the command's `description`, without its values, so when the
   phrase has a value (a time, a name), use `confirm` in the parser too and put the value in its words.

## System commands (`lib/commands/`)

Each file exports a list of commands:

```js
{
  id: 'memory_usage', tier: 1, keywords: ['memory', 'ram'],
  description: 'Current memory use.',
  handler: async () => { const m = await si.mem(); return { message: `Using ${gb(m.active)} of ${gb(m.total)} GB RAM.` }; }
},
```

- `tier`: 1 only reads, 2 changes something, 3 can't be undone and asks for "yes".
- `params` describes the values; `validate()` in `lib/commands/index.js` checks type, `min`, `max`, `enum` and `required`.
- `handler` returns `{ message }` or throws an `Error` with a plain sentence.
- `description` of a tier 3 command is what the person hears in the question.
- Voice can run only the ids listed in `ALLOWED` in `app/actions.js`. Most of `lib/commands/` is not listed. **Look there
  before writing a new one:** it may exist already and only need the phrase and the `ALLOWED` entry.
- Run programs with `exec(file, [args])` from `lib/util.js`, and PowerShell with `ps(script, { ARG1: value })` from `lib/win`.
  Never put a spoken word inside the script text. Pass it as an argument, and read it as `$env:ARG1`.

`lib/` came from an earlier app with a phone, so it still mentions a phone and has parts voice doesn't use (`keywords`,
`anthropicTools` and similar in `index.js`, pairing in `store.js`). Nothing calls them. Don't build on them.

## Things that catch people out

- **The result is not checked.** Actions don't look again to see if the click worked; the person is watching the screen.
- `target()` brings the person's app to the front. `target(true)` only looks. Call `target()` before pressing keys.
- Use `nap(ms)` for waiting, not `sleep`: "stop" ends a `nap` at once. In a loop, also check `!halt`.
- `KEEPS` lists the actions that leave the orange numbers on screen. Every other action clears them first.
- `SLOW` lists actions after which the next step waits a little longer.
- `helper.ask` and `registry.run` are looked up at each call so that tests can replace them. Don't copy them into a `const`.
