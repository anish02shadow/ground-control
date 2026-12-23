# The window, and your own commands

The window is a plain web page opened by Chrome or Edge. No framework and no build step. Change a setting with the
[gear setting recipe](recipes/gear-setting.md), and anything else with the [window change recipe](recipes/window-change.md).

| File | What it has |
| --- | --- |
| `app/page.html` | all the fixed parts, each with an `id` |
| `app/page.js` | what the parts do: settings, status, Now and Done lists, push-to-talk, sending phrases |
| `app/mine-ui.js` | the "Your commands" list and builder |
| `app/listen.js` | keeps speech recognition running; also runs in the tests |
| `app/phrases.js` | the examples under "All you can say" |
| `app/ui/app.css` | all the styles, light and dark |
| `app/server.js` | serves these files and answers the page |

The scripts load in the order at the bottom of `page.html`: `listen.js`, `phrases.js`, `parse.js`, `page.js`, `mine-ui.js`. They share
one space of global names, so a new `const` in `page.js` must not reuse a name from it. `mine-ui.js` uses `$`, `el`, `svg`, `H`, `send`,
`tint` and `state` from `page.js`.

Small helpers in `page.js`: `$('gear')` finds an element by id. `el('p', 'note', 'Saved')` makes `<p class="note">Saved</p>`.
**Show spoken words with `el()` or `textContent`, never with `innerHTML`.** `state(text, mic)` sets the line under the card.

## Talking to the server

Each request sends the header object `H`, which has the token. Without it the server answers 404.

| Request | Body | Answer |
| --- | --- | --- |
| `GET /results` | | stays open; one line of JSON for each event |
| `GET /front` | | the window in front |
| `GET /ai`, `POST /ai` | `{ op, kind }`; `op` is `on`, `off`, `get`, `stop` or `remove`, `kind` is `ai` or `speech` | the AI helper and the downloads |
| `POST /say` | `{ text: [best guess, other guesses], source, direct }`; `direct` when typed or said with the talk key | `{ n, text, waiting }`; the result comes later on `/results` |
| `POST /drop` | `{ n }` | drops one waiting command |
| `POST /ptt` | `{ key }` | which key to hold to talk |
| `GET /mine`, `POST /mine` | `{ op, name, steps, was }`; `op` is `check`, `save`, `delete`, `deleteAll` or `run` | your own commands |

`finished()` in `page.js` gets every `/results` event. `type: 'queue'` is the line-up, `type: 'ptt'` is the push-to-talk key, `type: 'ai'` is the AI helper and the downloads, and one
without a `type` is a finished command.

**A new file** for the page needs a line in `FILES` in `server.js` and, for a new kind of file, in `TYPES`.
**A new route** copies the shape of `/ptt`: check the method, the path and the token, limit the size of the body, and answer
400 when the JSON is bad. `npm test` doesn't cover the routes.

## What the page remembers

Settings are in the browser's `localStorage`: `theme`, `lang`, `mic`, `pttKey`, `engine`, `ai`, `steps` (first-run ticks). The server never sees
them. A setting it needs is sent when the page opens and again when it changes, as `arm()` does for `pttKey`.

## Your own commands

`app/mine.js` stores them and has no screen code. A command is `{ name, steps }`, and each step is a phrase.

- They are in `%APPDATA%\Ground Control\commands.json`. Tests set `GC_HOME` to a temporary folder **before** loading `mine.js`.
  Any script that loads `mine.js` and saves must do the same, or it changes the person's real commands.
- `badName()` says why a name can't be used. Names that already mean something are refused (`taken()`, `KEPT`).
- `teach()` reads "when I say X, do Y and Z". `check()` finds everything wrong before `save()`.
- `own()` in `actions.js` runs them before the parser. `runMine()` runs the steps, stops at the first that fails, and waits for "yes".
- The builder in `mine-ui.js`: `build()` opens it, `draw()` draws it again from the object `ed`, `result()` hears every finished command,
  `heard()` takes words meant for the builder ("done", "run all", "remove last step").
- An action opens the builder by returning `{ builder: ... }` in its result (`teachDo`, `mylist`).
