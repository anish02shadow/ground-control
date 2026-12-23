# Contributing to Ground Control

Thanks for helping. Ground Control lets people control Windows with their voice, using plain rules on their own
computer, and no AI model unless you turn one on. Changes that keep it that way are very welcome: new phrases, apps it doesn't handle yet,
fixes for things it clicks wrong, and clearer words in the window.

## Before you start

- For a bug, open an issue with what you said, which app was in front and what the caption at the bottom of the screen said.
- For a bigger change, open an issue first so we can agree on the idea before you spend time on it.
- Small fixes (a typo, a phrase that isn't understood) can go straight to a pull request.

## Set up

You need Node.js 22 or newer. The app itself only runs on Windows 10 or 11, but the tests run on any system.

```
npm ci
npm test
npm start        # Windows only: opens the window
```

## Where things are

| Folder or file | What it does |
| --- | --- |
| `app/parse.js`, `app/words.js` | Turn what was said into commands, with plain rules |
| `app/resolve.js` | Find the thing that was named on screen |
| `app/actions.js` | Run the commands, one after another |
| `app/helper.cs` | The Windows helper: reads the screen, clicks, types, draws the numbers and the caption |
| `app/page.html`, `app/page.js`, `app/ui/` | The window |
| `app/listen.js` | Keeps speech recognition running in the window, and restarts it when it gets stuck on a word |
| `app/phrases.js` | The examples under "All you can say" |
| `lib/commands/` | System commands: volume, brightness, Wi-Fi, apps and more |
| `packaging/` | The Windows download and the icon |

## Adding or fixing a phrase

1. Add the phrase and the command it should give to the `SAY` list in `app/test.js` (one line, `phrase | command`).
2. Run `npm test` and watch it fail.
3. Change the rules in `app/parse.js` or the word lists in `app/words.js` until it passes, without breaking any other line.
4. If people should see it, add an example to `app/phrases.js`.

## Changes that touch the screen

The tests can't press anything on a real Windows screen. If you change `app/helper.cs`, `app/actions.js`,
`app/resolve.js` or anything in `lib/win/`, try it on Windows and go through the matching part of
[docs/manual-test.md](docs/manual-test.md). Say in your pull request what you tried and on which Windows version.

## Keep to these

- No cloud service, and no AI in the way of the rules. Ground Control must keep working with nothing but the browser's own speech
  service. The [AI helper](docs/ai-helper.md) is an extra download, asked only when no rule has an answer.
- Nothing leaves the computer. The window only listens on `127.0.0.1`, and only the page that has the token can send commands.
- Anything that can't be undone (shutting down, deleting for good, a risky terminal command) asks for a spoken "yes" first.
- New packages only when there is no small way without them. Say why in the pull request, and add the package and its
  licence to `THIRD_PARTY_NOTICES.md`.
- Write what the window says in plain, short words.

## The icon

The window and taskbar icon (`app/ui/icon.ico`) is drawn by `packaging/icons.js`. To change it, change that script and
run `npm run icons`. `npm test` checks the icon file matches the script.

## Pull requests

- Keep each pull request to one change, and say what it fixes or adds.
- `npm test` has to pass. The **Tests** check runs it on every pull request.
- By sending a pull request you agree that your change is shared under the project's [MIT licence](LICENSE).

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
