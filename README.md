# Ground Control

[![Tests](https://github.com/anish02shadow/ground-control/actions/workflows/test.yml/badge.svg)](https://github.com/anish02shadow/ground-control/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/anish02shadow/ground-control)](https://github.com/anish02shadow/ground-control/releases/latest)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

Control Windows with your voice. No account, no subscription, and no AI unless you turn it on.

Say "show numbers" and every button, link and field on screen gets an orange number. Say the number and it's clicked.
Say "open Notepad", "scroll down a bit", "type hello world" or "volume 30" and it happens. Ground Control matches what
you say against plain rules on your own computer. It doesn't send your screen or your words to a model.

![The Ground Control window](docs/app-window.png)

## Download

**[Download for Windows](https://github.com/anish02shadow/ground-control/releases/latest/download/GroundControl-Windows.zip)** (Windows 10 or 11, 64-bit, free)

1. Right-click the zip and choose **Extract all**. It won't run from inside the zip.
2. Open the **GroundControl** folder and double-click **GroundControl.exe**.
3. If Windows says it protected your PC, choose **More info**, then **Run anyway**. Ground Control isn't signed with a
   paid certificate yet, so Windows doesn't know it. You only do this once.
4. Allow the microphone. Press **Start listening**, click on the app you want to control, and talk to it. Or, without
   pressing Start, hold **Right Ctrl**, say one thing, and let go.

The first start takes about a minute while it builds its screen helper. After that it opens in seconds.
Closing the window stops it. Nothing is installed: to remove it, delete the folder. What's new in each version is on the
[releases page](https://github.com/anish02shadow/ground-control/releases).

## Things to say

| Say | What happens |
| --- | --- |
| show numbers, then a number | clicks anything on screen by its number |
| click Save, click the gear, click three dots | clicks a button by its name or its icon |
| click Delete on the row with invoice.pdf | picks the right one when there are many |
| scroll down a bit, go to the top | scrolls |
| type hello world, new line, scratch that | types, and fixes what you typed |
| press control s, press Windows and R | presses any keys |
| open Notepad, switch to Chrome, close tab | apps, windows and tabs |
| play, pause, skip ahead 30 seconds, full screen | videos on YouTube, Netflix and more |
| volume 30, mute, turn on night light | laptop settings |
| open Notepad and type hello | several steps in one go |
| when I say start work, open Slack and open VS Code | makes your own command (see below) |
| cancel that, stop | drops the last command, or all of them |
| stop listening, start listening | pauses and carries on |

## Your own commands

Teach it a name, and saying that name runs all its steps. Press **Your commands** at the bottom of the window, then
**New command**:

1. Type the name under **When I say**, like "start work".
2. Pick a kind of step (Open an app, Go to a site, Type text, Press keys, Click, Wait, Volume, or one of your other
   commands), fill it in and press **Try it**. It really runs, so you see whether it works.
3. Press **Add**. Or turn on **Add each one that works** and just go through your routine: every command that works
   is added. The **+** between two steps adds the next one there; drag a step to move it, × to remove it.
4. **Run all** tries every step in order and ticks the ones that work. Then **Save**.

Or build it all by voice:

1. Say "when I say start work". The builder opens.
2. Say each step, one at a time: "open Slack", "open VS Code". Each one runs, and is added if it works.
3. Say "done" to save it.

You can also start with the steps, "when I say start work, open Slack and open VS Code": they're added and run at once.
While building, "remove last step", "call it focus time", "run all" and "discard command" work too. Later,
"delete command start work" asks for "yes".

The steps run one by one with the same rules as when you say them. A step that fails stops the rest, and the caption
says which. Shutting down, emptying the Recycle Bin and risky terminal commands still wait for your "yes", then the
rest carries on. A name that already means something, like "open Notepad" or "stop", can't be used. Your commands are
kept in your Windows user folder (`%APPDATA%\Ground Control\commands.json`), so a new version keeps them; deleting
the Ground Control folder doesn't remove them, so the list has **Delete all my commands**.

## Push-to-talk and your microphone

Besides **Start listening**, you can hold **Right Ctrl** at any time, say one thing, and let go: it runs when you let go.
Nothing is heard when you're not holding it, so a TV or people talking nearby can't set it off. If you press another
key while holding it, like Right Ctrl+C, that's a shortcut, so what it heard is dropped.

The gear at the top has:

- **Hold to talk:** Right Ctrl, Right Shift, Caps Lock, F8, F9, Scroll Lock, Pause, or Off. Laptops with a Copilot key
  often have no Right Ctrl, so pick Caps Lock there. Caps Lock and the F keys don't do their usual job while
  Ground Control is open.
- **Microphone:** Windows' default, or a headset or webcam microphone. The same list is under the orange card. Picking
  one needs Chrome or Edge 135 or newer; older ones use Windows' default.

## What it needs

- Google Chrome or Microsoft Edge (Edge comes with Windows). The window runs in it.
- A microphone.
- An internet connection: the browser's own speech service turns speech into words.

## Private and safe

- **No AI unless you ask for it.** Plain rules on your own computer turn your words into commands.
- **Nothing sent by Ground Control.** Your speech is turned into text by the speech service built into Chrome or Edge,
  under that browser's terms. Ground Control's window only talks to your own computer, on `127.0.0.1`.
- **A log you can read.** What it heard is kept in `program\app\log.txt`, on your computer only. Delete it any time.
- **Passwords stay private.** It never types or shows what you type in a password field.
- **It asks first.** Shutting down, restarting, emptying the Recycle Bin, deleting for good and risky terminal commands
  wait for a spoken "yes". Anything else cancels them.
- **Only its own window can send commands.** Other websites and programs can't.

## Two optional downloads

Both are under the gear, run on your own laptop, and can be removed there. Without them everything else works the same.

- **AI helper** (2.6 GB): when no rule finds what you mean, like "click the one that makes the player wider", Google's
  Gemma model picks from what is on screen. If no name fits, it looks at a picture of the window and asks before it clicks.
  It asks before anything that sends, deletes or pays, and never leaves your computer. Best with 16 GB of memory.
  [How it works](docs/ai-helper.md).
- **Parakeet** (672 MB): NVIDIA's speech model turns your speech into words on the laptop, instead of the browser's speech
  service. English only. [Whisper](docs/LOCAL-WHISPER.md) can be used as well.

## If something isn't working

- **Windows protected your PC:** choose **More info**, then **Run anyway**.
- **It doesn't hear you:** check the microphone is allowed for Chrome or Edge, and that the right one is picked under
  the orange card. Say "start listening" if the pill says Paused.
- **Holding the key does nothing:** apps running as administrator can keep their keys from Ground Control. Click
  another window, or pick another key in the gear menu.
- **It can't click inside a window:** Windows doesn't let normal programs control windows that run as administrator.
  In apps that don't name their buttons, say "show numbers" or "show grid".
- **It uses Chrome but you want Edge:** start it with `GroundControl.exe edge`.
- **The taskbar shows a globe instead of the logo:** close Ground Control, delete `program\app\chrome-profile`
  (or `edge-profile`), and start it again.

Still stuck? [Open an issue](https://github.com/anish02shadow/ground-control/issues/new/choose) with what you said,
which app was in front and what the caption at the bottom of the screen said.

## Known limits

- Windows only, and English (India, US or UK) only for now.
- It needs an internet connection for the browser's speech service.
- Speech recognition sometimes mishears names. The **Done** list shows what it heard and offers the closest fix.

## How it works

- `app/server.js` serves the small window on `127.0.0.1` only and opens it in Chrome or Edge.
- The browser hears you (the Web Speech API) and sends the words to the server. `app/listen.js` keeps it listening and
  starts it again if it gets stuck on a word.
- `app/parse.js` turns the words into commands with plain rules; `app/resolve.js` finds what you named on screen.
- `app/helper.cs` is a small Windows helper, compiled on the first start with the C# compiler that comes with Windows.
  It reads the screen through Windows accessibility ([FlaUI](https://github.com/FlaUI/FlaUI)), clicks, types and draws the numbers and the caption.
- `app/smart.js` and `app/brain.js` are the optional AI helper, asked only when the rules have no answer.
- `lib/` has the system commands: volume, brightness, Wi-Fi, Bluetooth, dark mode, battery, opening apps and websites.

## Run it from source

You need Node.js 22 or newer on Windows.

```
npm ci
npm start
```

`npm test` runs the phrase tests (they run on any system). `node packaging/build.js dist/GroundControl` builds the download folder.

## Releases

Push a tag like `v0.1.0` and the **Build Windows download** workflow builds `GroundControl-Windows.zip` on Windows and
publishes a release with it. Its notes come from `docs/release-notes/<tag>.md` when that file exists. The download link
above always points at the newest release. Run the workflow by hand for a draft release instead.

## Help make it better

Ideas, new phrases and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests and where
things are, and the [code of conduct](CODE_OF_CONDUCT.md). Found a security problem? Please report it privately, as
[SECURITY.md](SECURITY.md) says.

## Licence

MIT, see [LICENSE](LICENSE). The parts Ground Control is built from keep their own licences:
see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
