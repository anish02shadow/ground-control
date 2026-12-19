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

`speechSource()` returns the browser speech controller script. Serve it from the host's own page and use `GroundListen.create` with the browser's `SpeechRecognition` constructor. `createSpeech(options)` exposes the same controller in Node. Microphone capture and permission remain the host page's responsibility.
