# The download and releases

**Only do a release when you are asked to.** The README says how a release is started. Pushing a tag that begins with `v`
publishes it at once, to everyone, with no draft. Prepare the files, then stop and let the maintainer push the tag.

## Preparing a version

A version changes three files, and nothing else:

1. `package.json`: `version`.
2. `package-lock.json`: the same number, in **two** places near the top.
3. `docs/release-notes/v<version>.md`: what is new, for people who use the app. Copy the shape of the newest one there.

## How the download is made

`packaging/build.js` makes a folder with the app, its npm packages and its own Node.js. `.github/workflows/release.yml` runs it on
Windows and zips it.

- It copies **only files tracked by git** under `app/` and `lib/`. A new file that isn't committed is missing from the download.
- `SKIP` in `build.js` keeps test files out. Add a new test file's name there.
- `packaging/launcher.cs` becomes `GroundControl.exe`. It starts Node without a console and sets `GC_WINDOW=1`, which makes
  `server.js` quit when the window closes. It is C# 5, like the helper.
- `launcher.cs` waits for the text `is ready` from `server.js`, and looks for `in Chrome or Edge`. Don't change those two messages.
- `packaging/README.txt` is the help inside the download.
- `packaging/GroundControl.cmd` is used only when there is no C# compiler. It must keep CRLF line endings.

To check the layout, use the same command as the tests on GitHub. It **deletes the output folder first**, so always give it
`dist/GroundControl`:

```
node packaging/build.js dist/GroundControl --no-install
```

## GitHub workflows

- `test.yml` runs `npm test` and the command above on Linux, for each pull request. So tests must not need Windows.
- `release.yml` runs for `v*` tags, or by hand for a draft.
- This repository uses SHA-256 commit ids, which `actions/checkout` can't fetch. Both files get the code with plain `git`. Keep it.

## Settings from outside

| Variable | What it does |
| --- | --- |
| `VOICE_PORT` | another port than 3055 |
| `VOICE_NO_BROWSER` | starts the server without opening the window |
| `GC_WINDOW` | set by the launcher: quit when the window closes |
| `GC_HOME` | another folder for your own commands (tests) |
| `LA_DATA_DIR` | another folder than `data/` for the command log |
