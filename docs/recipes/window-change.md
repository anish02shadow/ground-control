# Recipe: change the window

[docs/window.md](../window.md) says which file has what. `app/page.html` has the fixed parts, `app/page.js` what they do, `app/ui/app.css` the look.

1. **Find the part.** Take a word you see in the window, search for it in `app/page.html`, and note the `id`. Then search for
   `$('thatId')` in `app/page.js` and `.itsClass` in `app/ui/app.css`. Text that isn't in `page.html` is made in `page.js` or `mine-ui.js`.

2. **Change or add it.** The example is the button "All you can say", from `page.html` and `page.js`:

   ```html
   <button type="button" id="all" aria-controls="sheet">All you can say ›</button>
   ```

   ```js
   const sheet = (open) => { $('sheet').hidden = !open; if (open) $('sheetClose').focus(); };
   $('all').onclick = () => sheet(true);
   ```

   - Every `$('id')` needs that `id` in `page.html`. A missing one stops the whole script, and the window stops working.
   - Give a button `type="button"`, and an `aria-label` if it has only a picture.
   - Hide things with `hidden`, as above.
   - Put words from speech or from other programs in with `textContent` or `el()`, never `innerHTML`.
   - To run a phrase as if it was said: `send('show numbers')`. To put it in the box without running it: `fill('show numbers')`.

3. **Style it** in `app/ui/app.css`, in the section that fits (search for `/* ----`). Use the colour names, so it works in light and dark:
   `var(--ink)` text, `var(--mut)` quiet text, `var(--bg)`, `var(--soft)`, `var(--line)`, `var(--or)` orange, `var(--ok)`. Orange means
   "live" or "the main thing", so use it rarely. Both sets are at the top of the file. The window is about 470 pixels wide.

4. **A new file** (script, picture)? Add it to `FILES` in `app/server.js` and commit it. Otherwise the page gets a 404, and the download
   doesn't have it. Prefer adding to an existing file.

5. **Check:** `node --check app/page.js` and `npm test`. No automatic test opens the window. So read the change again with these
   questions: does each id exist? Does it work in dark? What does it show before anything has happened, and with a very long name? Then
   add a line to `docs/manual-test.md`, and say in your answer that you didn't see it on a screen.
