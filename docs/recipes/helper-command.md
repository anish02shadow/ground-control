# Recipe: a new helper command

Only when JavaScript can't do it with the commands that exist: check the table in [docs/helper.md](../helper.md) first. Read its
"Rules for helper.cs" too. The example is `cursor`, which tells where the mouse is.

1. **The command** in `app/helper.cs`: a `case` in `Do()`, before `default:`.

   ```csharp
   case "cursor": { Point c; GetCursorPos(out c); o.Append("cursor\t" + c.X + "\t" + c.Y + "\n"); break; }
   ```

   - `a[0]`, `a[1]` are the arguments as text, and `I(0)` is the first one as a whole number.
   - Add rows to `o`. Each starts with a word, has tabs between the parts, and ends with `\n`. Never write to the console yourself.
   - For a problem: `o.Append("error\tNo app window is open.\n"); break;`
   - A Windows function that isn't declared yet needs a `[DllImport]` line next to the others at the top of `class P`.
   - More than a line or two? Write a `static` function in the section that fits and call it from the `case`.
2. **The comment:** if it is a new kind of thing, say in a line above what comes in and what goes out.
3. **Use it** in `app/actions.js`. From the `mousemove` and `locate` code:

   ```js
   const p = ROW(await ask('cursor'), 'cursor'); // p[1] and p[2] are text: use +p[1]
   ```

   Write `.catch(() => [])` after `ask(...)` when the action can do without the answer, as `focused()` does.
4. **The pretend screen:** `scene()` in `app/test-screen.js` answers like the helper. Add a line for the new command in its `ask`,
   with the same row, as text:

   ```js
   if (op === 'focused') return [['focused', focusOnText ? 'Edit' : 'Document', focusOnText ? '1' : '0', focusName]];
   ```

   Then add a check that uses it, as in [new action](new-action.md), part B. An unknown command answers `[]` there, so without this
   line your test doesn't test anything.
5. **Compile it** with the command under "Checking it" in [docs/helper.md](../helper.md). It prints the compiler's errors.
6. **Run** `npm test`. Add a line to `docs/manual-test.md`, add the command to the table in `docs/helper.md`, and say that it wasn't
   tried on a real screen.
