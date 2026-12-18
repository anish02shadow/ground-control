# Ground Control

Control Windows with your voice. No AI, no account, no subscription.

Say "show numbers" and every button, link and field on screen gets an orange number. Say the number and it's clicked.
Say "open Notepad", "scroll down a bit", "type hello world" or "volume 30" and it happens. Ground Control matches what
you say against plain rules on your own computer. It doesn't send your screen or your words to a model.

![The Ground Control window](docs/app-window.png)

## Download

**[Download for Windows](https://github.com/anish02shadow/ground-control/releases/latest/download/GroundControl-Windows.zip)** (Windows 10 or 11, 64-bit)

1. Unzip it: right-click the zip and choose **Extract all**.
2. Open the GroundControl folder and double-click **GroundControl.exe**. If Windows says it protected your PC, choose **More info**, then **Run anyway**.
3. Press **Start listening** and allow the microphone. Click on the app you want to control, and talk to it.

The first start takes about a minute while it builds its screen helper. After that it opens in seconds.
Nothing is installed: to remove it, delete the folder.

## Things to say

| Say | What happens |
| --- | --- |
| show numbers | a number appears on everything you can click |
| seven | clicks number 7 |
| click Save | clicks the button called Save |
| scroll down a bit | scrolls the page |
| open Notepad | opens an app by name |
| switch to Chrome | brings a window to the front |
| type hello world | types into the box that has focus |
| press control s | presses keys |
| volume 30, mute | sound |
| stop listening | pauses until you say "start listening" |

The window lists them all under **All you can say**, and you can type a command in the box at the bottom to try it.

## What it needs

- Google Chrome or Microsoft Edge (Edge comes with Windows). The window runs in it.
- A microphone.
- An internet connection: the browser's own speech service turns speech into words. Ground Control itself sends nothing anywhere.

## How it works

- `app/server.js` serves the small window on `127.0.0.1` only and opens it in Chrome or Edge.
- The browser hears you (the Web Speech API) and sends the words to the server. `app/listen.js` keeps it listening and
  starts it again if it gets stuck on a word.
- `app/parse.js` turns the words into commands with plain rules; `app/resolve.js` finds what you named on screen.
- `app/helper.cs` is a small Windows helper, compiled on the first start with the C# compiler that comes with Windows.
  It reads the screen through Windows accessibility ([FlaUI](https://github.com/FlaUI/FlaUI)), clicks, types and draws the numbers and the caption.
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
publishes a release with it. The download link above always points at the newest release. Run the workflow by hand
for a draft release instead.

## Help make it better

Ideas, new phrases and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests and where
things are, and the [code of conduct](CODE_OF_CONDUCT.md). Found a security problem? Please report it privately, as
[SECURITY.md](SECURITY.md) says.

## Licence

MIT, see [LICENSE](LICENSE). The parts Ground Control is built from keep their own licences:
see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
