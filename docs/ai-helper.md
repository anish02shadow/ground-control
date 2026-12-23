# The AI helper (optional)

Ground Control works with plain rules. The AI helper is a download for the requests no rule fits, like "click the one that makes
the player wider". It is off until you get it, everything else works the same without it, and it runs on the laptop only.

## For people

1. Press the gear, then **Download** under **AI helper** (2.6 GB). It turns on by itself when it is ready.
2. The first start takes a few minutes, because the graphics card's version of the model is made then. Later starts are quicker.
3. Say or type things as usual. The caption shows "Thinking…" when the AI helper is asked.
4. **Off** gives the memory back at once. After ten quiet minutes it goes to sleep by itself. **Remove** deletes the download.

It needs Windows 10 or 11, 64-bit. 16 GB of memory is best, and with 8 GB close other apps first. It uses any graphics card that has
DirectX 12, and the processor when that doesn't work. If neither can run it, the gear says so and the rules carry on.

To see how well and how fast it works on your laptop, run `node app/try-ai.js` in the Ground Control folder. It uses made-up
screens and never touches yours. Add `--list` to see each request.

## How it decides

The way of deciding comes from [Skyfall](https://github.com/PycKamil/skyfall) (MIT), which does this on a Mac.

1. **The rules.** If they know the phrase and find the thing, the AI is never asked.
2. **The names on screen** (`pick` in `app/smart.js`). The model gets up to 51 names at a time, each with a letter, and answers with one
   letter or "none". We read how likely each letter is instead of letting it write. It clicks only when the letter is at least 90%
   likely, is still the pick with the list in another order, and gets a "yes" to "does clicking that do it?". Less sure: it asks you.
3. **A picture** (`look`), only for "click ..." and only when no name fits. It points at a spot, a number shows where, and you say "yes".
   It never clicks from a picture without asking.

Words that aren't a command at all go to the AI only when they were certainly meant for the computer: typed, said with the talk key held,
or said to Noodle by name (`direct`). Other talk has to start like a command ("click", "open", "turn off"). It then does one step: a click, a
key press, typing words you said, a scroll, or opening an app. There are no longer chains.

## What it can't do

- Anything that sends, deletes, pays, installs, signs out or closes waits for "yes", however sure it is (`risky`, `riskyKeys`).
- It never types words you didn't say, and never types into a password field.
- It only chooses. The click and the typing are done by the same code as always. The program that runs the model (`app/brain.cs`) can't
  click, type or go online.
- If the screen changed while it was thinking, it doesn't click. "Stop" stops it.

## The parts

| File | What it has |
| --- | --- |
| `app/extras.js` | the two downloads (`ai` and `speech`): fixed addresses, a fixed SHA-256 for each file, carrying on after a break, removing |
| `app/brain.cs`, `app/brain.js` | the program that runs the model with Google's LiteRT-LM, and starting, stopping and asking it |
| `app/smart.js` | what to ask, and how much to trust the answer. No screen code, so the tests play the model |
| `app/actions.js`, "The AI helper" | `aiPick` (a thing to click), `think` (words no rule knew) |
| `app/test-smart.js` | the tests, with a pretend model and screen |
| `app/try-ai.js` | rules alone against rules with the real model, on made-up screens |

Downloads are in `%LOCALAPPDATA%\Ground Control\models` (`GC_MODELS` changes that). `GC_AI_BACKEND=cpu` skips the graphics card.

## Another model

The model is Google's Gemma 4 E2B. Skyfall's author trained a version of it that is better at step 2, but published it only for Apple's
chips. `app/smart.js` uses the same wording as Skyfall, so if a version for LiteRT-LM on Windows comes out, change the `model.litertlm`
line in `app/extras.js` (address, SHA-256, size and `version`), then compare with `node app/try-ai.js`.
