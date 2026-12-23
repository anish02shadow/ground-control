# Headless package API

The package exports `apiVersion`, `create`, `listInstalled`, `speechSource` and `createSpeech` from `index.js`. Importing or starting the package does not open Ground Control's UI or a browser.

```js
const groundControl = require('ground-control');
const control = groundControl.create({
  onCommand: (text) => null,
  onActivity: (command, args) => {}
});
await control.start();
const job = control.submit('open Notepad');
const result = await job.done;
control.close();
```

Create one instance per process. `onCommand` can return `{ id, say }` to handle a phrase first. `onActivity` reports pointer, typing and scrolling activity without typed text. `start()` initializes the Windows helper and returns installed app names. `close()` stops it.

`submit` returns a job with a result promise. `run`, `runSteps`, `commands`, `onQueue`, `lineUp` and `dropOne` expose command execution and management. `find` locates accessible controls; `probe` reads cached progress, and `refreshProbe` updates it. `front` reports the active window. `onKey` and `pushToTalk` expose the Windows key listener.

## The AI helper and the downloads

- `extras.status()` gives `{ ai, speech }`, each with `state` (`none`, `getting`, `ready`, `failed`), `percent`, `size` and `error`.
  `extras.get(kind)`, `extras.stop(kind)` and `extras.remove(kind)` act on one, and `extras.onChange(f)` reports progress.
  Nothing is downloaded until `get` is called, and Ground Control's window and other programs share the same files.
- `ai.use(true)` turns the [AI helper](ai-helper.md) on, and does nothing while it isn't downloaded. `ai.status()` gives `{ on, state, problem,
  using, sees }`, and `ai.onChange(f)` reports changes. `close()` stops it.
- `submit(heard, { direct: true })` and `run(text, { direct: true })` say the words were certainly meant for the computer. Only then may words no
  rule knows, and that don't start like a command, reach the AI helper. A result from it has `ai: true`.
- `listenParakeet(options)` and `parakeetAvailable()` work like `listenWhisper` and `whisperAvailable`.
- `listenParakeet`, `listenWhisper` and `listenWhisperCpp` take `audio`, for sound that isn't the microphone's own, like Noodle's microphone
  without the speakers: `audio(f)` calls `f` with 16 kHz 16-bit mono sound and returns a function that ends it. If it is silent for 5
  seconds, the microphone is opened until it is back. `takesAudio` is `true` when this version can do that.

`speechSource()` returns the browser speech controller script. Serve it from the host's own page and use `GroundListen.create` with the browser's `SpeechRecognition` constructor. `createSpeech(options)` exposes the same controller in Node. Microphone capture and permission remain the host page's responsibility.
