# Trying Ground Control on Windows

The automatic tests check that every phrase is understood and that the video commands pick the right button or key on a pretend screen. They can't press anything on a real Windows screen, so this list is for a person at the laptop. It takes about 15 minutes.

Start it with `npm start`, press **Start listening**, and click into the app named in each section. Tick a line when it does what the right-hand side says. If a line fails, note the app, the phrase and what the caption at the bottom of the screen said.

## The window

- [ ] First start: "Get going" shows 3 steps. Allowing the microphone ticks the first; pressing Start and clicking into any app ticks the second; "show numbers" then a number ticks the third. Once all three are ticked the list goes away and stays away.
- [ ] While you speak, your words appear in the orange card as you say them (still-changing words in grey), and the little bars move with your voice.
- [ ] Say a word and stop halfway, or say "take" with a fan or music in the background. If the grey word stays, it clears within about 5 seconds, and the next thing you say (like "scroll down") shows and runs. Keep it listening for 10 minutes with some pauses: new words still come through.
- [ ] The pill at the top says Off, Listening or Paused, matching what it does. "stop listening" pauses it; "start listening" carries on.
- [ ] Click into Notepad, then into Chrome: the line under the card says "Talking to Notepad", then "Talking to Google Chrome · <page>" within about two seconds. Clicking the Ground Control window itself does not change it.
- [ ] Say "click File then click Save as" and straight after "type hello": the first shows under **Now** with a spinner, the second waits with a number and a ×. Press the ×: it moves to Done as "Cancelled" and is never typed.
- [ ] In a window with an Archive button, say "click Archieve": Done shows "Did you mean "Archive"?" with a **Click "Archive"** button. Press it: Archive is clicked.
- [ ] Say "click Wombat" where nothing is close: Done shows "Can't see" with **Show numbers**. Press it: numbers appear.
- [ ] Say "hello there": Done shows it greyed out with **See all you can say**, which opens the list.
- [ ] The gear opens Language and Look. Look: Match Windows, Light or Dark change the window at once. Close Ground Control and start it again: it remembers both.
- [ ] Type a command in the box at the bottom and press Enter: it runs like a spoken one.
- [ ] Say ten or more things: the Done list scrolls, nothing overlaps.
- [ ] The caption at the bottom of the screen is charcoal with an orange edge, fits its words and sits in the middle. With two screens, it shows on the screen of the app you're using. Number tags are orange with white numbers.

## Push-to-talk and the microphone

- [ ] Open Ground Control: it asks for the microphone straight away. The pill says "Off · hold Right Ctrl" and the card says "Or hold Right Ctrl anytime".
- [ ] Without pressing Start, click into Notepad. Hold Right Ctrl: the caption at the bottom of the screen says "Listening… let go to run it". Say "type hello", let go: hello is typed once, and nothing is typed while the key is still down.
- [ ] Hold Right Ctrl, say "volume 30" and let go straight away, mid-word if you can: it still runs.
- [ ] Hold Right Ctrl and press C (copy): no caption stays up and nothing runs.
- [ ] Play a YouTube video with talking while not holding the key and not started: nothing happens.
- [ ] Press Start listening: it listens all the time as before, and holding Right Ctrl changes nothing.
- [ ] Gear > Hold to talk > Caps Lock: hold Caps Lock and speak. Capitals don't switch on. Set it to Off: Caps Lock works normally again and holding it does nothing.
- [ ] Plug in a headset. The microphone list under the card shows it (also in the gear). Pick it, then speak into the headset with the laptop's own mic covered: it hears you, with Start and with the key. Unplug it: it says it's using the Windows default and still hears you.
- [ ] "show numbers" with the key, let go, then hold again and say a number: it clicks.

## The download

- [ ] Build it (`node packaging/build.js dist/GroundControl --exe`) and double-click GroundControl.exe: no black console opens, and the taskbar shows only the app. On a first start a small "Starting" note shows until the window opens.
- [ ] Double-click it again while it's running: a box says it is already running.
- [ ] Reload the window (F5): it keeps working. Close the window: within a few seconds no node.exe or GroundControlHelper.exe from the folder is left in Task Manager.

## Your own commands

- [ ] Press **Your commands**, then **New command**. Type "start work" under When I say.
- [ ] Press **Open an app**: the box says "open ". Make it "open notepad" and press **Try it**: Notepad opens and the card says It worked. Press **Add to "start work"**: it appears as step 1 with a tick, joined to When I say by the orange line.
- [ ] Press **Wait**: a "Wait 2 seconds" pill is added. Hold Right Ctrl, say "type hello", let go: it types, and the card offers to add it.
- [ ] Turn on **Add each one that works**, say "press enter" (it works, so it's added) and "click wombat" (it fails, so it isn't).
- [ ] Press the **+** between steps 1 and 2, try "volume 30" and add it: it lands in that spot. Drag a step to another place; × removes one.
- [ ] Press **Run all**: the steps run in order and each gets a tick. Make one fail (close Notepad first, then a "type" step in an app that can't take it) and run again: the steps after it aren't run.
- [ ] Type "open notepad" as the name: a note says it already does something and Save stays off. Put "start work" back and press **Save**.
- [ ] Back in the window, "start work" shows as a chip; press it, or hold Right Ctrl and say "start work": every step runs. "start working on it" doesn't run it.
- [ ] Say "when I say focus, mute and volume 30": the builder opens with 2 steps and runs them at once; both get a tick. Say "done": it saves.
- [ ] Say "when I say start my day": the builder opens with that whole name and "Add each one that works" on. Say "open notepad" (it opens and is added), "blorp the gizmo" (the strip says it isn't added), "type hello", "remove last step", "call it morning desk", "done". It saves with one step.
- [ ] Say "when I say scratch, open notepad", then "discard command": nothing is saved.
- [ ] Make a command with "empty the recycle bin" in the middle: it stops and asks for "yes"; "yes" empties it and runs the rest. Run it again and say anything else: the rest is dropped.
- [ ] "delete command focus" asks for "yes"; "yes" deletes it. Close Ground Control and start it again: "start work" is still there (in %APPDATA%\Ground Control).
- [ ] Look in light and dark: the charcoal card, the orange line and the tiles all read clearly.

## YouTube in Chrome or Edge (start a video, then leave the mouse outside the video)

- [ ] "captions on", then "captions off": captions turn on and off.
- [ ] Click in YouTube's search box, then say "captions on": captions still turn on and nothing is typed into the search box.
- [ ] "speed 1.5", then "speed 1": the speed changes (YouTube shows it on the video).
- [ ] "faster" and "slower": one step each.
- [ ] "full screen", then "exit full screen".
- [ ] "pause", "play", "mute", "louder", "volume 30".
- [ ] "skip ahead 30 seconds", "go back 10 seconds", "seek to 5 minutes".
- [ ] "next chapter" on a video with chapters.
- [ ] "quality 1080p", "highest quality".
- [ ] "subtitles in Hindi" on a video that has Hindi subtitles.
- [ ] "loop this video", "autoplay off".
- [ ] "how much time is left".
- [ ] During an ad: "skip ad" once the Skip button appears.

## Other players

- [ ] Netflix: "full screen", "pause", "skip intro" when the Skip Intro button shows.
- [ ] VLC: "subtitles on", "faster", "full screen".
- [ ] Spotify or YouTube Music: "next", "pause", "play".

## Clicking and finding

- [ ] "show numbers", then say a number: that thing is clicked.
- [ ] "click Subscribe" on a YouTube channel page.
- [ ] On a long settings page, name a button that's further down without scrolling: it scrolls to it and clicks.
- [ ] "click the checkbox next to Remember me" on a sign-in page.
- [ ] "show grid", a number, then "click".
- [ ] "double click This PC" and "right click Recycle Bin" on the desktop.

## Typing and keys

- [ ] In Notepad: "type hello world", "new line", "select last 3 words", "scratch that", "undo".
- [ ] "press Control C", "press Windows and R", "press Down 5 times".
- [ ] "type pizza in the search box" on a page with a search box.

## Apps, tabs and windows

- [ ] "open Notepad and type hello world".
- [ ] "switch to the YouTube tab", "go to tab 3", "new tab", "close tab".
- [ ] "go to youtube", "go back", "minimize", "snap left".
- [ ] "open Downloads folder", "close Chrome".

## Scrolling, menus and popups

- [ ] "scroll down", "scroll down a lot", "go to the top", "scroll until you see Comments".
- [ ] "keep scrolling", then "stop".
- [ ] "open the country dropdown", "choose India from the country dropdown".
- [ ] "accept cookies" and "close the popup" on a site that shows them.

## While it is working

- [ ] "wait 3 seconds then press Enter", then quickly "stop": nothing is pressed.
- [ ] "press a", "press b", then "cancel that": only a is pressed.
- [ ] "what's in the queue" while something waits.

## Windows, screen and settings

- [ ] "snap to the top left corner" and "move this window to the left monitor" (needs two screens).
- [ ] "turn on the magnifier", then "magnifier off".
- [ ] "take a screenshot of this window": the clipboard holds just that window.
- [ ] "start screen recording", then "stop screen recording": a video lands in Videos.
- [ ] "open bluetooth settings" and "turn on night light" open the right Settings page.
- [ ] "turn on do not disturb", then "turn off do not disturb".
- [ ] "keep the laptop awake for 2 hours", then "let the laptop sleep".
- [ ] "turn on battery saver" (on battery), "mute the laptop mic", "unmute the laptop mic".
- [ ] "switch audio to headphones" with headphones plugged in, then "list audio devices".

## Things that ask "yes" first

- [ ] "empty the recycle bin": it says what it will do. Say "no": the bin is untouched. Say it again, then "yes": the bin is empty.
- [ ] "restart the laptop", then "cancel": nothing happens. Say "yes" a minute later: still nothing (the question has expired).
- [ ] "put the laptop to sleep", then "yes": it sleeps.
- [ ] In File Explorer, select a test file and say "delete permanently": Windows asks, say "yes".
- [ ] In a terminal, "run git push": it reads the command back and waits for "yes".

## Laptop questions

- [ ] "how much disk space is left", "check memory usage", "what's using the cpu".
- [ ] "what's my ip address", "how long has the laptop been on", "how's the battery health".

## Browser, files and writing

- [ ] In Chrome or Edge: "show the bookmarks bar", "view page source", "clear browsing data", "reset the zoom".
- [ ] In File Explorer: "search this folder for invoice", "open a terminal here", "open this folder in VS Code".
- [ ] In Notepad: "type today's date", "type the time", "select the next 3 words", "delete the next word".
- [ ] In Word: "center the text", "bullet list", "insert a link". Said in Notepad instead, it asks you to click into Word first.

## VS Code

- [ ] "open the command palette", "go to file app dot js", "go to line 42", "go to symbol render".
- [ ] "go to definition", "find all references", "rename symbol" on a function name.
- [ ] "open the terminal" (focus moves to the terminal panel), "new terminal", "toggle the sidebar".
- [ ] "search the project for TODO", "open source control", "start debugging", "toggle breakpoint", "step over".
- [ ] "comment this line", "format the document", "move this line up", "select all occurrences", "fold all".
- [ ] Said in Chrome, "go to definition" says it is for VS Code and presses nothing.

## Terminal and git

- [ ] In Windows Terminal inside a git folder: "git status", "git pull", "show the git log".
- [ ] "commit with message fix login and signup": the whole message, "and" included, is in the commit.
- [ ] "create a branch called feature login", "switch to branch main", "list branches".
- [ ] "npm install", "npm run dev", then "stop the server": Ctrl+C stops it. "run that again" starts it again.
- [ ] "run python app dot py" types `python app.py`. "clear the terminal" clears it.
- [ ] With VS Code focused on the editor, "git status" first moves to the VS Code terminal, then runs.

## Timers and sums

- [ ] "set a timer for 1 minute": after a minute it says "Time's up" and beeps.
- [ ] "remind me in 2 minutes to stretch", "how much time is left on the timer", "cancel the timer".
- [ ] "what's 15 percent of 80" says 12. "what is 1250 divided by 4" says 312.5.

## Speech engine and the package

- Gear, Speech engine: with Local Whisper and with whisper.cpp Base installed, say "open Notepad", then switch back to
  Browser speech. Pick another microphone while listening.
- Without them installed, both entries are greyed out.
- Gear, Speech engine: **Parakeet** is greyed out until you press **Download**. The percent goes up, **Stop** stops it and
  **Try again** carries on from there. Then pick it, start listening and say "open Notepad". **Remove** asks once more.
- From a program that uses `index.js`: start it, run "open Notepad" and close it. No Ground Control window or caption shows,
  and no helper stays running afterwards.

## The AI helper

- Without it: "click the one that makes the player wider" on YouTube says it can't see that, as always.
- Gear, AI helper, **Download**. Close and open the window halfway: it carries on after **Try again**. When it is there it turns on by itself.
- The gear then says "On, using the graphics card" (or the processor). Task Manager shows the memory go down after **Off**.
- `node app/try-ai.js` prints both rounds.
- YouTube: "click the one that makes the player wider" clicks Theater mode. "click the thumbs up" clicks Like.
- Gmail: "click the one that throws this away" asks before it clicks Delete. "cancel" drops it.
- Paint, with a red circle drawn: "click exactly on the red circle" puts a number on it and waits for "yes".
- Say it, then click another window before it is done: it says the screen changed and doesn't click.
- Talk to someone in the room while it listens: nothing happens.
- Close the window: no `voice-brain` program stays in Task Manager.
