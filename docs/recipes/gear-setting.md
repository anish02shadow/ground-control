# Recipe: a setting under the gear

Settings are drop-down lists in the gear menu, remembered in the browser's `localStorage`. The examples are **Look** (only the window
needs it) and **Hold to talk** (the laptop side needs it too).

1. **The list**, in `app/page.html` inside `<div class="menu" id="settings">`. The label is plain words:

   ```html
   <label>Look<select id="theme"><option value="">Match Windows</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
   ```

2. **What it does**, in `app/page.js` under `// ---- Settings`. Show the remembered value, then save and use a new one at once:

   ```js
   $('theme').value = localStorage.theme || '';
   $('theme').onchange = () => { const v = $('theme').value; if (v) localStorage.theme = v; else localStorage.removeItem('theme'); root.dataset.theme = v || (dark.matches ? 'dark' : 'light'); };
   ```

   - A person who never opened the gear has nothing saved, so decide what that means, and keep today's behaviour as the default.
   - An old or wrong saved value must not break the page. `pttKey()` shows how: it falls back to `rctrl`.
   - Use it when the page opens as well as when it changes.

3. **Only if the laptop side needs it** (as Hold to talk does). Four more pieces, each with one to copy:

   | Piece | Copy |
   | --- | --- |
   | send it when the page opens and when it changes | `arm()` in `app/page.js`, and its two calls |
   | a route that checks the token and limits the size | `/ptt` in `app/server.js` |
   | a function that accepts only known values and returns `ok(...)` or `no(...)` | `pushToTalk()` and `TALK_KEYS` in `app/actions.js` |
   | its name in `module.exports` | the last line of `app/actions.js` |

   Never trust the value from the page: refuse one that isn't in your list. Test the function in `app/test.js`; the block that starts
   with `// push-to-talk: the keys the window can pick` shows how. A list of choices in both `page.html` and `actions.js` must
   have the same values. The laptop side also needs a starting value for the moment before the page has sent anything: the same as the
   page's default.

4. **Tell people:** the list "The gear at the top has" in `README.md`, and a line in `docs/manual-test.md` that says what to pick and what
   should happen, also after closing and starting again.

5. **Check:** `node --check` on `app/page.js`, and on `app/server.js` if you changed it, then `npm test`. No automatic test opens the window, so say that you didn't see it.
