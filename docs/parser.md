# The parser: words to commands

Files: `app/parse.js` (rules) and `app/words.js` (word lists). To add a phrase, use the
[new phrase recipe](recipes/new-phrase.md). This guide explains how the rules work.

## What happens to a phrase

`parse(text)` returns a list of commands, or `null` when it isn't a command.

1. `strip()` drops politeness at the start and end ("please", "can you", "now"): `BEFORE` and `AFTER` in `words.js`.
2. `split()` cuts "open Notepad **and** type hello" into parts, only when both sides are commands.
3. `one()` tries the four rule lists in this order. **The first rule that matches wins**, so order matters.

| Order | List | What is in it | A rule looks like |
| --- | --- | --- | --- |
| 1 | `FIXED` | phrases with one fixed meaning | `[pattern, command or (m) => command, ok?]` |
| 2 | `MORE` | Windows, browser, files, VS Code, terminal, power, timers | `[pattern, command or (m, s) => command, ok?]` |
| 3 | `PLAYER` | captions, quality, speed: things a video player has | `[pattern, (m, s) => command]` |
| 4 | `RULES` | phrases with something to fill in: click X, type X, open X | `[pattern, (m, s) => command]` |

`m` is the regular expression match (`m[1]` is the first group) and `s` is the whole phrase. `ok` is an optional
function `(m, s) => true or false` that can refuse a match.

A rule may return `null` to mean "not this one": the search goes on with the next rule. **Not in `FIXED`:** there, `null`
ends the search and the phrase is not understood. Use `ok` to refuse in `FIXED`.

Most new phrases belong in `MORE`, next to similar ones. `RULES` is full of broad patterns like `turn (.+) (on|off)`, so a
specific phrase has to come earlier than them. `MORE` already does.

## Writing a pattern

- `re()` wraps every pattern: it must match the **whole** phrase, and capitals don't matter. Don't add `^`, `$` or flags.
- Use `(?:...)` for groups you don't need. A plain `(...)` shifts the numbers of `m[1]`, `m[2]`.
- In a backtick or quoted string, write `\\d`, not `\d`.
- People leave out or add small words, so make them optional: `(?: the| my)?`.

Pieces to reuse:

| Piece | Matches or makes |
| --- | --- |
| `${THE}` | an optional "the ", "this ", "my "... with its space: `lock ${THE}screen` |
| `${WIN}` | "window", "app", "program"... |
| `${V.open}`, `${V.close}`, ... | every way of saying that verb (`V` in `words.js`) |
| `(${NW})` with `num(m[1])` | a number, as digits or words: "5", "twenty five" |
| `(.+)` with `duration(m[1])` | a length of time in **seconds**: "5 minutes", "half an hour", "two and a half minutes" |
| `target(text)` | the thing on screen that was named, for clicks |

`num()` and `duration()` return `null` when the text isn't a number or a time. Return `null` from the rule then. The phrase goes on to
the later rules, so a broad one may still take it ("turn off X"). Check what a wrong or too large value gives.

## Making the command

| Write | For |
| --- | --- |
| `run('disk_space')`, `run('set_volume', { percent: 30 })` | a system command from `lib/commands/` |
| `key('ctrl+s', 1, 'Save')` | a shortcut that works in any app: keys, times, what the caption says |
| `appKey('browser', 'ctrl+u', 'Page source')`, `ide('f12', '...')` | a shortcut for one kind of app; elsewhere it says so |
| `keyType('ctrl+g', '42', 'Line 42', 'lines', { enter: true })` | a shortcut, then typed text |
| `shell('git status')` | a command typed into the terminal in front; risky ones ask for "yes" by themselves (`RISKY`) |
| `confirm('restart the laptop', run('restart'))` | say it back and wait for "yes" first |
| `{ id: 'timer', secs }` | any other action: `id` must be a name in `DO` in `app/actions.js` |

The first word of `appKey`, `keyType` and `in:` is a group from `GROUPS` in `app/actions.js`: `browser`, `ide`, `explorer`,
`office`, `terminal`, `shell`, `lines`. `!explorer` means every app except that one.

**Order trap:** these are `const`, so a list can only use the ones defined above it when the file loads. `appKey`, `ide`,
`keyType`, `confirm` and `shell` are defined after `FIXED`. `click`, `typed`, `level`, `LEVEL` and `any` are defined after
`MORE`. Using one too early stops the whole app with a `ReferenceError`.

## The test line

Each line in `SAY` in `app/test.js` is `phrase | command`. The command is a short form made by the function `S`:

| Command | Short form |
| --- | --- |
| `{ id: 'key', combo: 'ctrl+c', times: 2 }` | `key ctrl+c x2` |
| `{ id: 'run', cmd: 'set_volume', args: { percent: 30 } }` | `run set_volume 30` (values of `args`, without their names) |
| `confirm('restart the laptop', run('restart'))` | `confirm then=run restart ask=restart the laptop` |
| `confirm('delete it in 5 minutes', run('some_id', { minutes: 5 }))` | `confirm then=run some_id 5 ask=delete it in 5 minutes` |
| `{ id: 'timer', secs: 600, what: 'tea' }` | `timer secs=600 what=tea` |
| a click on "the gear next to Search" | `click gear < beside Search` |
| an app-only shortcut | `key f12 in=ide` |
| two commands | the two short forms with ` ; ` between them |
| not a command | `null` |

`say` is left out. If you aren't sure of the short form, run the test and read the `got` line. Copy it only after checking
that it is what the phrase should do. `SAY` is one long backtick string, so write `\\` for one backslash.

Ordinary talk must stay `null`: see the lines under `# ordinary talk does nothing`. A pattern that is too loose will act
on something the person only said to someone else.
