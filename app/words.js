// Every word list the voice parser uses. Grow these when a phrase isn't understood.
// Each entry is a piece of a regular expression; "a|b" means either.

// ---- Politeness and noise around a command -----------------------------------
const BEFORE = 'hey|hi|ok|okay|alright|all right|please|kindly|just|now|so|and|then|um|uh|hmm|well|also|quickly|go ahead and|can you|could you|would you|will you|can we|can i|you can|i want you to|i want to|i would like to|i\'d like to|i need you to|i need to|let\'s|let us|let me|try to|try and|computer|laptop|hey computer|hey laptop|claude|hey claude|help me|for me|bro|buddy|yaar|actually|once again';
const AFTER = 'please|for me|now|right now|thanks|thank you|okay|ok|quickly|immediately|real quick|if you can|will you|would you|yaar|bro|na|once';

// ---- Verbs. Every list is matched at the start of the phrase -------------------
const V = {
  click: 'click|clicks|clicked|clicking|klick|clik|cliq|clique|tap|taps|tapped|tapping|push|activate|trigger|left click|single click|left-click|mouse click|clickon|click-on|hit on|press on|tap on',
  press: 'press|presses|pressed|pressing|hit|strike|punch|pres|bress|press down on',
  choose: 'select|choose|pick|pick out|go with|opt for|selects|selected|mark',
  double: 'double click|double-click|double tap|double-tap|doubleclick|double clique|double press|double quick|click twice|tap twice',
  triple: 'triple click|triple-click|triple tap|click three times|click thrice',
  right: 'right click|right-click|rightclick|right clique|write click|right tap|secondary click|alternate click|open the context menu for|open context menu for|long press',
  middle: 'middle click|middle-click|wheel click|scroll click',
  hover: 'hover|hover over|hover on|hover above|move the mouse to|move mouse to|move the cursor to|move cursor to|move the pointer to|move pointer to|put the mouse on|put the cursor on|point to|point at|mouse over|go over|rest on|bring the mouse to|take the mouse to|take the cursor to',
  type: 'type|types|typed|typing|type in|type out|write|writes|write down|write out|input|key in|enter the text|enter text|insert the text|insert text|dictate|put in the text|jot down|tight|tipe',
  open: 'open|opens|opened|opening|open up|launch|start|start up|run|fire up|bring up|pull up|boot up|load|load up|show me|execute',
  close: 'close|closes|closed|closing|clothes|quit|exit|shut|shut down|end|kill|terminate|get rid of|close down|close out of|close out',
  switch: 'switch to|switch over to|switch back to|change to|move to|jump to|go back to|bring|bring up|bring forward|focus|focus on|focus to|activate|show|show me|take me to|get me|get back to|alt tab to|swap to|flip to',
  goto: 'go to|goto|go on to|navigate to|visit|head to|take me to|browse to|get to|go into|go onto|surf to',
  scroll: 'scroll|scrolls|scrolled|scrolling|scrawl|stroll|crawl|roll|scroll the page|move the page|move page|move|go|slide|scroll the screen|move the screen|page|school|shroud',
  search: 'search|search for|search up|look up|look for|lookup|google|google for|find me|search the web for|search google for|search on google for|search online for|google search for|google search|web search|web search for|search the internet for|do a search for|do a google search for',
  find: 'find|locate|find the word|find the text|search this page for|search the page for|search in page for|find in page|find on page|find on this page|control f',
  drag: 'drag|pull|drag and drop|move',
  check: 'check|tick|enable|turn on|switch on|activate|toggle on',
  uncheck: 'uncheck|untick|un check|un tick|disable|turn off|switch off|deactivate|toggle off|clear the check on|deselect|unselect',
  set: 'set|put|change|adjust|make|turn|move|drag|slide|bring',
  up: 'increase|raise|turn up|bump up|crank up|boost|up|higher|pump up|push up|lift',
  down: 'decrease|lower|reduce|turn down|bring down|drop|cut|down|dim|soften|tone down',
  hold: 'hold|hold down|press and hold|keep pressing|keep holding|press down and hold|keep',
  release: 'release|let go of|let go|stop holding|stop pressing|un hold|lift'
};

// ---- Keys ----------------------------------------------------------------------
// Names nobody uses for something on the screen: always the keyboard.
const KEYS = {
  enter: 'enter|return|inter|entre|enter button', esc: 'escape|esc|excape|escaped|scape', space: 'space|space bar|spacebar|space-bar', backspace: 'backspace|back space|back-space|backspaces|rub out',
  up: 'up arrow|arrow up|up arrow key|upper arrow', down: 'down arrow|arrow down|downward arrow', left: 'left arrow|arrow left', right: 'right arrow|arrow right|write arrow',
  pageup: 'page up|page-up|pgup|pg up', pagedown: 'page down|page-down|pgdn|pg down|pgdown', capslock: 'caps lock|capslock|caps|cap slock|cap lock', numlock: 'num lock|number lock|numlock', scrolllock: 'scroll lock',
  printscreen: 'print screen|printscreen|prt sc|print scr', delete: 'del|delete key', insert: 'insert key', tab: 'tab key', home: 'home key', end: 'end key', menu: 'menu key|context menu key|application key|context key',
  mediaplaypause: 'play pause key|play pause', volumeup: 'volume up key', volumedown: 'volume down key', volumemute: 'mute key'
};
// Key names that are also common button names. "press home" is the key; "click home" or "press the home button" is the button.
const KEYS_TOO = { delete: 'delete', insert: 'insert', tab: 'tab|tap|tabs', home: 'home', end: 'end', up: 'up', down: 'down', left: 'left', right: 'right', shift: 'shift', ctrl: 'control|ctrl|ctl', alt: 'alt|alternate key', win: 'windows|window key|windows key|win|win key|windows logo key|start key|super key' };
const MODS = { ctrl: 'control|ctrl|ctl|controlled|controls|command|cmd|central|kontrol|ctrl key|control key', shift: 'shift|shifts|shifted|shift key|chift', alt: 'alt|alternate|option|salt|halt|old|ault|alter|all|olt|alt key|aalt|hold', win: 'windows|window|win|super|windows key|win key|start key|window key|when' };
const LETTER = { // how speech recognition writes single letters
  a: 'ay|hey|eh|aye', b: 'be|bee', c: 'see|sea|si|cee', d: 'dee|di', e: 'ee|he', f: 'ef|eff|if|off', g: 'gee|jee|ji', h: 'aitch|edge|each|age|haitch', i: 'eye|aye', j: 'jay|je', k: 'kay|okay|ok|cake', l: 'el|ell|hell|al', m: 'em|am|him', n: 'en|and|in|an|ten|10', o: 'oh|owe', p: 'pee|pea|pi', q: 'queue|cue|kyu|kew', r: 'are|our|ar|art|or', s: 'es|ess|yes|as|ass', t: 'tea|tee|ti|the', u: 'you|yu', v: 'vee|we|wee|vi', w: 'double you|double u|doubleyou|dublu|dabalu', x: 'ex|eggs|axe|ax', y: 'why|wye|vai', z: 'zed|zee|said|jed|zet|set'
};
const LETTER_SURE = new Set('cee dee ef eff gee jee aitch haitch jay kay el ell em en pee kyu ess tee vee wye zed zee ar'.split(' ').concat(['double you', 'double u', 'doubleyou', 'dublu', 'dabalu'])); // not English words: safe after a plain "press"
const LETTER_MAYBE = new Set('be bee see sea tea you why are oh eye queue cue pea if ay we'.split(' ')); // also real words: the button of that name first, then the key
const MARKS = { ',': 'comma|coma', '.': 'full stop|period|dot|fullstop|point', '?': 'question mark', '!': 'exclamation mark|exclamation point|exclamation', ':': 'colon', ';': 'semicolon|semi colon', '-': 'dash|hyphen|minus|minus sign', '_': 'underscore|under score', '/': 'slash|forward slash|divide sign', '\\': 'backslash|back slash', '@': 'at sign|at the rate|at the rate sign|at symbol|at the rate of', '#': 'hashtag|hash|hash sign|pound sign|number sign', '$': 'dollar sign|dollar', '%': 'percent sign|percent', '&': 'ampersand|and sign|and symbol', '*': 'asterisk|star sign|star key|multiply sign', '(': 'open bracket|open parenthesis|left bracket|opening bracket|left parenthesis', ')': 'close bracket|close parenthesis|right bracket|closing bracket|right parenthesis', '[': 'open square bracket|left square bracket', ']': 'close square bracket|right square bracket', '{': 'open curly bracket|open brace|left brace', '}': 'close curly bracket|close brace|right brace', '<': 'less than|less than sign', '>': 'greater than|greater than sign', '=': 'equals|equal|equals sign|equal sign|equal to', '+': 'plus|plus sign', '"': 'quote|double quote|quotes|quotation mark', "'": 'apostrophe|single quote', '`': 'backtick|back tick', '~': 'tilde', '|': 'pipe|vertical bar', '^': 'caret' };

// ---- Kinds of things on screen ----------------------------------------------------
// word spoken -> UI Automation types that count as it
const KIND = {
  button: ['button|buttons|btn|key|control', ['Button', 'SplitButton', 'MenuItem', 'Hyperlink', 'CheckBox', 'RadioButton', 'TabItem', 'ListItem']],
  link: ['link|links|hyperlink|url', ['Hyperlink', 'Button']],
  tab: ['tab|tabs', ['TabItem', 'Button', 'Hyperlink', 'RadioButton', 'ListItem']],
  icon: ['icon|icons|logo|symbol|sign|glyph', ['Button', 'Image', 'Hyperlink', 'ListItem', 'MenuItem', 'SplitButton', 'CheckBox', 'TabItem', 'Icon']],
  checkbox: ['check box|checkbox|tick box|tickbox|check boxes|checkboxes', ['CheckBox']],
  radio: ['radio button|radio|radio buttons|bubble', ['RadioButton']],
  toggle: ['toggle|switch|toggle switch|toggle button|on off switch', ['CheckBox', 'Button']],
  field: ['text box|textbox|text field|input box|input field|search box|search bar|search field|address bar|edit box|entry box|field|fields|input|text area|textarea|box|bar|message box|chat box|blank|column', ['Edit', 'ComboBox', 'Document', 'Spinner']],
  dropdown: ['drop down menu|dropdown menu|drop down list|dropdown list|drop down|dropdown|combo box|combobox|drop-down|select box|picker|list box', ['ComboBox', 'Button', 'SplitButton', 'MenuItem', 'Edit']],
  menu: ['menu|menus', ['MenuItem', 'Button', 'SplitButton', 'ComboBox', 'Hyperlink']],
  option: ['option|options|choice|item|items|entry|entries|menu item|list item|suggestion|suggestions', ['ListItem', 'MenuItem', 'RadioButton', 'CheckBox', 'TreeItem', 'DataItem', 'Hyperlink', 'TabItem', 'Button']],
  image: ['image|images|picture|pictures|photo|photos|thumbnail|thumbnails|pic|poster|cover|avatar', ['Image', 'Hyperlink', 'ListItem', 'Button']],
  video: ['video|videos|clip|movie|show|episode|short|reel', ['Hyperlink', 'ListItem', 'Button', 'DataItem']],
  song: ['song|songs|track|tracks|album|playlist', ['ListItem', 'DataItem', 'Hyperlink', 'Button']],
  result: ['result|results|search result|search results|article|story|post|product|card', ['Hyperlink', 'ListItem', 'DataItem', 'Button']],
  row: ['row|rows|line', ['DataItem', 'ListItem', 'TreeItem', 'Hyperlink']],
  message: ['message|messages|email|emails|mail|mails|chat|chats|conversation|conversations|notification|comment', ['ListItem', 'DataItem', 'Hyperlink', 'Button', 'TreeItem']],
  file: ['file|files|document|documents', ['ListItem', 'DataItem', 'TreeItem', 'Hyperlink', 'TabItem']],
  folder: ['folder|folders|directory', ['ListItem', 'TreeItem', 'DataItem', 'Hyperlink', 'Button']],
  slider: ['slider|seek bar|seekbar|progress bar|scrubber|timeline|volume bar', ['Slider', 'ProgressBar', 'ScrollBar', 'Spinner']],
  text: ['text|word|words|heading|title|label|sentence|paragraph|caption', ['Text', 'Hyperlink', 'Button', 'ListItem', 'Header', 'HeaderItem']],
  app: ['app|application|program|window', ['Button', 'ListItem', 'MenuItem']],
  thing: ['one|thing|element|object|spot', null]
};
const COLORS = 'red|orange|yellow|green|blue|purple|violet|pink|white|black|grey|gray|brown|cyan|teal|magenta|maroon';
const ORD = { first: 1, '1st': 1, top: 1, topmost: 1, initial: 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, forth: 4, '4th': 4, fifth: 5, '5th': 5, sixth: 6, '6th': 6, seventh: 7, '7th': 7, eighth: 8, '8th': 8, ninth: 9, '9th': 9, tenth: 10, '10th': 10, eleventh: 11, '11th': 11, twelfth: 12, '12th': 12, thirteenth: 13, '13th': 13, fourteenth: 14, '14th': 14, fifteenth: 15, '15th': 15, sixteenth: 16, '16th': 16, seventeenth: 17, '17th': 17, eighteenth: 18, '18th': 18, nineteenth: 19, '19th': 19, twentieth: 20, '20th': 20, last: -1, final: -1, bottom: -1, bottommost: -1, 'second last': -2, 'second to last': -2, 'second-last': -2, 'next to last': -2, 'third last': -3, 'third to last': -3 };

// ---- Where one thing is compared to another -----------------------------------------
const REL = {
  left: 'to the left of|on the left of|on the left side of|to the left side of|at the left of|left side of|left of|left to|just before|before', right: 'to the right of|on the right of|on the right side of|to the right side of|at the right of|right side of|right of|right to|just after|after',
  above: 'just above|right above|directly above|on top of|at the top of|above|over|up from', below: 'just below|right below|directly below|directly under|right under|just under|underneath|below|beneath|under|down from|at the bottom of',
  beside: 'right next to|just next to|next to|beside|besides|adjacent to|alongside|right beside|close to|near to|near', row: 'in the same row as|on the same row as|on the same line as|in the row with|on the row with|in the row of|on the row of|in the row for|on the row for|in front of|across from|opposite|against', of: 'that belongs to|belonging to|that has|with|for|of', in: 'inside of|inside|within|in|on|from|under the heading'
};

// ---- Other names -------------------------------------------------------------------
// Things people call by another name than the one on the button. Both ways are tried.
const SAME = [
  ['notification chevron', 'show hidden icons', 'hidden icons', 'hidden icons arrow', 'hidden icon arrow', 'system tray arrow', 'tray arrow'],
  ['sign in', 'log in', 'login', 'signin', 'log on'], ['sign out', 'log out', 'logout', 'signout', 'log off'], ['sign up', 'register', 'create account', 'signup', 'create an account'],
  ['full screen', 'fullscreen', 'enter full screen', 'enter fullscreen', 'view full screen', 'go full screen'], ['exit full screen', 'exit fullscreen', 'leave full screen', 'close full screen'],
  ['delete', 'remove', 'trash'], ['ok', 'okay', 'o k'], ['cancel', 'dismiss'], ['next', 'continue'], ['submit', 'send'], ['minimise', 'minimize'], ['maximise', 'maximize'], ['favourites', 'favorites'], ['favourite', 'favorite'], ['colour', 'color'], ['centre', 'center'],
  ['search', 'search box', 'search bar', 'search field', 'type here to search'], ['address bar', 'address and search bar', 'url bar', 'search or enter web address', 'search or type a url', 'omnibox'], ['play', 'resume'], ['skip ad', 'skip ads', 'skip add', 'skip'], ['skip intro', 'skip opening', 'skip credits intro'], ['next episode', 'play next episode', 'watch next episode'],
  ['message box', 'type a message', 'message', 'write a message', 'chat box', 'reply', 'compose message'], ['one x', '1x', '1 x', 'playback speed', 'speed'], ['back', 'go back'], ['home', 'home page', 'homepage'], ['settings', 'options', 'preferences'], ['photos', 'pictures'], ['this pc', 'my computer', 'computer'], ['recycle bin', 'trash', 'bin'], ['show more', 'see more', 'load more', 'more', 'view more', 'read more'], ['x', 'close']
];
const SITES = { youtube: 'https://www.youtube.com', gmail: 'https://mail.google.com', google: 'https://www.google.com', 'google maps': 'https://maps.google.com', maps: 'https://maps.google.com', 'google drive': 'https://drive.google.com', 'google docs': 'https://docs.google.com', 'google sheets': 'https://sheets.google.com', 'google slides': 'https://slides.google.com', 'google calendar': 'https://calendar.google.com', 'google meet': 'https://meet.google.com', 'google photos': 'https://photos.google.com', 'google translate': 'https://translate.google.com', 'google flights': 'https://www.google.com/travel/flights', 'google news': 'https://news.google.com', 'whatsapp web': 'https://web.whatsapp.com', netflix: 'https://www.netflix.com', 'prime video': 'https://www.primevideo.com', 'amazon prime': 'https://www.primevideo.com', hotstar: 'https://www.hotstar.com', 'jio hotstar': 'https://www.hotstar.com', 'disney plus': 'https://www.disneyplus.com', facebook: 'https://www.facebook.com', instagram: 'https://www.instagram.com', twitter: 'https://x.com', linkedin: 'https://www.linkedin.com', amazon: 'https://www.amazon.in', flipkart: 'https://www.flipkart.com', wikipedia: 'https://www.wikipedia.org', github: 'https://github.com', reddit: 'https://www.reddit.com', 'stack overflow': 'https://stackoverflow.com', chatgpt: 'https://chatgpt.com', 'chat gpt': 'https://chatgpt.com', claude: 'https://claude.ai', gemini: 'https://gemini.google.com', perplexity: 'https://www.perplexity.ai', spotify: 'https://open.spotify.com', crunchyroll: 'https://www.crunchyroll.com', 'youtube music': 'https://music.youtube.com', twitch: 'https://www.twitch.tv', pinterest: 'https://www.pinterest.com', quora: 'https://www.quora.com', outlook: 'https://outlook.live.com', notion: 'https://www.notion.so', canva: 'https://www.canva.com', figma: 'https://www.figma.com', swiggy: 'https://www.swiggy.com', zomato: 'https://www.zomato.com', irctc: 'https://www.irctc.co.in', 'make my trip': 'https://www.makemytrip.com', cricbuzz: 'https://www.cricbuzz.com', leetcode: 'https://leetcode.com' };
const FOLDERS = { downloads: 'shell:Downloads', download: 'shell:Downloads', documents: 'shell:Personal', document: 'shell:Personal', desktop: 'shell:Desktop', pictures: 'shell:My Pictures', photos: 'shell:My Pictures', music: 'shell:My Music', videos: 'shell:My Video', 'recycle bin': 'shell:RecycleBinFolder', trash: 'shell:RecycleBinFolder', 'this pc': 'shell:MyComputerFolder', 'my computer': 'shell:MyComputerFolder', screenshots: 'shell:Screenshots' };

module.exports = { BEFORE, AFTER, V, KEYS, KEYS_TOO, MODS, LETTER, LETTER_SURE, LETTER_MAYBE, MARKS, KIND, COLORS, ORD, REL, SAME, SITES, FOLDERS };
