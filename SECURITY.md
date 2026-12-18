# Security

Ground Control clicks, types and runs commands on your computer, so security problems matter. Thank you for reporting them.

## Reporting a problem

Please don't open a public issue. Instead, go to the repository's **Security** tab and choose
**Report a vulnerability**. Only the maintainer can see the report. Include what you did, what happened and which
version you used (the download has it in `program/BUILD.txt`).

You'll get an answer as soon as the maintainer can, and credit in the release notes if you'd like it.

## Supported versions

Only the newest release gets fixes. The download link in the README always points at it.

## What counts

Anything that lets something other than the person at the computer control it. For example:

- a website or another program sending commands to Ground Control's local server (it listens on `127.0.0.1` only and
  checks a token that only its own window knows),
- a command that skips the spoken "yes" Ground Control asks for before something that can't be undone,
- what you type in a password field showing up in the log, the caption or the window,
- the download containing anything it shouldn't.

Speech is turned into words by the speech service built into Chrome or Edge. Problems with that service belong to the
browser's maker.
