// npm test (or node app/test.js): checks the phrases and the matching rules. Touches nothing on screen.
require('./helper').ask = async () => []; // no screen in this test
const P = require('./parse'), R = require('./resolve'), A = require('./actions');
let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };
// SAY below is the list of phrases: one "phrase | command" per line, the command written short by S (docs/parser.md).
// A command written short: "click gear:icon < beside Search", "key ctrl+c", "seek at=300"
const T = (t) => { if (!t) return '?'; if (t.here) return 'HERE'; if (t.place) return `PLACE ${t.place.x},${t.place.y} ${t.place.of}`; if (t.xy) return `XY ${t.xy}`; if (t.off) return `${t.px}px ${t.off} of ${T(t.to)}`; return [t.most && t.most + 'most', t.nth !== undefined && '#' + t.nth, t.color, t.text, t.kind && ':' + t.kind, t.region && '@' + t.region, t.zone && '@' + t.zone, t.rel && `< ${t.rel} ${T(t.to)}`].filter(Boolean).join(' '); };
const S = (c) => { const x = { ...c }; delete x.id; delete x.say; const out = [c.id]; for (const k of ['target', 'from', 'to', 'over']) if (x[k] && typeof x[k] === 'object') { out.push((k === 'target' ? '' : k + '=') + T(x[k])); delete x[k]; } if (x.else) { out.push('else=' + S(x.else)); delete x.else; } if (x.then) { out.push('then=' + S(x.then)); delete x.then; } if (x.of) { out.push(x.of.map(S).join(' + ')); delete x.of; } for (const k of ['said', 'option', 'whole', 'strict', 'literal', 'also', 'names', 'icon']) delete x[k]; if (c.id === 'key') { out.push(x.combo + (x.times > 1 ? ' x' + x.times : '')); delete x.combo; delete x.times; } if (c.id === 'click' && x.count === 2) { out.push('double'); delete x.count; } if (c.id === 'run') { out.push(x.cmd, ...Object.values(x.args)); delete x.cmd; delete x.args; } if (['open', 'goto', 'play', 'choose'].includes(c.id)) { delete x.name; delete x.text; } for (const [k, v] of Object.entries(x)) if (v !== undefined && v !== false && !(k === 'times' && v === 1)) out.push(`${k}=${v}`); return out.join(' '); };
const sig = (t) => { const c = P.parse(t); return c && c.map(S).join(' ; '); };

const SAY = `
# press + a key name is that key, always
press F | key f
press f | key f
press f button | key f
press the f key | key f
press just f | key f
press only F | key f
press ef | key f
press letter a | key a
press a | key a
press M key | key m
press z | key z
press zed | key z
press double you | key w
press x | key x
press F5 | key f5
press f 11 | key f11
press function 4 | key f4
press 5 | digit n=5
press enter | key enter
press the enter key | key enter
hit escape | key esc
hit enter | key enter
press space | key space
press space bar | key space
press tab twice | key tab x2
press back space | key backspace
press backspace 5 times | key backspace x5
press down 5 times | key down x5
press left 3 times | key left x3
press left arrow | key left
press the up arrow key | key up
press page down | key pagedown
press home | key home
press the end key | key end
press delete | key delete
press caps lock | key capslock
press print screen | key printscreen
press windows | key win
press windows key | key win
press alt | key alt
press control c | key ctrl+c
press Ctrl+A | key ctrl+a
press control and c | key ctrl+c
press control and shift and n | key ctrl+shift+n
press control shift 10 | key ctrl+shift+n
press control plus | key ctrl+plus
press alt F4 | key alt+f4
press alt f 4 | key alt+f4
press shift left | key shift+left
press shift and tab | key shift+tab
press windows and r | key win+r
press windows and are | key win+r
press Windows and art | key win+r
press windows shift s | key win+shift+s
press alt and tab | key alt+tab
press salt in Tab | key alt+tab
dress control c | key ctrl+c
quick on save | click save
play left arrow | key left
control c | key ctrl+c
alt tab | key alt+tab
alt f4 | key alt+f4
windows d | key win+d
left arrow | key left
enter | key enter
backspace five times | key backspace x5
escape | key esc
press question mark | type text=?
press plus | type text=+
press 78 | type text=78
hold shift | hold combo=shift secs=0
hold w for 3 seconds | hold combo=w secs=3
release shift | release combo=shift
# press + anything else is a click
press subscribe | click subscribe
press show flights | click show flights
press the play button | click play :button else=media what=play
press the home button | click home :button else=key home
press the x button | click x :button else=key x
press queue | click queue else=key q
press see more | click see more
press yes | click yes
press ok | click ok
press cancel | click cancel
press download | click download
press power button | click power :button
press back | back press=true
press back icon | back button=true
hit the subscribe button | click subscribe :button
tap the like button | click like :button
push the submit button | click submit :button
hit save | click save
# clicking things
click on sign in | click sign in
click the sign in button | click sign in :button
tap on continue watching | click continue watching
clique on settings | click settings
click on full screen | media what=full
click home | click home
click delete | click delete
click enter | click enter else=key enter
click on Windows | click Windows
click windows icon | click windows :icon
click this pc | click pc
click on three dots | click three dots
click documents | click documents :file
click on | null
click on the | null
click | click HERE
click here | click HERE
double click | click HERE double
right click | click HERE button=right
double click on this pc | click pc double
right click on recycle bin | click recycle bin button=right
middle click on the first link | click #1 :link button=middle
open the first link in a new tab | click #1 :link button=middle
ok click on subscribe please | click subscribe
can you please click on save for me | click save
click on save and exit | click save and exit
click find and replace | click find and replace
hover over account | hover account
# numbers
click 2 | pick n=2
click number two | pick n=2
click to | pick n=2
two | pick n=2 bare=true
twenty one | pick n=21 bare=true
number four | pick n=4
# which one
click the second play button | click #2 play :button
click on the first result | click #1 :result
click the last link | click #-1 :link
click on the third episode | click #3 :video
click the 2nd tab | tab n=2
select the second option | choose #2 :option
choose the last one | choose #-1 :thing
click the first checkbox | click #1 :checkbox
click the leftmost button | click leftmost :button
click on the red button | click red :button
# next to something
click on close beside ask Gemini | click close < beside ask Gemini
click beside subscribe | click < beside subscribe
click below Search | click < below Search
click to the left of cancel | click < left cancel
click the checkbox next to remember me | click checkbox :checkbox < beside remember me
click the play button next to episode 3 | click play :button < beside episode 3
click the delete button on the row with invoice.pdf | click delete :button < row invoice.pdf
click the icon above downloads | click icon :icon < above downloads
click the button to the right of save | click button :button < right save
click 100 pixels to the right of Search | click 100px right of Search
click the X on the popup | click X < in popup
# where on the screen
click the middle of the screen | click PLACE 0.5,0.5 screen
click anywhere | click PLACE 0.5,0.5 window
click on the screen | click PLACE 0.5,0.5 window
click on the top right corner | click PLACE 0.96,0.06 screen
click bottom left | click PLACE 0.04,0.94 screen
click at 500 300 | click XY 500,300
click the search icon at the top right | click search :icon @top right
click on settings at the bottom left | click settings @bottom left
click the gear icon in the taskbar | click gear :icon @taskbar
move the mouse left 50 pixels | mousemove dir=left px=50
drag file.txt to documents | drag from=file.txt to=documents :file
drag the slider to the right | drag from=slider :slider dir=right px=200
# typing
type hello world | type text=hello world
type open the door | type text=open the door
type bread and butter | type text=bread and butter
type I live in the house | type text=I live in the house
type hello and press enter | type text=hello enter=true
type cats in the search box | type text=cats field=search box
in the search box type pizza | type text=pizza field=search box
put hello in the message box | type text=hello field=message box
fill the name field with Anish | type text=Anish field=name field replace=true
type capital a | type text=A
spell c a t | type text=cat
type press enter | type text=press enter
type close the window please | type text=close the window please
clear | clearfield
clear the search box | clearfield
new line | key enter
scratch that | scratch
select all | key ctrl+a
select last 3 words | key ctrl+shift+left x3
select this word | edit what=select word
delete last word | key ctrl+backspace
delete last two words | key ctrl+backspace x2
delete the word hello | selecttext text=hello del=true
select hello | choose hello
copy | key ctrl+c
copy that | key ctrl+c
paste here | key ctrl+v
undo that | key ctrl+z
save it | key ctrl+s
find banana | find text=banana
# search
search for cats and dogs | search text=cats and dogs
search for lofi on youtube | search text=lofi where=youtube
google weather in Delhi | search text=weather in Delhi where=google
play despacito on youtube | search text=despacito where=youtube
# scrolling
scroll | scroll dir=down notches=5
Scroll down. | scroll dir=down notches=5
scroll down a bit | scroll dir=down notches=2
scroll down a lot | scroll dir=down notches=15
scroll down 3 | scroll dir=down notches=15
scroll up 2 pages | scroll dir=up pages=2
go down | scroll dir=down notches=5
move up a little | scroll dir=up notches=2
can you scroll up | scroll dir=up notches=5
scroll right | scroll dir=right notches=5
page down | key pagedown
go to the top | edge dir=up
scroll to the bottom | edge dir=down
scroll until you see comments | scrollto comments dir=down
scroll down to reviews | scrollto reviews dir=down
scroll the sidebar down | scroll over=sidebar dir=down notches=5
keep scrolling | autoscroll dir=down
stop | stop
# video and music
play | media what=play
pause | media what=pause
pause the video | media what=pause
stop the music | media what=pause
play next | media what=next
next song | media what=next
skip | media what=next
next episode | media what=nextep
full screen | media what=full
exit full screen | media what=unfull
captions on | playerswitch what=captions on=true
turn off subtitles | playerswitch what=captions
set quality to 1080p | playeroption what=quality value=1080p
subtitles in Hindi | playeroption what=subtitles value=hindi
how much time is left | playerinfo what=left
next chapter | media what=nextchapter
play it again | seek at=0
skip intro | skipbtn what=intro
skip ad | skipbtn what=ad
seek to 5 minutes | seek at=300
seek the video to 5 minutes | seek at=300
go to 2 minutes 30 seconds | seek at=150
skip to 1:30 | seek at=90
jump to minute 12 | seek at=720
go to the middle of the video | seek pct=0.5
jump 5 seconds | seek by=5
skip ahead 30 seconds | seek by=30
go back 10 seconds | seek by=-10
rewind 1 minute | seek by=-60
rewind | seek by=-10
speed 1.5 | speed to=1.5
set speed to 2x | speed to=2
# sound and light
volume 30 | run set_volume 30
set the volume to thirty percent | run set_volume 30
volume to 85 | run set_volume 85
volume one hundred | run set_volume 100
set volume to max | run set_volume 100
volume up | nudge what=volume by=10
turn it up | nudge what=volume by=10
turn the volume down | nudge what=volume by=-10
increase the volume by 20 | nudge what=volume by=20
louder | nudge what=volume by=10
mute | run mute
unmute | run unmute
set brightness to fifty | run set_brightness 50
increase brightness | nudge what=brightness by=10
# apps, windows, tabs, pages
open Crunchyroll | open Crunchyroll
hey open the calculator please | open calculator
open settings | open settings
open the first result | open #1 :result
open downloads folder | folder name=downloads
open file manager | key win+e
open youtube.com | url url=youtube.com fresh=true
go to youtube.com | url url=youtube.com
click display | click display
go to youtube | goto youtube
switch to YouTube Music | switch name=YouTube Music
switch to the YouTube tab | tab name=YouTube
go to tab 3 | tab n=3
close the gmail tab | tab name=gmail close=true
new tab | key ctrl+t
close tab | key ctrl+w
next tab | key ctrl+tab
switch tab | key ctrl+tab
previous tab | key ctrl+shift+tab
reopen closed tab | key ctrl+shift+t
new incognito tab | key ctrl+shift+n
refresh the page | key f5
go back | back
go forward | forward
close | close
close this window | close
clothes window | close
close application | close
close it | close
close Chrome | closeapp name=Chrome
minimise | state to=min
minimise the window | state to=min
minimize chrome | state to=min name=chrome
maximize | state to=max
switch window | nextwin
show desktop | run show_desktop
minimise all applications | run show_desktop
snap left | run snap_left
open start menu | key win
take a screenshot | run save_screenshot
lock the laptop | run lock_screen
what's playing | run now_playing
# menus, switches, popups
choose India from the country dropdown | choose from=country :dropdown
open the country dropdown | click country :dropdown
set the size slider to 40 | set size value=40
uncheck remember me | toggle remember me
tick I agree | toggle I agree on=true
turn on notifications | toggle notifications on=true
close popup | dismiss
accept cookies | cookies yes=true
reject all cookies | cookies
# several at once
open notepad and type hello world | open notepad ; type text=hello world
open chrome and go to youtube | open chrome ; goto youtube
press control a and then press delete | key ctrl+a ; key delete
click file then click save as | click file :file ; click save as
copy and paste | key ctrl+c ; key ctrl+v
wait 3 seconds and press enter | wait secs=3 ; key enter
# control
show numbers | numbers
show grid | grid
cancel | cancel
cancel that | unqueue
clear the queue | stop
what's in the queue | queue
repeat | repeat
stop listening | pause
# ordinary talk does nothing
I was scrolling yesterday | null
he said open the window for me | null
that song was so good | null
what should we eat | null
volume is too much for me | null
set volume to 300 | null
volume 101 | null
I will call you back | null
next week we meet | null
can you pause for a second and listen to me | null
shutdown | null
popular | null
screen | null
I like it I like it | null
do you know | null
tomorrow and then | null
1 2 Sal bad dekhenge | null
hello everyone I am using | null
# more everyday and developer commands
snap to the top left | seq run snap_left + key win+up
snap the window to the bottom right corner | seq run snap_right + key win+down
move the window to the left monitor | key win+shift+left
open widgets | key win+w
open the notification center | key win+a
turn on the magnifier | key win+=
magnifier off | key win+esc
take a screenshot of this window | key alt+printscreen
record the screen | run start_screen_recording
stop recording | run stop_screen_recording
open the recycle bin | folder name=recycle bin
empty the recycle bin | confirm then=run empty_recycle_bin ask=empty the Recycle Bin. The files in it are deleted for good
clean up temp files | confirm then=run clear_temp_files ask=delete temporary files older than a day
shut down the laptop | confirm then=run shutdown ask=shut down the laptop
turn off the computer | confirm then=run shutdown ask=shut down the laptop
restart the laptop | confirm then=run restart ask=restart the laptop
reboot | confirm then=run restart ask=restart the laptop
put the laptop to sleep | confirm then=run sleep ask=put the laptop to sleep
hibernate | confirm then=run hibernate ask=hibernate the laptop
sign out of windows | confirm then=run sign_out ask=sign out of Windows. Unsaved work in open apps may be lost
cancel the shutdown | run cancel_shutdown
turn off the screen | run turn_off_display
lock and turn off the screen | run lock_screen ; run turn_off_display
turn on do not disturb | run set_do_not_disturb true
do not disturb off | run set_do_not_disturb false
silence notifications | run set_do_not_disturb true
keep the laptop awake | run keep_awake 60
keep it awake for 2 hours | run keep_awake 120
let the laptop sleep | run stop_keep_awake
turn on battery saver | run set_battery_saver true
battery saver off | run set_battery_saver false
switch to performance mode | run set_power_plan performance
mute the laptop microphone | run mute_mic
unmute the laptop mic | run unmute_mic
switch to headphones | run set_audio_output head
switch audio to speakers | run set_audio_output speaker
list audio devices | run list_audio_devices
open wifi settings | open wifi settings settings=wifi
open bluetooth settings | open bluetooth settings settings=bluetooth
open display settings | open display settings settings=display
open night light settings | open night light settings settings=night_light
turn on night light | run open_settings_page night_light
open windows update settings | open windows update settings settings=windows_update
open sound settings | open sound settings settings=sound
how much storage is left | run disk_space
how much memory is used | run memory_usage
what's the cpu usage | run cpu_usage
what's using my cpu | run top_processes
why is my laptop so slow | run top_processes
how long has the laptop been on | run uptime
am i connected to the internet | run network_status
what's my ip address | run public_ip
how is my laptop doing | run system_summary
how hot is the laptop | run temperatures
battery health | run battery_health
what's the volume | run get_volume
show the bookmarks bar | key else=switch bookmarks :field name=bookmarks bar ctrl+shift+b in=browser
show my bookmarks | key else=switch bookmarks name=bookmarks ctrl+shift+o in=browser
view page source | key ctrl+u in=browser
go to the home page | key else=goto home page alt+home in=browser
stop loading | key esc
clear browsing data | key else=clearfield field=browsing data ctrl+shift+delete in=browser
zoom to 100% | key ctrl+0
open extensions | key else=url url=chrome://extensions fresh=true ctrl+shift+x in=ide
search this folder for invoices | keytype else=search text=this folder for invoices combo=ctrl+e text=invoices in=explorer enter=true
open terminal here | keytype else=open terminal here combo=ctrl+l text=wt -d . in=explorer enter=true
open command prompt here | keytype else=open command prompt here combo=ctrl+l text=cmd in=explorer enter=true
open this folder in vs code | keytype else=open folder :folder < in vs code combo=ctrl+l text=code . in=explorer enter=true
show the preview pane | key else=switch preview pane name=preview pane alt+p in=explorer
type today's date | stamp what=date
type the time | stamp what=time
select to the end of the line | key shift+end
select to the start of the line | key shift+home
select the next 3 words | key ctrl+shift+right x3
select the previous line | key shift+up
select 2 lines | key shift+down x2
move 3 words left | key ctrl+left x3
go right one word | key ctrl+right
delete the next word | key ctrl+delete
delete the last 3 words | key ctrl+backspace x3
center the text | key ctrl+e in=office
align left | key ctrl+l in=office
bullet list | key ctrl+shift+l in=office
change the case | key shift+f3 in=office
insert link | key ctrl+k in=office
open the command palette | key else=open command palette ctrl+shift+p in=ide
command palette reload window | keytype combo=ctrl+shift+p text=reload window in=ide enter=true
run vs code command reload window | keytype else=open vs code command reload :app combo=ctrl+shift+p text=reload window in=ide enter=true
run command npm test | shell cmd=npm test
quick open | key ctrl+p in=ide
go to file parse dot js | keytype else=goto parse dot js :file combo=ctrl+p text=parse.js in=ide enter=true wait=600
go to line 42 | keytype else=goto line 42 combo=ctrl+g text=42 in=lines enter=true
line 120 | keytype combo=ctrl+g text=120 in=lines enter=true
go to the function handle click | keytype else=goto function handle click combo=ctrl+shift+o text=handle click in=ide enter=true wait=700
go to definition | key else=goto definition f12 in=ide
peek definition | key alt+f12 in=ide
find all references | key else=find text=all references shift+f12 in=ide
rename this variable | key f2 in=ide
open terminal | keytype else=open terminal combo=ctrl+shift+p text=Terminal: Focus Terminal in=ide enter=true
toggle the terminal | key ctrl+\` in=ide
new terminal | key else=key else=open terminal ctrl+shift+t in=shell ctrl+shift+\` in=ide
toggle the sidebar | key ctrl+b in=ide
show the explorer panel | key else=switch explorer panel name=explorer panel ctrl+shift+e in=ide
search the project for TODO | keytype else=search text=the project for TODO combo=ctrl+shift+f text=TODO in=ide enter=true
find in files user id | keytype else=find text=in files user id combo=ctrl+shift+f text=user id in=ide enter=true
open source control | key else=open source :button ctrl+shift+g in=ide
show the problems | key else=switch problems name=problems ctrl+shift+m in=ide
next error | key f8 in=ide
previous error | key shift+f8 in=ide
start debugging | key else=open debugging f5 in=ide
run without debugging | key else=open without debugging ctrl+f5 in=ide
stop debugging | key shift+f5 in=ide
step over | key f10 in=ide
step into | key f11 in=ide
step out | key shift+f11 in=ide
add a breakpoint | key f9 in=ide
continue debugging | key f5 in=ide
comment out this line | key ctrl+/ in=ide
uncomment | key ctrl+/ in=ide
format the document | key shift+alt+f in=ide
split the editor | key ctrl+\\ in=ide
close all editors | key ctrl+k ctrl+w in=ide
save all | key ctrl+k s in=ide
move this line up | key alt+up in=ide
copy this line down | key shift+alt+down in=ide
delete this line | edit what=delete line
add a cursor below | key ctrl+alt+down in=ide
select the next match | key else=choose next match ctrl+d in=ide
select all occurrences | key else=choose all occurrences ctrl+shift+l in=ide
fold all | key else=expand all ctrl+k ctrl+0 in=ide
unfold all | key else=expand all open=true ctrl+k ctrl+j in=ide
fold this block | key else=expand block ctrl+shift+[ in=ide
quick fix | key ctrl+. in=ide
show suggestions | key else=switch suggestions :option name=suggestions ctrl+space in=ide
toggle word wrap | key alt+z in=ide
zen mode | key ctrl+k z in=ide
markdown preview | key ctrl+shift+v in=ide
open vs code settings | key else=open vs code settings ctrl+, in=ide
keyboard shortcuts | key ctrl+k ctrl+s in=ide
new file | key ctrl+n in=!explorer
open folder | key else=open folder :folder ctrl+k ctrl+o in=ide
reopen closed editor | key ctrl+shift+t in=ide
focus the editor | key else=switch name=editor ctrl+1 in=ide
run the build task | key else=open build task ctrl+shift+b in=ide
next change | key alt+f5 in=ide
git status | shell cmd=git status
git pull | shell cmd=git pull
pull the latest changes | shell cmd=git pull
fetch the latest changes | shell cmd=git fetch
push my changes | shell cmd=git push risky=true
git push | shell cmd=git push risky=true
show me the diff | shell cmd=git --no-pager diff --stat
show the recent commits | shell cmd=git --no-pager log --oneline -15
stage all changes | shell cmd=git add -A
commit with message fix the header | shell cmd=git commit -m "Fix the header"
commit all with message update docs | shell cmd=git commit -am "Update docs"
undo the last commit | shell cmd=git reset --soft HEAD~1 risky=true
create a new branch called login page | shell cmd=git switch -c login-page
switch to the main branch | shell cmd=git switch main
check out branch feature slash search | shell cmd=git switch feature/search
list branches | shell cmd=git branch
which branch am i on | shell cmd=git branch --show-current
stash my changes | shell cmd=git stash
pop the stash | shell cmd=git stash pop
run npm install | shell cmd=npm install
npm run dev | shell cmd=npm run dev
run python app dot py | shell cmd=python app.py
run node server dot js | shell cmd=node server.js
run the command docker compose up | shell cmd=docker compose up
run rm -rf build | shell cmd=rm -rf build risky=true
run git push dash dash force | shell cmd=git push --force risky=true
python3 manage.py runserver | shell cmd=python3 manage.py runserver
run that again | shell again=true
previous command | key up in=terminal term=true
stop the server | key ctrl+c in=terminal term=true
stop the tests | key ctrl+c in=terminal term=true
clear the terminal | shell clear=true
set a timer for 10 minutes | timer secs=600
5 minute timer | timer secs=300
remind me in 20 minutes to check the oven | timer secs=1200 what=check the oven
how much time is left on the timer | timer left=true
cancel the timer | timer cancel=true
what is 25 times 4 | calc a=25 op=* b=4
what's 15 percent of 80 | calc a=15 op=% b=80
how much is 100 divided by 8 | calc a=100 op=/ b=8
what is 7 plus 5 | calc a=7 op=+ b=5
calculate 1000 minus 1 | calc a=1000 op=- b=1
no | cancel
nope | cancel
`;
for (const l of SAY.trim().split('\n')) { if (l.startsWith('#')) continue; const i = l.lastIndexOf(' | '); const want = l.slice(i + 3).trim(); eq(sig(l.slice(0, i)), want === 'null' ? null : want, l.slice(0, i)); }

(async () => {
  // ---- Finding things ----
  const E = (type, name, x, y, w = 100, h = 30, more = {}) => ({ type, name, x, y, w, h, kind: 'front', flags: 'e', ...more });
  const frame = { x: 0, y: 0, w: 1000, h: 800 }; const find = async (els, said) => { const f = await R.find(els, P.target(said), { frame }); return [f.sure, f.items.map((e) => els.findIndex((x) => x.x === e.x && x.y === e.y && x.type === e.type))]; };
  const chrome = [E('Button', 'Settings and more (Alt+F)', 950, 40), E('Hyperlink', 'Features', 10, 100), E('Button', 'Close', 970, 5), E('Button', 'Search', 600, 100)];
  eq((await find(chrome, 'f'))[0], false, 'f is not "Settings and more (Alt+F)"'); eq(await find(chrome, 'three dots'), [true, [0]], 'three dots'); eq(await find(chrome, 'cross'), [true, [2]], 'cross means Close'); eq(await find(chrome, 'search icon'), [true, [3]], 'search icon');
  eq(await find([E('Button', 'Sign in', 10, 10), E('Text', 'Sign in', 20, 12, 60, 20)], 'sign in'), [true, [0]], 'a button and its label are one'); eq(await find([E('Hyperlink', 'Black Clover', 10, 10), E('Hyperlink', 'Black Clover', 10, 500)], 'black clover'), [true, [0, 1]], 'two real matches');
  eq(R.merge([E('Hyperlink', 'Black Clover', 0, 0, 300, 500), E('Button', 'Play Black Clover', 10, 450, 30, 30)]).length, 2, 'card and its button stay separate'); eq((await find([E('Hyperlink', 'Olive', 10, 10)], 'alive'))[0], false, 'a close guess is never sure');
  eq(await find([E('Hyperlink', 'Wistoria: Wand and Sword', 10, 10)], 'Victoria'), [false, [0]], 'Victoria sounds like Wistoria, so it asks'); eq(await find([E('Text', 'Home', 300, 10), E('Text', 'Home page settings', 10, 10)], 'home'), [true, [0]], 'exact beats longer');
  eq(await find([E('Text', "E11 - An Egoist's Prospects", 10, 10)], 'an egoists prospects'), [true, [0]], 'apostrophes'); eq(await find([E('Button', 'Thursday, December 31, 2026', 10, 10)], 'Thursday December 31st'), [true, [0]], 'spoken date'); eq(await find([E('Button', 'Enter Fullscreen', 10, 10), E('Button', 'Play', 90, 10)], 'full screen'), [true, [0]], 'full screen = Enter Fullscreen'); eq(await find([E('Ocr', '1x', 10, 10, 20, 20)], 'One X'), [true, [0]], 'One X = 1x');
  const task = [E('Button', 'Start', 0, 770, 40, 30, { kind: 'taskbar' }), E('Button', 'Start free trial', 300, 300), E('Text', 'Windows 11 tips', 10, 100)]; eq(await find(task, 'windows icon'), [true, [0]], 'windows icon = Start'); eq(await find(task, 'Windows'), [true, [0]], 'Windows = Start'); eq(await find(task, 'windows button'), [true, [0]], 'windows button = Start');
  const rows = [E('Text', 'report.docx', 50, 100), E('Button', 'Delete', 400, 100, 60), E('Text', 'invoice.pdf', 50, 140), E('Button', 'Delete', 400, 140, 60), E('CheckBox', '', 10, 140, 20, 20), E('Button', 'Upload', 50, 300)];
  eq(await find(rows, 'the delete button on the row with invoice.pdf'), [true, [3]], 'right row'); eq(await find(rows, 'checkbox next to invoice.pdf'), [true, [4]], 'checkbox beside a label'); eq(await find(rows, 'second delete button'), [true, [3]], 'second delete'); eq(await find([E('TabItem', 'Page [delete invoice]', 10, 0), ...rows], 'second delete button'), [true, [4]], 'a tab title with "delete" in it does not count'); eq(await find(rows, 'last delete'), [true, [3]], 'last delete'); eq(await find(rows, 'beside report.docx'), [true, [1]], 'beside, nothing named'); eq(await find(rows, 'the button below invoice.pdf'), [true, [5]], 'below'); eq(await find(rows, 'delete'), [true, [1, 3]], 'two deletes get numbers');
  const gear = [E('Icon', '', 900, 20, 24, 24, { cls: 'settings', conf: 0.8 }), E('Icon', '', 860, 20, 24, 24, { cls: 'bell', conf: 0.8 }), E('Button', 'Account', 600, 20)]; eq(await find(gear, 'the gear'), [true, [0]], 'a gear only the detector sees'); eq(await find(gear, 'bell icon'), [true, [1]], 'bell'); eq(await find(gear, 'icon to the left of the gear'), [true, [1]], 'left of the gear');
  const corner = [E('Button', 'Menu', 10, 10, 40), E('Button', 'Menu', 940, 10, 40)]; eq(await find(corner, 'menu at the top right'), [true, [1]], 'top right one'); eq(await find([E('Hyperlink', 'Log in with Google', 10, 10), E('Button', 'Log in', 10, 60)], 'log in with google'), [true, [0]], 'a name that has "in" and "with"');
  const list = [E('Document', 'page', 0, 80, 1000, 700), E('Hyperlink', 'About', 10, 90, 50, 20), ...[0, 1, 2].map((i) => E('Hyperlink', `A long result title number ${i}`, 100, 200 + i * 120, 600, 40))]; eq(await find(list, 'first result'), [true, [2]], 'first result skips the menu'); eq(await find(list, 'last result'), [true, [4]], 'last result');
  eq(await find([E('Text', 'Type in thread', 10, 10)], 'type in thread'), [true, [0]], 'literal first');
  // ---- Merging the three sources ----
  const all = R.combine([E('Button', '', 100, 100, 40, 40), E('Button', 'Play', 200, 100, 40, 40)], R.wordsToElements([['word', '1', '10', '5', '70', '12', 'Continue'], ['word', '1', '84', '5', '70', '12', 'Watching'], ['word', '1', '400', '5', '40', '12', 'Help']]), [{ cls: 'trash', conf: 0.9, x: 108, y: 108, w: 24, h: 24, kind: 'front' }, { cls: 'bell', conf: 0.9, x: 500, y: 300, w: 24, h: 24, kind: 'front' }]);
  eq([all.length, all[0].cls, all[2].name, all[3].name], [5, 'trash', 'Continue Watching', 'Help'], 'one merged list'); eq((await R.find(all, P.target('the bin'), { frame })).items.map((e) => e.x), [100], 'unnamed button with a bin on it'); const w = R.onWords(all[2], 'watching'); eq([w.x, w.w], [84, 70], 'click the word, not the line');
  // ---- App names, spoken symbols ----
  const L = ['Crunchyroll', 'Calculator', 'Notepad', 'Visual Studio Code', 'YouTube Music', 'WhatsApp', 'Google Chrome', 'Microsoft Edge', 'File Explorer', 'Settings', 'Claude']; for (const [s, a] of [['crunchy roll', 'Crunchyroll'], ['vs code', 'Visual Studio Code'], ['you tube music', 'YouTube Music'], ["what's app", 'WhatsApp'], ['chrome', 'Google Chrome'], ['whats up', 'WhatsApp'], ['Cloud', 'Claude'], ['Chrome application', 'Google Chrome'], ['close files', null], ['blue banana', null], ['codex', null], ['the window for me', null]]) eq(R.app(L, s), a, 'app ' + s);
  eq(['comma', 'space', 'hello comma how are you question mark', '89 x 5', '9 into 5', 'anish at the rate gmail dot com'].map((t, i) => A.spoken(t, i === 3 || i === 4 ? 'Calculator' : 'x')), [',', ' ', 'hello, how are you?', '89*5', '9*5', 'anish@gmail.com'], 'spoken symbols');
  eq(A.understand(['pres eff', 'press f']).cmds.map(S), ['key f'], 'first guess that makes sense'); const reg = require('../lib/commands').commands; for (const id of A.ALLOWED) eq([id, reg.has(id) && (reg.get(id).tier < 3 || ['shutdown', 'restart', 'sleep', 'hibernate', 'sign_out', 'empty_recycle_bin', 'clear_temp_files'].includes(id))], [id, true], 'command ' + id); // the tier 3 ones run only after a spoken yes
  for (const l of SAY.split('\n')) if (/ \| /.test(l)) for (const c of P.parse(l.slice(0, l.lastIndexOf(' | '))) || []) if (!['pause', 'resume', 'repeat', 'unqueue', 'queue'].includes(c.id)) eq(!!A.DO[c.id], true, 'has an action: ' + c.id);
  // ---- Talking while it works ----
  const did = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), real = { ...A.DO }; A.DO.key = async (c) => { did.push(c.combo); await wait(60); return { ok: true, message: 'k' }; }; A.DO.scroll = async (c) => { did.push('scroll ' + c.dir); return { ok: true, message: 's' }; };
  const go = async (...said) => { did.length = 0; const jobs = []; for (const s of said) { jobs.push(A.submit(s)); await wait(5); } const r = await Promise.all(jobs.map((j) => j.done)); return r; };
  let r = await go('press a', 'press b', 'scroll down', 'press c'); eq(did, ['a', 'b', 'scroll down', 'c'], 'everything said while busy runs, in order'); r = await go('press a', 'press b', 'press c', 'stop'); eq([did.join(), r[1].dropped, r[2].dropped], ['a', true, true], 'stop clears the line');
  r = await go('press a', 'press b', 'cancel that'); eq([did.join(), r[1].message], ['a', 'Cancelled'], 'cancel that drops the last one'); r = await go('press a', 'press b', 'no, press c'); eq(did, ['a', 'c'], 'no, press c replaces the last one'); r = await go('press a', 'press b', 'scroll up instead'); eq(did, ['a', 'scroll up'], 'instead'); r = await go('press a and then press b', 'no press c'); eq(did, ['a', 'c'], 'changing the running task');
  const t0 = Date.now(); r = await go('wait 20 seconds', 'press b', 'stop'); eq([Date.now() - t0 < 1500, r[0].message, did.length], [true, 'Stopped', 0], 'stop ends a running wait'); eq(await go('press a', 'nice weather today').then(() => did.join()), 'a', 'chatter while busy is ignored'); for (const [s, w] of [['no, click Save', 'click Save'], ['I meant scroll up', 'scroll dir=up notches=5'], ['actually open Chrome', 'open Chrome']]) eq(P.correction(s).cmds.map(S).join(), w, s); for (const s of ['type no click save', 'wait 3 seconds', 'no thanks', 'no']) eq(P.correction(s), null, 'not a correction: ' + s); Object.assign(A.DO, real);
  { // push-to-talk: the keys the window can pick, and which ones are kept from apps
    const H = require('./helper'), was = H.watchKey, got = []; H.watchKey = async (k) => { got.push(k); };
    eq((await A.pushToTalk('rctrl')).message, 'Hold Right Ctrl to talk', 'push-to-talk on Right Ctrl'); eq(got[0], { vk: 0xa3, swallow: false }, 'Right Ctrl still reaches apps');
    await A.pushToTalk('capslock'); eq(got[1], { vk: 0x14, swallow: true }, 'Caps Lock is kept from apps, so capitals do not switch');
    eq((await A.pushToTalk('off')).ok && got[2], null, 'off stops watching'); eq((await A.pushToTalk('enter')).ok, false, 'only the listed keys'); eq(got.length, 3, 'a wrong key changes nothing');
    H.watchKey = was;
  }
  console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
})();
