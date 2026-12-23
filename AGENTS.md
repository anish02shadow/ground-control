# Ground Control: read this before changing anything

Ground Control is free voice control for Windows. You say "open Notepad" or "click Save" and it happens. It matches
words against plain rules (regular expressions) on the person's own computer. An optional download, the AI helper, is asked only
when no rule has an answer; without it nothing changes.
It is plain JavaScript on Node 22 or newer, plus one C# file. There is no build step, framework, TypeScript or linter.

## How a spoken phrase travels

1. The window (`app/page.js`, with `app/listen.js`) gets words from the browser's speech recognition and posts them to `/say`.
2. `app/server.js` checks the token and calls `submit()` in `app/actions.js`.
3. `understand()` in `app/actions.js` tries the person's own commands first (`app/mine.js`), then `parse()` in `app/parse.js`.
4. `parse()` returns a list of plain objects, or `null` for ordinary talk: `volume 30` gives
   `[{ id: 'run', cmd: 'set_volume', args: { percent: 30 } }]`.
5. `app/actions.js` queues them and runs each one with the function `DO[id]`.
6. That function presses, clicks or reads through `ask()` (`app/helper.js` talks to `app/helper.cs`), finds named things
   with `app/resolve.js`, or runs a system command from `lib/commands/`.
7. The result `{ ok, message }` goes to the caption on screen (`say()` in `app/actions.js`, drawn by `app/helper.cs`) and to the
   window's Done list (`report()` in `app/server.js`).

## Find your task

Open the recipe first. Open a guide only if the recipe isn't enough.

| You want to | Recipe | Main files | Test file |
| --- | --- | --- | --- |
| Make a phrase understood, or fix one | [new phrase](docs/recipes/new-phrase.md) | `app/parse.js`, `app/words.js` | `app/test.js` |
| Make it do something new | [new action](docs/recipes/new-action.md) | `app/actions.js` or `lib/commands/` | `app/test.js`, `app/test-screen.js` |
| Read or press something new in Windows | [helper command](docs/recipes/helper-command.md) | `app/helper.cs` | `app/test-screen.js` |
| Add a setting under the gear | [gear setting](docs/recipes/gear-setting.md) | `app/page.html`, `app/page.js`, sometimes `app/server.js` and `app/actions.js` | by hand; `app/test.js` for the laptop side |
| Change the window | [window change](docs/recipes/window-change.md) | `app/page.html`, `app/page.js`, `app/ui/app.css` | by hand |

| Other changes | File | Test file |
| --- | --- | --- |
| A site, folder, key name, or another word for a button | `app/words.js` (`SITES`, `FOLDERS`, `KEYS`, `SAME`) | `app/test.js` |
| It clicks the wrong thing | `app/resolve.js` | `app/test.js`, "Finding things" |
| The examples under "All you can say" | `app/phrases.js` (examples only, not rules) | `app/test-screen.js` checks them by itself |
| Your own commands: saving, names, "when I say" | `app/mine.js` | `app/test-mine.js` |
| Your own commands: the builder screen | `app/mine-ui.js` | by hand |
| Listening stops or gets stuck | `app/listen.js` | `app/test-listen.js` |
| Local speech (Whisper, Parakeet, Windows speech) | `app/whisper.js`, `app/parakeet-worker.js`, `app/native-speech.js` | `app/whisper.test.js` |
| The AI helper and the downloads | `app/smart.js`, `app/brain.js`, `app/extras.js` ([guide](docs/ai-helper.md)) | `app/test-smart.js` |
| Use Ground Control from another program | `index.js` ([package API](docs/NOODLE-PACKAGE.md)) | `app/test-helper.js` |
| The download, the icon, a release | `packaging/` | [guide](docs/releases.md) |

Guides: [parser](docs/parser.md), [actions](docs/actions.md), [helper](docs/helper.md) ·
[window and your own commands](docs/window.md), [download and releases](docs/releases.md).
The people's version of the rules is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Commands you can run

```
npm ci                  # only if node_modules is missing
npm test                # every automatic test, a few seconds, touches nothing on the computer
node app/test.js        # one test file on its own
node app/sweep.js       # 17,000 more phrases; run it after changing parse.js, words.js or resolve.js
node -p "JSON.stringify(require('./app/parse').parse('volume 30'))"    # what a phrase means right now
```

## Hard rules

1. **Never run `npm start` or `node app/server.js` to check your work.** It opens a window and controls this computer.
   Never call `lib/commands` handlers from a script either: they really shut down, mute or delete.
2. **Anything that can't be undone asks for a spoken "yes" first** (shut down, delete for good, risky terminal commands).
   Never remove, skip or weaken that. New ones need it too: see "Asking for yes" in [docs/actions.md](docs/actions.md).
3. **Rules first, no cloud service of our own.** Commands are matched by plain rules, and everything must work without any model.
   The two exceptions are off unless the person gets them: local speech-to-text ([local speech](docs/LOCAL-WHISPER.md)), and the
   [AI helper](docs/ai-helper.md), which only chooses what to do when the rules have no answer. It does one step, and asks before
   anything that can't be undone and before every click it found in a picture. Never loosen that. The server stays on `127.0.0.1`.
4. **Every server route that does or tells something checks `x-voice-token`.** Files reach the browser only through the
   `FILES` list in `app/server.js`. Never serve a path taken from the request.
5. **No new npm packages** unless the task says so.
6. **Don't push, tag, or open a pull request** unless you were told to. Pushing a `v*` tag publishes a release at once.
7. **Never delete or loosen a test to make it pass.** If a change makes another test line fail, the change is wrong.

## Working in these files

- **Lines are very long** (some over 1,000 characters). Search for a name, then read a few lines around it. Don't print
  whole files; cut long lines off, or one file fills your memory. The big files are split by comments like
  `// ---- Typing ----`: search for `// ----` to list them.
- **Edit small pieces.** Replace a short, unique piece of text or add a new line. Never reformat, re-wrap or rewrite a file.
- **Line endings:** on Windows the files may have CRLF. A script that looks for `\n` must handle `\r\n` as well. Git
  stores LF, so either is fine to save.
- **Files are UTF-8** with characters like × “ ” … in them. Windows PowerShell's `Get-Content` and `Set-Content`
  damage those, so edit with your editing tool or with Node.
- `app/parse.js` and `app/words.js` also run in the browser: no `fs`, no `process`, and no `require` except `./words`.
- Match the style around you: short names, 2 spaces, single quotes, semicolons, one rule per line even when it is long.
- Comments and messages are plain short sentences that say why. The person is called "you" or "the person".
- What the window and the caption say is short and plain: `Can't see "Save" on screen`, not `Element not found`.
- Stay on the task. If you see another problem, mention it at the end instead of fixing it.

## Done means

1. You added a test line for the new behaviour and saw it fail before your change.
2. `npm test` passes, with more checks than before. `node app/sweep.js` passes if you touched the parser or `resolve.js`.
3. `git diff` shows only lines you meant to change.
4. If people should know about it, `app/phrases.js` (and `README.md` if it is a headline feature) has an example.
5. If it touches the screen, the window or `lib/`, add a line to `docs/manual-test.md`, and say in your answer that it was
   **not tried on a real screen** (in your answer, not in that file). Never claim you tried something you didn't.
