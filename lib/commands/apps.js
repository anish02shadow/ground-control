const { ps, psCs, jsonRows } = require('../win');
const { exec } = require('../util');

// Names people say that differ from the Start menu name.
// (Both are tried: the alias for the Start menu, the spoken name for code.exe.)
const APP_ALIASES = { 'vs code': 'Visual Studio Code', vscode: 'Visual Studio Code', code: 'Visual Studio Code', explorer: 'File Explorer', cmd: 'Command Prompt', 'command prompt': 'cmd' };

const nameParam = (what) => ({ name: { type: 'string', description: what, required: true } });
const win = (script, args) => psCs('window.cs', script, args);

// Sets $w to the first windowed process matching $env:ARG1 by name or title.
const FIND = `$q = $env:ARG1 -replace '\\.exe$',''
$w = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$q*" -or $_.MainWindowTitle -like "*$q*") } | Select-Object -First 1
if (-not $w) { throw "No open window matches $q." }
`;

// [x, y, width, height] as fractions of the primary screen's work area.
const REGIONS = {
  left_half: [0, 0, 0.5, 1], right_half: [0.5, 0, 0.5, 1], top_half: [0, 0, 1, 0.5], bottom_half: [0, 0.5, 1, 0.5],
  top_left: [0, 0, 0.5, 0.5], top_right: [0.5, 0, 0.5, 0.5], bottom_left: [0, 0.5, 0.5, 0.5], bottom_right: [0.5, 0.5, 0.5, 0.5],
  center: [0.15, 0.1, 0.7, 0.8], full: [0, 0, 1, 1]
};

// page name -> ms-settings: URI
const SETTINGS = {
  display: 'display', night_light: 'nightlight', sound: 'sound', notifications: 'notifications', focus: 'quiethours',
  power: 'powersleep', battery: 'batterysaver', storage: 'storagesense', bluetooth: 'bluetooth', printers: 'printers',
  mouse: 'mousetouchpad', touchpad: 'devices-touchpad', wifi: 'network-wifi', vpn: 'network-vpn', proxy: 'network-proxy',
  mobile_hotspot: 'network-mobilehotspot', airplane_mode: 'network-airplanemode', personalization: 'personalization',
  background: 'personalization-background', colors: 'colors', lock_screen: 'lockscreen', themes: 'themes',
  installed_apps: 'appsfeatures', default_apps: 'defaultapps', startup_apps: 'startupapps', accounts: 'yourinfo',
  sign_in_options: 'signinoptions', date_time: 'dateandtime', language: 'regionlanguage', keyboard: 'keyboard',
  windows_update: 'windowsupdate', privacy: 'privacy', camera_privacy: 'privacy-webcam', microphone_privacy: 'privacy-microphone',
  location_privacy: 'privacy-location', windows_security: 'windowsdefender', recovery: 'recovery', about: 'about',
  multitasking: 'multitasking', accessibility: 'easeofaccess', clipboard: 'clipboard', gaming: 'gaming-gamebar'
};

// Builds $list of startup entries: name, scope (user/machine), approvedKey, enabled, command.
const STARTUP = `$list = @()
foreach ($s in @(@{ h = 'HKCU:'; scope = 'user' }, @{ h = 'HKLM:'; scope = 'machine' })) {
  $k = "$($s.h)\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
  $ap = Get-ItemProperty "$($s.h)\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run" -ErrorAction SilentlyContinue
  if (Test-Path $k) {
    foreach ($p in (Get-ItemProperty $k).PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' }) {
      $a = $ap.($p.Name)
      $list += [pscustomobject]@{ name = $p.Name; scope = $s.scope; approvedKey = 'Run'; enabled = -not ($a -and ($a[0] % 2 -eq 1)); command = "$($p.Value)" }
    }
  }
}
$ap = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder' -ErrorAction SilentlyContinue
foreach ($f in Get-ChildItem ([Environment]::GetFolderPath('Startup')) -File -ErrorAction SilentlyContinue | Where-Object Name -ne 'desktop.ini') {
  $a = $ap.($f.Name)
  $list += [pscustomobject]@{ name = $f.Name; scope = 'user'; approvedKey = 'StartupFolder'; enabled = -not ($a -and ($a[0] % 2 -eq 1)); command = $f.FullName }
}
`;

// winget prints spinners and progress bars; keep only readable lines.
async function winget(args, timeout) {
  const out = await exec('winget', [...args, '--disable-interactivity'], { timeout }).catch((e) => {
    if (e.code === 'ENOENT') throw new Error('winget is not available. Install "App Installer" from the Microsoft Store.');
    throw e;
  });
  return cleanWinget(out);
}
const cleanWinget = (s) => String(s).split(/\r?\n/).map((l) => l.replace(/[^\x20-\x7e -￿]/g, '').replace(/^.*\r/, '').trimEnd())
  .filter((l) => l.trim() && !/^[\s\-\\|/]+$/.test(l) && !/[█▒]/.test(l)).join('\n');

module.exports = [
  {
    id: 'open_app', tier: 2, keywords: ['open', 'launch', 'start'],
    description: 'Open an installed application by name, e.g. "Chrome", "Spotify", "Notepad", "VS Code", "Calculator". Works for Microsoft Store apps too.',
    params: nameParam('Application name as the person said it'),
    handler: async ({ name }) => {
      if (!name) throw new Error('Tell me which app to open.');
      // Start menu apps first (exact, then partial, then every word), then
      // programs on PATH or in App Paths. Nothing found is an error, so the
      // planner hears "not installed" instead of a false "Opened".
      const said = String(name).trim();
      const out = await ps(`
        $ErrorActionPreference = 'Stop'
        $names = @($env:ARG2, $env:ARG1) | Where-Object { $_ } | Select-Object -Unique
        $all = @(Get-StartApps)
        foreach ($q in $names) {
          $app = $all | Where-Object { $_.Name -eq $q } | Select-Object -First 1
          if (-not $app) { $app = $all | Where-Object { $_.Name -like "*$q*" } | Sort-Object { $_.Name.Length } | Select-Object -First 1 }
          if (-not $app) {
            $words = @($q -split '\\s+' | Where-Object { $_.Length -gt 1 })
            if ($words.Count) { $app = $all | Where-Object { $n = $_.Name; @($words | Where-Object { $n -notlike "*$_*" }).Count -eq 0 } | Sort-Object { $_.Name.Length } | Select-Object -First 1 }
          }
          if ($app) { Start-Process ("shell:AppsFolder\\" + $app.AppID); Write-Output $app.Name; exit 0 }
        }
        foreach ($q in @($env:ARG1, $env:ARG2) | Where-Object { $_ }) {
          $exe = if ($q -like '*.exe') { $q } else { "$q.exe" }
          $cmd = Get-Command $exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
          $reg = @('HKCU:', 'HKLM:') | ForEach-Object { "$_\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
          if ($cmd) { Start-Process -FilePath $cmd.Source; Write-Output $q; exit 0 }
          if ($reg) { Start-Process -FilePath $exe; Write-Output $q; exit 0 }
          if ((Test-Path -LiteralPath $q) -or $q -match '^[a-z][a-z0-9+.-]+:') { Start-Process -FilePath $q; Write-Output $q; exit 0 }
        }
        Write-Output '__none__'`, { ARG1: said, ARG2: APP_ALIASES[said.toLowerCase()] || '' });
      if (out === '__none__') throw new Error(`No app called "${name}" is installed on this laptop. If it's a website, playlist or file, open that instead.`);
      return { message: `Opened ${out || name}.`, app: out || name };
    }
  },
  {
    id: 'close_app', tier: 2, keywords: ['close', 'quit', 'exit'],
    description: 'Close an application gracefully by name (it can still ask to save). Matches process name or window title.',
    params: nameParam('Application name'),
    handler: async ({ name }) => {
      if (!name) throw new Error('Tell me which app to close.');
      const out = await ps(`
        $q = $env:ARG1 -replace '\\.exe$',''
        $p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$q*" -or $_.MainWindowTitle -like "*$q*") }
        $n = 0; foreach ($x in $p) { if ($x.CloseMainWindow()) { $n++ } }
        Write-Output $n`, { ARG1: name });
      const n = Number(out) || 0;
      if (!n) throw new Error(`No open window matched "${name}".`);
      return { message: `Asked ${n} window${n > 1 ? 's' : ''} of ${name} to close.` };
    }
  },
  {
    id: 'force_quit_app', tier: 3, keywords: ['force quit', 'force close', 'kill'],
    description: 'Force-quit a frozen application by process name. Unsaved work is lost.',
    params: nameParam('Process or app name'),
    handler: async ({ name }) => {
      if (!name) throw new Error('Tell me which app to force-quit.');
      const out = await ps(`
        $q = $env:ARG1 -replace '\\.exe$',''
        $p = Get-Process | Where-Object { $_.ProcessName -like "*$q*" }
        $p | Stop-Process -Force; Write-Output ($p | Measure-Object).Count`, { ARG1: name });
      const n = Number(out) || 0;
      if (!n) throw new Error(`No process matched "${name}".`);
      return { message: `Force-quit ${n} process${n > 1 ? 'es' : ''} matching ${name}.` };
    }
  },
  {
    id: 'list_open_windows', tier: 1, keywords: ["what's open", 'what is open', 'open windows', 'open apps', 'running apps'],
    description: 'List apps with open windows right now.',
    handler: async () => {
      const out = await ps(`Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object ProcessName, MainWindowTitle | ConvertTo-Json -Compress`);
      let rows = []; try { rows = [].concat(JSON.parse(out || '[]')); } catch {}
      return {
        message: rows.length ? rows.map((r) => `${r.ProcessName}: ${r.MainWindowTitle}`).join('\n') : 'No windows are open.',
        windows: rows
      };
    }
  },
  {
    id: 'open_url', tier: 2, keywords: ['go to', 'open website', 'open site'],
    description: 'Open a web address in the default browser.',
    params: { url: { type: 'string', description: 'Full URL or domain, e.g. youtube.com', required: true } },
    handler: async ({ url }) => {
      let u = String(url || '').trim();
      if (!u) throw new Error('Tell me which website to open.');
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      if (!/^https?:\/\/[^\s]+$/i.test(u)) throw new Error('That does not look like a web address.');
      await ps('Start-Process $env:ARG1', { ARG1: u });
      return { message: `Opened ${u}.` };
    }
  },
  {
    id: 'search_web', tier: 2, keywords: ['google', 'search for', 'look up', 'search the web'],
    description: 'Search the web in the default browser.',
    params: { query: { type: 'string', description: 'What to search for', required: true } },
    handler: async ({ query }) => {
      if (!query) throw new Error('Tell me what to search for.');
      await ps('Start-Process $env:ARG1', { ARG1: 'https://www.google.com/search?q=' + encodeURIComponent(query) });
      return { message: `Searching for "${query}".` };
    }
  },
  {
    id: 'search_youtube', tier: 2, keywords: ['youtube', 'play on youtube'],
    description: 'Search YouTube in the default browser.',
    params: { query: { type: 'string', description: 'What to search for', required: true } },
    handler: async ({ query }) => {
      if (!query) throw new Error('Tell me what to look for on YouTube.');
      await ps('Start-Process $env:ARG1', { ARG1: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query) });
      return { message: `Searching YouTube for "${query}".` };
    }
  },
  {
    id: 'focus_window', tier: 2, keywords: ['switch to', 'bring up', 'focus'],
    description: 'Bring an open app window to the front, matched by app name or window title, e.g. "chrome", "Excel", "budget.xlsx".',
    params: nameParam('App name or part of the window title'),
    handler: async ({ name }) => {
      const title = await win(`${FIND}[LaptopAgent.Win]::Focus($w.MainWindowHandle.ToInt64()); $w.MainWindowTitle`, { ARG1: name });
      return { message: `Switched to ${title}.`, title };
    }
  },
  {
    id: 'set_window_state', tier: 2, keywords: ['minimize', 'maximize', 'restore window'],
    description: 'Minimise, maximise or restore a specific app window by name.',
    params: { ...nameParam('App name or part of the window title'), state: { type: 'string', enum: ['minimize', 'maximize', 'restore'], required: true, description: 'What to do' } },
    handler: async ({ name, state }) => {
      const cmd = { minimize: 6, maximize: 3, restore: 9 }[state];
      const title = await win(`${FIND}[LaptopAgent.Win]::Show($w.MainWindowHandle.ToInt64(), ${cmd}); $w.MainWindowTitle`, { ARG1: name });
      return { message: `${state[0].toUpperCase() + state.slice(1)}d ${title}.` };
    }
  },
  {
    id: 'place_window', tier: 2, keywords: ['arrange window', 'put window', 'side by side'],
    description: 'Move and resize an app window to a region of the primary screen, e.g. Chrome on the left half and VS Code on the right half.',
    params: {
      ...nameParam('App name or part of the window title'),
      position: { type: 'string', enum: Object.keys(REGIONS), required: true, description: 'Screen region' }
    },
    handler: async ({ name, position }) => {
      const [x, y, w, h] = REGIONS[position];
      const title = await win(`${FIND}Add-Type -AssemblyName System.Windows.Forms; $a = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        [LaptopAgent.Win]::Move($w.MainWindowHandle.ToInt64(), $a.X + [int]($a.Width * ${x}), $a.Y + [int]($a.Height * ${y}), [int]($a.Width * ${w}), [int]($a.Height * ${h})); $w.MainWindowTitle`, { ARG1: name });
      return { message: `Moved ${title} to the ${position.replace('_', ' ')}.` };
    }
  },
  {
    id: 'get_active_window', tier: 1, keywords: ['active window', 'what am i looking at', 'current window'],
    description: 'The app and title of the window currently in front.',
    handler: async () => {
      const out = await win('$r = [LaptopAgent.Win]::Active() -split "`t", 2; $p = Get-Process -Id $r[0] -ErrorAction SilentlyContinue; "$($p.ProcessName)`t$($r[1])"');
      const [app, title] = out.split('\t');
      return { message: `${app}: ${title}`, app, title };
    }
  },
  {
    id: 'list_installed_apps', tier: 1, keywords: ['installed apps', 'what apps do i have', 'is installed'],
    description: 'List installed apps from the Start menu, optionally filtered by name.',
    params: { filter: { type: 'string', description: 'Only names containing this text' } },
    handler: async ({ filter }) => {
      const names = (await ps('Get-StartApps | Where-Object { -not $env:ARG1 -or $_.Name -like "*$env:ARG1*" } | Sort-Object Name | ForEach-Object Name', { ARG1: filter || '' })).split(/\r?\n/).filter(Boolean);
      return { message: names.length ? `${names.length} apps:\n${names.slice(0, 80).join('\n')}` : 'No matching apps.', apps: names };
    }
  },
  {
    id: 'search_app_catalog', tier: 1, keywords: ['find app to install', 'winget search'],
    description: 'Search the winget catalog for apps that can be installed. Returns package ids for install_app.',
    params: { query: { type: 'string', required: true, description: 'App name, e.g. "vlc"' } },
    handler: async ({ query }) => {
      const out = await winget(['search', query, '--accept-source-agreements'], 60000);
      return { message: out.split('\n').slice(0, 15).join('\n') || 'No matches.' };
    }
  },
  {
    id: 'install_app', tier: 3, keywords: ['install'],
    description: 'Install an app with winget by package id (preferred, from search_app_catalog) or exact name.',
    params: { id: { type: 'string', required: true, description: 'Package id like "VideoLAN.VLC" or the exact app name' } },
    handler: async ({ id }) => {
      const out = await winget(['install', '--exact', ...(/^[\w-]+\.[\w.-]+$/.test(id) ? ['--id', id] : ['--name', id]), '--silent', '--accept-package-agreements', '--accept-source-agreements'], 15 * 60000);
      return { message: out.split('\n').slice(-3).join('\n') };
    }
  },
  {
    id: 'uninstall_app', tier: 3, keywords: ['uninstall', 'remove app'],
    description: 'Uninstall an app with winget by package id or exact name.',
    params: { id: { type: 'string', required: true, description: 'Package id or exact app name' } },
    handler: async ({ id }) => {
      const out = await winget(['uninstall', '--exact', ...(/^[\w-]+\.[\w.-]+$/.test(id) ? ['--id', id] : ['--name', id]), '--silent', '--accept-source-agreements'], 10 * 60000);
      return { message: out.split('\n').slice(-3).join('\n') };
    }
  },
  {
    id: 'list_app_updates', tier: 1, keywords: ['app updates', 'outdated apps'],
    description: 'List installed apps that have updates available (winget).',
    handler: async () => {
      const out = await winget(['upgrade', '--accept-source-agreements'], 120000).catch((e) => e.stdout || e.message);
      return { message: out.split('\n').slice(0, 40).join('\n') };
    }
  },
  {
    id: 'update_app', tier: 3, keywords: ['update app', 'upgrade app'],
    description: 'Update one app with winget, or all apps when id is "all".',
    params: { id: { type: 'string', required: true, description: 'Package id from list_app_updates, or "all"' } },
    handler: async ({ id }) => {
      const target = id === 'all' ? ['--all'] : ['--exact', '--id', id];
      const out = await winget(['upgrade', ...target, '--silent', '--accept-package-agreements', '--accept-source-agreements'], 30 * 60000);
      return { message: out.split('\n').slice(-5).join('\n') };
    }
  },
  {
    id: 'list_startup_apps', tier: 1, keywords: ['startup apps', 'apps at startup', 'start with windows'],
    description: 'List apps that start when you sign in, and whether each is enabled.',
    handler: async () => {
      const apps = jsonRows(await ps(STARTUP + `$list | ConvertTo-Json -Compress`));
      return { message: apps.map((a) => `${a.enabled ? 'on ' : 'off'}  ${a.name}`).join('\n') || 'No startup apps.', apps };
    }
  },
  {
    id: 'set_startup_app', tier: 2, keywords: ['disable startup', 'enable startup'],
    description: 'Turn a startup app on or off for your account (same as the Startup tab in Task Manager).',
    params: { ...nameParam('Startup entry name from list_startup_apps'), enabled: { type: 'boolean', required: true, description: 'true to start with Windows, false to stop' } },
    handler: async ({ name, enabled }) => {
      const out = await ps(STARTUP + `
        $e = $list | Where-Object { $_.name -like "*$env:ARG1*" } | Select-Object -First 1
        if (-not $e) { throw "No startup app matches $env:ARG1." }
        if ($e.scope -ne 'user') { throw "$($e.name) is set for all users; change it in Task Manager as administrator." }
        $key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\' + $e.approvedKey
        if (-not (Test-Path $key)) { New-Item $key -Force | Out-Null }
        $b = New-Object byte[] 12; $b[0] = if ($env:ARG2 -eq 'true') { 2 } else { 3 }
        Set-ItemProperty -Path $key -Name $e.name -Value $b -Type Binary; $e.name`, { ARG1: name, ARG2: enabled });
      return { message: `${out} will ${enabled ? '' : 'no longer '}start with Windows.` };
    }
  },
  {
    id: 'open_settings_page', tier: 2, keywords: ['open settings for', 'settings page'],
    description: 'Open a specific Windows Settings page. Use for things with no direct command (night light, default apps, Bluetooth pairing, notifications).',
    params: { page: { type: 'string', enum: Object.keys(SETTINGS), required: true, description: 'Which settings page' } },
    handler: async ({ page }) => { await ps('Start-Process $env:ARG1', { ARG1: 'ms-settings:' + SETTINGS[page] }); return { message: `Opened ${page.replace(/_/g, ' ')} settings.` }; }
  },
  {
    id: 'list_processes', tier: 1, keywords: ['processes', 'running processes'],
    description: 'List running processes with PID and memory, biggest first, optionally filtered by name.',
    params: { filter: { type: 'string', description: 'Only names containing this text' }, limit: { type: 'integer', min: 1, max: 200, description: 'Default 25' } },
    handler: async ({ filter, limit = 25 }) => {
      const rows = jsonRows(await ps(`Get-Process | Where-Object { -not $env:ARG1 -or $_.ProcessName -like "*$env:ARG1*" } | Sort-Object WorkingSet64 -Descending | Select-Object -First ${limit} @{n='pid';e={$_.Id}}, @{n='name';e={$_.ProcessName}}, @{n='memoryMB';e={[int]($_.WorkingSet64/1MB)}}, @{n='title';e={$_.MainWindowTitle}} | ConvertTo-Json -Compress`, { ARG1: filter || '' }));
      return { message: rows.map((r) => `${r.pid}  ${r.name}  ${r.memoryMB} MB${r.title ? '  "' + r.title + '"' : ''}`).join('\n') || 'No matching processes.', processes: rows };
    }
  },
  {
    id: 'kill_process', tier: 3, keywords: ['kill process', 'end process'],
    description: 'Force-stop one process by PID (from list_processes). Unsaved work in it is lost.',
    params: { pid: { type: 'integer', required: true, min: 1, description: 'Process id' } },
    handler: async ({ pid }) => {
      if (pid === process.pid) throw new Error('That is the agent itself.');
      const name = await ps('$p = Get-Process -Id ([int]$env:ARG1) -ErrorAction Stop; $p | Stop-Process -Force; $p.ProcessName', { ARG1: pid });
      return { message: `Stopped ${name} (${pid}).` };
    }
  }
];
