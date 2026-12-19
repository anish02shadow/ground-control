# Recipe: make a phrase understood

Use this when Ground Control can already do the thing, but doesn't understand the words, or understands them wrongly.
If it can't do the thing yet, use [new action](new-action.md).

## 1. See what it means now

```
node -p "JSON.stringify(require('./app/parse').parse('how much memory is used'))"
```

`null` means no rule matches. Anything else means a rule matches already. Often it is a broad one near the end of `RULES`, like
"turn off X" or "open X", that took your whole phrase as the name of a thing (`target`). Leave that rule alone: your new rule must
come before it. The order of the rules is in [docs/parser.md](../parser.md).

## 2. Add the test lines first

Add to `SAY` in `app/test.js`, under the `# ...` heading that fits. Add two or three ways of saying it:

```
how much memory is used | run memory_usage
check memory usage | run memory_usage
```

Also think of a **similar phrase that must not change**, and add it if there is no line for it yet. Run `node app/test.js`. Your
new lines must fail.

## 3. Choose where

- **Another word for something known?** Add it to the list in `app/words.js`. `SITES` for a website, `FOLDERS` for a folder,
  `SAME` for another name of a button, `V` for a verb. Often that is the whole change.
- **An existing rule almost matches?** Search `app/parse.js` for the command name in your test line, and widen that rule.
- **Otherwise** add a new line to `MORE` in `app/parse.js`, under the comment that fits, next to similar rules.

A fixed phrase, from `MORE`:

```js
  ['(?:open|show)(?: me)?(?: the| my)? widgets(?: (?:panel|board))?|widgets', key('win+w', 1, 'Widgets')],
```

A phrase with a value in it, from `MORE`:

```js
  [`(?:move|send|put|throw|take)(?: ${THE}(?:window|app|it|this|that))?(?: to)?(?: the| my)? (left|right) (?:monitor|screen|display)`, (m) => key(`win+shift+${m[1].toLowerCase()}`, 1, `Moved to the ${m[1].toLowerCase()} screen`)],
```

A phrase with a number or a time must accept words as well as digits, because speech gives both. Use `num()` or `duration()`
and return `null` when it isn't one:

```js
(m) => { const secs = duration(m[1]); return secs ? { id: 'timer', secs } : null; }
```

**Check the unit.** `duration()` gives seconds, and many system commands want whole minutes. Convert in the rule, as the one for
`keep_awake` does. Then look at the command's `params` in `lib/commands/`: a value outside `min` and `max` fails only after the person
said it, so return `null` or limit it in the rule. Write the question or caption with the value in it, and mind "1 minute" / "2 minutes".

If the rule gives `run('some_id')` and that id isn't in `ALLOWED` in `app/actions.js` yet, the phrase is understood but refused. Do
part A of [new action](new-action.md) as well.

## 4. Check

```
node app/test.js
node app/sweep.js
npm test
```

If another line fails now, your pattern is too wide or too early. Make it narrower. Don't change the other line.

Try a few phrases you didn't test with the command from step 1: with "the", "my" and "please", with "half an hour" if it has a
time, and an ordinary sentence that has the same words, which should still give `null`.

## 5. Finish

- If people should discover it, add one example to `app/phrases.js`. `node app/test-screen.js` checks that it is understood.
- If the phrase does something that can't be undone, it must ask for "yes": see "Asking for yes" in [docs/actions.md](../actions.md).
