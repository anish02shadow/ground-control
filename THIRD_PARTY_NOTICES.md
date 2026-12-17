# Third-party notices

Ground Control is MIT licensed (see `LICENSE`). It is built from the work below, and each part keeps its own
licence. All of them allow Ground Control to be shared freely, in source and in the Windows download.
In the download, `app/`, `lib/` and `node_modules/` are inside `program/`.

| What | Where | Licence |
| --- | --- | --- |
| Node.js (runs the app) | `node/` in the download | MIT and others, full text in `node/LICENSE.txt` in the download and at https://github.com/nodejs/node/blob/main/LICENSE |
| annyang (speech commands in the browser) | `app/vendor/annyang*` | MIT, Copyright (c) Tal Ater |
| Fuse.js 7.5.0 (matches names that were heard a little wrong) | `app/vendor/fuse.min.cjs` | Apache-2.0, Copyright (c) Kiro Risk. Full text in `LICENSES/Apache-2.0.txt` |
| FlaUI 5.0.0 (reads what is on screen through Windows accessibility) | `app/vendor/FlaUI.*.dll`, `app/vendor/Interop.UIAutomationClient.dll` | MIT, Copyright (c) 2016-2024 the FlaUI authors |
| systeminformation 5.33.34 (battery, Wi-Fi and system details) | `node_modules/systeminformation` | MIT, Copyright (c) 2014-2026 Sebastian Hildebrandt |
| screenshot-desktop 1.15.8 ("save a screenshot") | `node_modules/screenshot-desktop` | MIT, Copyright (c) Ben Evans |
| Familjen Grotesk (font) | `app/ui/fonts/` | SIL Open Font License 1.1, full text in `app/ui/fonts/OFL.txt` |
| Atkinson Hyperlegible Next (font) | `app/ui/fonts/` | SIL Open Font License 1.1, full text in `app/ui/fonts/OFL.txt` |

Speech is turned into words by the speech service built into Chrome or Edge, under that browser's own terms.
Ground Control does not include it and sends nothing to its makers.

## MIT licence text

The parts above marked MIT are each under this licence, with their own copyright line shown above.

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## What is not included

Ground Control can use an icon detector (Microsoft OmniParser's, AGPL-3.0) to click icons that have no name.
It is **not** in this repository or the download, so nothing here is under AGPL-3.0. Without it, everything
works; an unnamed icon is clicked by saying "show numbers" and then its number.
