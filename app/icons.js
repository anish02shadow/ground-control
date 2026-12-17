// Icons people name out loud. One table, used three ways:
//   say   what the person may call it
//   ui    what apps usually name that button in the accessibility tree
//   src   names of this icon in open icon sets (used to build model/shapes.bin)
// The order of this list is the order in model/shapes.bin. Add at the end only, then run tools/render.js and tools/shapes.py.
const T = `
settings | gear, cog, cogwheel, gear wheel, settings, preferences, options gear | settings, preferences, options, setting | settings, setting, gear, cog, gear-six, settings-sharp, setting-2, cog-6-tooth, settings-2
search | magnifying glass, magnifier, search, lens, looking glass, find | search, find, search button | search, magnify, magnifying-glass, magnifer, system-search
close | cross, x, x mark, close, cancel cross, ex | close, dismiss, cancel, exit | close, x, xmark, x-mark, dismiss, cross, times, multiply, x-lg, close-large
menu | hamburger, hamburger menu, three lines, 3 lines, three horizontal lines, menu, burger, side menu, navigation | menu, navigation menu, main menu, open navigation, navigation, guide, open menu, show side menu | menu, hamburger, bars, three-bars, menu-2, hamburger-menu, bars-3
more | three dots, 3 dots, three vertical dots, three horizontal dots, vertical dots, kebab, kebab menu, dots, ellipsis, more, more options, triple dots, dot menu | more, more options, more actions, options, settings and more, action menu, see more, customise and control google chrome, customize and control google chrome, customize and control chromium | more-vert, more-horiz, dots-vertical, dots-horizontal, dots-three, dots-three-vertical, more-vertical, more-horizontal, ellipsis, ellipsis-vertical, three-dots, three-dots-vertical, overflow-menu-vertical, overflow-menu-horizontal, kebab-horizontal, kebab-vertical, dots, more, ellipsis-horizontal, menu-dots
home | home, house, homepage, home page | home, homepage, home page | home, house, house-simple, home-2, home-variant, home-smile
arrow_left | left arrow, back arrow, arrow left, back, go back, arrow pointing left, left chevron, left facing arrow | back, go back, previous, previous page, navigate up, navigate back | arrow-left, arrow-back, chevron-left, caret-left, back, angle-left, arrow-ios-back, alt-arrow-left, nav-arrow-left, arrow-back-ios, left, arrow-left-s
arrow_right | right arrow, forward arrow, arrow right, forward, arrow pointing right, right chevron, right facing arrow | forward, go forward, next, next page | arrow-right, arrow-forward, chevron-right, caret-right, angle-right, arrow-ios-forward, alt-arrow-right, nav-arrow-right, arrow-forward-ios, right, arrow-right-s
arrow_up | up arrow, arrow up, upward arrow, up chevron | up, scroll up, move up, scroll to top, show hidden icons | arrow-up, chevron-up, caret-up, angle-up, arrow-upward, keyboard-arrow-up, alt-arrow-up, nav-arrow-up, up, arrow-up-s, expand-less
arrow_down | down arrow, arrow down, downward arrow, dropdown arrow, down chevron, drop down arrow | down, scroll down, move down, expand, show more, open | arrow-down, chevron-down, caret-down, angle-down, arrow-downward, keyboard-arrow-down, alt-arrow-down, nav-arrow-down, down, arrow-down-s, expand-more
refresh | refresh, reload, circular arrow, round arrow, circle arrow | refresh, reload, reload this page, sync, refresh page | refresh, reload, arrow-clockwise, rotate-right, rotate-cw, arrows-clockwise, arrow-sync, restart, renew, sync
download | download, download arrow | download, save, downloads, download file | download, file-download, tray-arrow-down, box-arrow-down, download-simple, arrow-download, arrow-down-to-line, cloud-download
upload | upload, upload arrow | upload, upload file | upload, file-upload, tray-arrow-up, upload-simple, arrow-upload, cloud-upload
share | share, share arrow | share, share this, send link | share, share-2, share-network, share-alt, share-variant, share-nodes, ios-share, share-social, share-forward
plus | plus, plus sign, add, add sign | add, new, create, new tab, plus, zoom in, insert | plus, add, plus-lg, plus-large
minus | minus, minus sign, dash, hyphen, line | remove, minimize, minimise, zoom out, minus, decrease | minus, remove, subtract, dash, minus-sm, dash-lg
check | check, check mark, tick, tick mark, checkmark, right mark | done, ok, confirm, apply, accept, save | check, checkmark, tick, check-lg, done, check-bold
edit | pencil, pen, edit, pen icon | edit, rename, modify, compose, write | edit, pencil, pen, pencil-simple, edit-2, pen-2, create
trash | trash, trash can, bin, dustbin, delete, garbage, garbage can, recycle bin, waste basket | delete, trash, remove, bin, move to trash, move to bin, recycle bin | trash, delete, trash-can, trash-2, bin, delete-outline, trash-simple, trash-alt, garbage, trash-bin
copy | copy, two squares, two pages, duplicate | copy, duplicate, copy to clipboard, copy link | copy, content-copy, files, copy-2, documents-duplicate
cut | scissors, scissor, cut | cut | cut, scissors, content-cut
paste | clipboard, paste | paste, clipboard | clipboard, paste, content-paste, clipboard-text
save | floppy, floppy disk, save, disk | save | save, floppy, floppy-disk, device-floppy, content-save, diskette
print | printer, print | print | print, printer
folder | folder, directory | folder, open folder, files | folder, folder-open, folder-simple, folder-2
file | file, document, page, paper | file, document, new file | file, document, file-text, file-earmark, note, article, description
image | image, picture, photo, gallery, mountain picture | image, photo, picture, insert image, add photo, gallery, photos, add photos | image, photo, picture, gallery, panorama
camera | camera | camera, take photo, photo | camera, photo-camera, camera-alt
video | video camera, video, camcorder, video call | video, start video, video call, camera, turn on camera, turn off camera, start a video call, join | video, video-camera, videocam, camera-video, video-on
mic | mic, microphone, voice | microphone, voice search, search by voice, search with your voice, mute, unmute, mic, record, dictate | mic, microphone, keyboard-voice, microphone-2
mic_off | muted mic, mic off, crossed mic, crossed out mic, microphone off | unmute, turn on microphone | mic-off, microphone-off, mic-mute, microphone-slash, mic-slash
volume | speaker, volume, sound, audio, loudspeaker | volume, mute, speakers, sound | volume-up, volume-high, volume, speaker-high, speaker-2, volume-2, speaker-wave, volume-loud
mute | muted speaker, mute, crossed speaker, speaker off, sound off | mute, unmute | volume-off, volume-mute, volume-x, speaker-x, speaker-slash, volume-cross, speaker-mute, volume-xmark
play | play, play button, triangle, play triangle | play, play video, resume, start, play now, play all | play, play-arrow, play-fill, play-circle
pause | pause, two bars, two lines, pause button | pause, pause video | pause, pause-circle
stop | stop, stop square | stop, stop recording | stop, stop-circle, player-stop
next | next, next track, next song, skip forward, next episode, next video | next, next track, next episode, next video, next song, skip | skip-next, skip-forward, next, player-skip-forward, skip-end, player-track-next
previous | previous, previous track, skip back, previous song, previous episode | previous, previous track, previous episode, previous video, previous song | skip-previous, skip-back, previous, player-skip-back, skip-start, player-track-prev
fast_forward | fast forward, double right arrow, double arrow, ten seconds forward, forward 10 | fast forward, skip forward, forward 10 seconds, skip forward 10 seconds, seek forward, skip ahead | fast-forward, forward-10, forward-5, player-track-next-2, rewind-10-seconds-forward, skip-forward-10
rewind | rewind, double left arrow, ten seconds back, back 10, replay ten | rewind, skip back, rewind 10 seconds, replay 10 seconds, seek backward, skip backward | rewind, fast-rewind, replay-10, replay-5, skip-back-10, fast-backward
shuffle | shuffle, crossed arrows | shuffle, turn on shuffle, enable shuffle | shuffle, arrows-shuffle, random, shuffle-angular
repeat | repeat, loop | repeat, loop, turn on repeat, enable repeat | repeat, loop, arrow-repeat-all, repeat-all
fullscreen | full screen, fullscreen, four corners, corners, expand, enlarge, maximize | full screen, fullscreen, enter full screen, enter fullscreen, maximize, expand | fullscreen, maximize, expand, full-screen, corners-out, arrows-maximize, enter-fullscreen, full-screen-maximize, arrows-fullscreen, maximize-2
fullscreen_exit | exit full screen, shrink, collapse, minimize screen | exit full screen, exit fullscreen, restore, collapse | fullscreen-exit, minimize-2, exit-fullscreen, corners-in, arrows-minimize, fullscreen-minimize, shrink, full-screen-minimize, minimize
captions | captions, subtitles, cc, closed captions, subtitle | subtitles/closed captions, captions, subtitles, cc, closed captions, audio and subtitles, audio & subtitles, subtitles cc | closed-caption, captions, subtitles, cc, badge-cc, closed-captioning, caption, subtitle
heart | heart, like, love, favourite, favorite | like, favourite, favorite, love, save to your liked songs, add to favourites, add to favorites, add to wishlist | heart, favorite, like, heart-straight, favorite-border
star | star, favourite star, rate | star, favourite, favorite, bookmark this tab, starred, not starred, add to favourites, add this page to favourites | star, grade, star-rate
bookmark | bookmark, save ribbon, ribbon | bookmark, save, bookmarks, add to watchlist, watchlist | bookmark, bookmark-simple, bookmark-border, bookmark-2
thumbs_up | thumbs up, thumb up, like, like thumb | like, like this video, thumbs up, like this | thumb-up, thumbs-up, hand-thumbs-up, like-2, hand-thumb-up, thumb-like
thumbs_down | thumbs down, thumb down, dislike | dislike, dislike this video, thumbs down, dislike this | thumb-down, thumbs-down, hand-thumbs-down, dislike, hand-thumb-down, thumb-dislike
bell | bell, notification, notifications, alert bell, alarm bell | notifications, notification, alerts, action center, action centre, no new notifications | bell, notification, notifications, bell-simple, notifications-none
user | person, profile, account, user, avatar, my profile, profile picture, face | account, profile, user menu, avatar, you, sign in, user, my account, account menu, google account, account manager | user, person, account, profile, account-circle, user-circle, person-circle, user-2, user-round
users | people, group, users, two people, contacts | people, contacts, members, participants, friends, show everyone, group | users, people, group, account-multiple, user-group, user-multiple, contacts, users-three, account-group
mail | mail, envelope, email, letter | mail, email, inbox, messages, message | mail, email, envelope, envelope-simple, letter, inbox-mail
chat | chat, message, speech bubble, comment, bubble, message bubble, comments | chat, comment, comments, messages, message, chats, open chat, show chat, chat with everyone | chat, comment, message, chat-bubble, message-circle, message-square, chat-circle, chat-text, comments, bubble-chat, chat-dots
phone | phone, call, telephone, handset | call, voice call, phone, audio call, start voice call | phone, call, telephone, phone-call
calendar | calendar, date, date picker | calendar, choose date, pick a date, date picker, open calendar, show date picker, meet calendar | calendar, calendar-today, calendar-blank, calendar-month, calendar-event, calendar-3
clock | clock, time, watch, timer, history clock | clock, time, history, recent, recents, watch later | clock, schedule, access-time, time, history, clock-circle
location | location, map pin, pin drop, marker, location pin | location, map, directions, places, address | location, map-pin, map-marker, location-on, geo-alt, location-dot, place, location-pin
globe | globe, world, earth, web, language | language, web, browser, website, translate, region | globe, earth, world, language, public, web, globe-alt
lock | lock, padlock, locked | lock, view site information, security, locked | lock, lock-closed, lock-simple, padlock, lock-2
unlock | unlock, open lock, open padlock | unlock, unlocked | lock-open, unlock, lock-simple-open, unlocked, lock-unlocked
eye | eye, view, show password, show eye | show password, view, show, preview, reveal password, visibility | eye, visibility, view, eye-open
eye_off | crossed eye, hide eye, eye off, hidden eye, hide password | hide password, hide, show password | eye-off, visibility-off, eye-slash, view-off, eye-closed
link | link, chain, url | link, copy link, insert link, link to this | link, link-2, link-45deg, link-simple, link-variant, insert-link
attach | paperclip, paper clip, attachment, attach, clip | attach, attach files, attach file, attachment, add attachment, attachments | attach, paperclip, paper-clip, attachment, attach-file, link-attachment
send | send, paper plane, paper airplane, aeroplane, airplane, arrow send | send, send message, submit, post | send, paper-plane, paper-airplane, send-2, plain, paper-plane-tilt, send-fill
filter | filter, funnel | filter, filters, filter by | filter, funnel, filter-alt, filter-variant, filter-list, funnel-simple
sort | sort | sort, sort by | sort, sort-ascending, sort-down, sort-variant, arrow-sort, sort-vertical
apps | apps, grid, nine dots, 9 dots, waffle, squares, four squares, app launcher, tiles | apps, google apps, app launcher, all apps, grid view, grid, view as grid, extensions | apps, grid, grid-view, grid-3x3, grid-3x3-gap, dots-nine, squares-four, view-grid, grid-dots, layout-grid, grid-fill
list_view | list, list view, bullet list, bullets | list, list view, view as list, bullets, bulleted list, queue, playlist | list-ul, format-list-bulleted, list-bullets, view-list, text-bullet-list, list-bulleted, unordered-list, list-dashes
cart | cart, shopping cart, trolley, basket, shopping bag, bag | cart, shopping cart, basket, bag, view cart, add to cart, my cart | cart, shopping-cart, cart-2, cart-3, basket, shopping-bag, bag
card | credit card, card, payment, debit card | payment, card, credit card, billing, pay | credit-card, card, payment, credit-card-2
info | info, information, i icon, letter i in a circle | info, information, details, about, more info | info, information, info-circle, information-outline, info-i
help | question mark, help, question | help, support, help and support, help & support | help, question, question-circle, question-mark-circle, help-circle, circle-help, circle-question, question-mark
warning | warning, exclamation, exclamation mark, alert, triangle exclamation, caution | warning, alert, error, issues | warning, alert-triangle, exclamation-triangle, triangle-alert, triangle-exclamation, report-problem, danger-triangle, error-warning
windows | windows, windows logo, windows icon, start, start icon, start menu, windows key, four window logo, window logo | start | windows, microsoft-windows, brand-windows, windows11, windows-logo, windows-fill, brand-windows-filled
wifi | wifi, wi-fi, wi fi, internet, network, wireless | wifi, network, internet access, network internet access, wi-fi | wifi, wifi-high, wifi-1, wireless, network-wifi, wi-fi-router
bluetooth | bluetooth | bluetooth, bluetooth devices | bluetooth, bluetooth-b, bluetooth-on
battery | battery, power level | battery, battery status, power | battery, battery-full, battery-medium, battery-charging, battery-high, battery-half
power | power, power button, shut down button, on off, on off button | power, shut down, turn off | power, power-settings-new, power-off, shut-down, shutdown
sun | sun, light mode, brightness, day mode | brightness, light mode, light theme, toggle theme | sun, light-mode, brightness-high, sunny, weather-sunny, white-balance-sunny, brightness-5
moon | moon, dark mode, night mode, crescent | dark mode, dark theme, toggle theme, night light, focus assist | moon, dark-mode, weather-night, moon-stars, night, moon-sleep
smile | smiley, smile, emoji, emojis, smiley face, happy face | emoji, emojis, insert emoji, open emoji picker, add emoji, select emoji, emojis gifs stickers | emoji, smile, smiley, face-smile, emoji-smile, mood, emoticon, emoticon-happy, happy, emoji-emotions, sentiment-satisfied, emoji-funny-circle, smile-circle
pin | pin, push pin, thumbtack, pushpin | pin, pin to taskbar, unpin, pin chat, keep on top, pinned | push-pin, thumbtack, pushpin, map-pin-tack, pinned
external | external link, open in new window, pop out, box arrow, popout | open in new tab, open in new window, pop out, popout, open externally, picture in picture | external-link, open-in-new, arrow-top-right-on-square, box-arrow-up-right, arrow-square-out, link-external, open-new, launch, arrow-up-right-from-square, window-popout, share-box
undo | undo, undo arrow, curved left arrow | undo | undo, arrow-counterclockwise, arrow-undo, corner-up-left, undo-2, undo-left, reply, arrow-go-back, arrow-bend-up-left
redo | redo, redo arrow, curved right arrow | redo, forward | redo, arrow-redo, corner-up-right, redo-2, redo-right, arrow-go-forward, arrow-bend-up-right, undo-right
zoom_in | zoom in, magnifying glass plus | zoom in | zoom-in, magnifying-glass-plus, magnify-plus, search-plus, magnifer-zoom-in
zoom_out | zoom out, magnifying glass minus | zoom out | zoom-out, magnifying-glass-minus, magnify-minus, search-minus, magnifer-zoom-out
code | code, angle brackets, brackets | code, view code, source, view source | code, code-slash, code-tags, code-2, code-simple
terminal | terminal, command line, console, command prompt | terminal, console, command prompt | terminal, terminal-2, console, terminal-window, window-console, terminal-box
flag | flag, report flag | flag, report | flag, flag-2, outlined-flag, flag-variant
gift | gift, present, gift box | gift, send a gift, gifts, premium | gift, card-giftcard, gift-2, redeem
tag | tag, label, price tag | tag, label, labels, tags | tag, label, local-offer, sell, tag-simple, label-important
cast | cast, screen cast, chromecast, tv | cast, play on tv, connect to a device, airplay | cast, chromecast, screencast, cast-connected, airplay
headphones | headphones, headphone, headset, earphones | headphones, deafen, audio | headphones, headphone, headset, headphones-round
music | music, music note, note, song | music, songs, library | music, music-note, music-note-2, musical-note, music-notes, music-note-beamed
bot | robot, bot, ai, sparkle, sparkles, stars | ask gemini, copilot, gemini, ask ai, ai mode | robot, sparkles, sparkle, auto-awesome, smart-toy, stars, bot, magic-star
shield | shield, security, protection | security, windows security, privacy, shield | shield, security, shield-check, verified-user, shield-checkmark, shield-tick
crop | crop | crop, crop image | crop, crop-2, crop-simple
palette | palette, paint, colors, colour palette, paint palette | colors, colours, theme, personalise, personalize, color | palette, color-palette, color-lens, color
brush | brush, paintbrush, paint brush, marker, highlighter | brush, highlight, draw, format painter | brush, paint-brush, paintbrush, paint-brush-2, highlighter, ink-highlighter, format-painter
keyboard | keyboard, on screen keyboard | keyboard, touch keyboard, keyboard shortcuts | keyboard, keyboard-alt
desktop | monitor, computer, screen, desktop, present screen, share screen | this pc, present now, share screen, display, desktop, screen share, share content, show desktop | desktop, monitor, computer, desktop-windows, display, tv, desktop-tower, screen-share, present-to-all
sidebar | sidebar, side panel, panel | side panel, toggle sidebar, sidebar, toggle primary side bar, show side panel, close sidebar, open sidebar | sidebar, layout-sidebar, side-navigation, sidebar-left, view-sidebar, panel-left, layout-sidebar-left, sidebar-simple
briefcase | briefcase, bag icon, work | jobs, work, business | briefcase, work, briefcase-2, suitcase, business-center
store | store, shop, shopping | store, shop, microsoft store, marketplace | store, shop, storefront, building-store, shopping
`;
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const ICONS = T.trim().split('\n').map((l) => { const [cls, say, ui, src] = l.split('|').map((x) => x.trim()); return { cls, say: list(say), ui: list(ui), src: list(src) }; });
// The last one: an icon it can see but can't name.
module.exports = { ICONS, CLASSES: [...ICONS.map((i) => i.cls), 'icon'] };
