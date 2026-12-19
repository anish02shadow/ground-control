# The Windows helper

`app/helper.cs` is a small program that does everything that touches Windows: it reads the screen, moves the mouse, presses
keys, and draws the caption and the numbers. **It decides nothing.** Choosing what to click belongs in JavaScript
(`app/actions.js`, `app/resolve.js`). To add a command, use the [helper command recipe](recipes/helper-command.md).

`app/helper.js` compiles it on the first start, with the C# compiler that comes with Windows, into `app/bin/` (not in git).
The file name has a hash of the source, so a changed `helper.cs` is compiled again by itself.

## How the two talk

One line of text each way, with tabs between the parts. `ask('cursor')` in JavaScript sends and gets:

```
in :  12<tab>cursor
out:  12
      cursor<tab>640<tab>400
      end
```

- `ask(name, ...args)` gives the rows as lists of strings: `[['cursor', '640', '400']]`. **Numbers come back as text**, so use `+r[1]`.
- `ROW(rows, 'cursor')` in `actions.js` picks the first row that starts with that word.
- A row `error<tab>why` makes `ask` throw `Error(why)`. The person may read it, so write a plain sentence.
- `ask` removes tabs and line breaks from what it sends. Text to type is sent as base64 for that reason (see `write` in `actions.js`).
- No answer in 15 seconds is an error.
- `ptt` lines (push-to-talk key down, up, cancel) come without being asked for. `helper.js` sends them to `onKey`.

## The commands

They are the `case` lines in `Do()` in `helper.cs`.

| Command | What it does | Answer rows |
| --- | --- | --- |
| `scan front\|all\|hidden` | everything on screen, or what is scrolled away (`hidden`) | `win`, `el` |
| `target [look]` | the person's window; brings it to the front unless `look` | `window id process title x y w h inside mouseX mouseY` |
| `focused` | what has the keyboard | `focused type editable name x y w h` |
| `windows`, `tabs`, `screens`, `cursor`, `box`, `range` | read one thing | a row with the same name (`windows` gives `win`, `tabs` gives `tab`, `screens` gives `screen`) |
| `see`, `words`, `zoomwords`, `colors` | take a picture, read its words, read colours | `img`, `word`, `color` |
| `keys`, `down`, `up`, `type` | keyboard | none |
| `move`, `click`, `mouse`, `drag`, `wheel` | mouse | none |
| `focus`, `state`, `focusel`, `into`, `select`, `setrange` | windows and elements | none (`select` gives `found`) |
| `media` | what is playing | `media` |
| `say`, `marks` | draw the caption, draw the numbers | none |
| `ptt` | which key to watch | none |

An `el` row is: `id window type x y w h clickX clickY flags name help automationId`. `elements()` in `actions.js` turns it into an
object. Its flags: `e` can be used, `f` has the keyboard, `o` scrolled out of sight, `T`/`t` switched on/off, `S`/`s` selected/not,
`X`/`x` open/closed, `v` can be typed in.

## Rules for helper.cs

- **It is C# 5**, the old compiler in Windows. No `$"..."`, no `?.`, no `out var`, no `nameof`, no `=>` methods, no tuples.
  Join text with `+`.
- Clean every name that comes from a window with `Clean()`, or a tab in it breaks the row.
- Commands run one after another, except the slow reads named in `Loop()`, which get their own thread. A slow command there
  would hold up every key press.
- Windows coordinates are real pixels.
- Never send what is typed in a password field to the caption or the log.

## Checking it

This compiles the helper, asks where the mouse is, and stops. It clicks and presses nothing. Windows only:

```
node -e "const h=require('./app/helper');h.start().then(()=>h.ask('cursor')).then(r=>{console.log('ok',r);h.stop()},e=>{console.log(e.message);process.exit(1)})"
```

It prints `ok [ [ 'cursor', ... ] ]`, or the compiler's errors. Only `npm test` runs on GitHub, and it never compiles
`helper.cs`, so run this after every change to the file.
