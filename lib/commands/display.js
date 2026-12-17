const screenshot = require('screenshot-desktop');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ps, psCs, jsonRows, input, requireWindows } = require('../win');
const { resolveHome, rel } = require('../util');

let recording = null;

module.exports = [
  {
    id: 'take_screenshot', tier: 1, keywords: ['screenshot', 'screen shot', 'capture screen', 'what is on my screen', "what's on my screen"],
    description: 'Capture the laptop screen as an image and send it to the phone. Also lets the assistant see the screen.',
    handler: async () => {
      const img = await screenshot({ format: 'jpg' });
      return { message: 'Screenshot taken.', image: img.toString('base64'), mime: 'image/jpeg' };
    }
  },
  {
    id: 'click_at', tier: 2,
    description: 'Manual fallback only: click at a point on the screen, given as fractions of width and height (0 to 1) read from a screenshot. Use only when no other command fits.',
    params: {
      x: { type: 'number', description: 'Horizontal position, 0 = left edge, 1 = right edge', required: true },
      y: { type: 'number', description: 'Vertical position, 0 = top edge, 1 = bottom edge', required: true },
      button: { type: 'string', description: '"left" (default), "right" or "double"', choices: ['left', 'right', 'double'] }
    },
    handler: async ({ x, y, button }) => {
      await input.ensureInput();
      await input.moveTo(x, y);
      if (button === 'right') input.rightClick();
      else if (button === 'double') input.doubleClick();
      else input.click();
      return { message: `Clicked at ${Math.round(x * 100)}%, ${Math.round(y * 100)}%.` };
    }
  },
  {
    id: 'scroll', tier: 1, keywords: ['scroll down', 'scroll up'],
    description: 'Scroll the window under the mouse pointer.',
    params: { direction: { type: 'string', description: '"up" or "down"', required: true, choices: ['up', 'down'] }, amount: { type: 'integer', description: 'Notches, default 5' } },
    handler: async ({ direction, amount }) => {
      const n = Math.max(1, Math.min(50, Number(amount) || 5));
      await input.ensureInput();
      input.scroll(direction === 'up' ? n : -n);
      return { message: `Scrolled ${direction === 'up' ? 'up' : 'down'}.` };
    }
  },
  {
    id: 'turn_off_display', tier: 2, keywords: ['turn off display', 'screen off', 'turn off screen', 'monitor off'],
    description: 'Turn the display off without sleeping. Moving the mouse turns it back on.',
    handler: async () => { input.monitorOff(); return { message: 'Display off.' }; }
  },
  {
    id: 'set_brightness', tier: 2, keywords: ['brightness'],
    description: 'Set built-in laptop screen brightness. External monitors are not supported.',
    params: { percent: { type: 'integer', description: 'Brightness from 0 to 100', required: true } },
    handler: async ({ percent }) => {
      const p = Math.max(0, Math.min(100, Math.round(Number(percent))));
      if (!Number.isFinite(p)) throw new Error('Give a brightness from 0 to 100.');
      await ps('(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1 | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=[byte]$env:ARG1}) | Out-Null', { ARG1: p });
      return { message: `Brightness set to ${p}%.` };
    }
  },
  {
    id: 'set_dark_mode', tier: 2, keywords: ['dark mode', 'light mode', 'dark theme', 'light theme'],
    description: 'Switch Windows apps and system theme to dark or light.',
    params: { dark: { type: 'boolean', description: 'true for dark, false for light', required: true } },
    handler: async ({ dark }) => {
      const v = dark === true || dark === 'true' ? 0 : 1;
      await ps(`$p='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'; Set-ItemProperty $p AppsUseLightTheme ${v}; Set-ItemProperty $p SystemUsesLightTheme ${v}`);
      return { message: v === 0 ? 'Dark mode on.' : 'Light mode on.' };
    }
  },
  {
    id: 'get_brightness', tier: 1, keywords: ['how bright', 'current brightness'],
    description: 'Current built-in screen brightness.',
    handler: async () => {
      const v = Number(await ps('(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness'));
      return { message: `Brightness ${v}%.`, percent: v };
    }
  },
  {
    id: 'get_display_info', tier: 1, keywords: ['resolution', 'monitors', 'displays', 'screen size'],
    description: 'List connected displays with resolution and which is primary.',
    handler: async () => {
      const displays = jsonRows(await ps('Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [pscustomobject]@{ name = $_.DeviceName; width = $_.Bounds.Width; height = $_.Bounds.Height; x = $_.Bounds.X; y = $_.Bounds.Y; primary = $_.Primary } } | ConvertTo-Json -Compress'));
      const current = await psCs('window.cs', '[LaptopAgent.Win]::Resolution()');
      return {
        message: `Primary display ${current.replace('@', ' at ')} Hz.\n` + displays.map((d, i) => `Display ${i + 1}${d.primary ? ' (primary)' : ''}: ${d.width}x${d.height}`).join('\n'),
        displays, resolution: current
      };
    }
  },
  {
    id: 'list_resolutions', tier: 1, keywords: ['supported resolutions', 'available resolutions'],
    description: 'Resolutions the primary display supports.',
    handler: async () => {
      const list = (await psCs('window.cs', '[LaptopAgent.Win]::Resolutions()')).split(/\r?\n/).filter(Boolean);
      list.sort((a, b) => b.split('x')[0] * b.split('x')[1] - a.split('x')[0] * a.split('x')[1]);
      return { message: list.join(', '), resolutions: list };
    }
  },
  {
    id: 'set_resolution', tier: 2, keywords: ['change resolution', 'set resolution'],
    description: 'Change the primary display resolution. Use list_resolutions for valid values.',
    params: {
      width: { type: 'integer', required: true, min: 640, max: 7680, description: 'Width in pixels' },
      height: { type: 'integer', required: true, min: 480, max: 4320, description: 'Height in pixels' }
    },
    handler: async ({ width, height }) => {
      const code = Number(await psCs('window.cs', '[LaptopAgent.Win]::SetResolution([int]$env:ARG1, [int]$env:ARG2)', { ARG1: width, ARG2: height }));
      if (code < 0) throw new Error(`The display does not support ${width}x${height}.`);
      return { message: `Resolution set to ${width}x${height}${code === 1 ? ' (takes effect after a restart)' : ''}.` };
    }
  },
  {
    id: 'set_display_mode', tier: 2, keywords: ['extend display', 'duplicate display', 'mirror screen', 'second screen only', 'project'],
    description: 'Choose how multiple displays are used: extend, duplicate, laptop screen only, or second screen only.',
    params: { mode: { type: 'string', enum: ['extend', 'duplicate', 'pc_only', 'second_only'], required: true, description: 'Display arrangement' } },
    handler: async ({ mode }) => {
      const flag = { extend: '/extend', duplicate: '/clone', pc_only: '/internal', second_only: '/external' }[mode];
      await ps(`DisplaySwitch.exe ${flag}`);
      return { message: `Display mode: ${mode.replace('_', ' ')}.` };
    }
  },
  {
    id: 'set_wallpaper', tier: 2, keywords: ['wallpaper', 'background picture'],
    description: 'Set the desktop wallpaper to an image file inside the user folder.',
    params: { path: { type: 'string', required: true, description: 'Image path relative to the user folder, e.g. "Pictures/beach.jpg"' } },
    handler: async ({ path: p }) => {
      const full = resolveHome(p);
      if (!/\.(jpe?g|png|bmp|gif)$/i.test(full) || !fs.existsSync(full)) throw new Error('Give an existing .jpg, .png, .bmp or .gif file.');
      await psCs('window.cs', '[LaptopAgent.Win]::Wallpaper($env:ARG1)', { ARG1: full });
      return { message: `Wallpaper set to ${path.basename(full)}.` };
    }
  },
  {
    id: 'save_screenshot', tier: 2, keywords: ['save screenshot', 'screenshot to file'],
    description: 'Save a screenshot as a file in Pictures/Screenshots and return its path (for attaching or sending later).',
    handler: async () => {
      const dir = resolveHome('Pictures/Screenshots');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `Screenshot ${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.jpg`);
      fs.writeFileSync(file, await screenshot({ format: 'jpg' }));
      return { message: `Saved ${rel(file)}.`, path: rel(file) };
    }
  },
  {
    id: 'move_mouse', tier: 2,
    description: 'Move the mouse pointer to a point given as fractions of screen width and height (0 to 1), e.g. to hover.',
    params: {
      x: { type: 'number', required: true, min: 0, max: 1, description: '0 = left edge, 1 = right edge' },
      y: { type: 'number', required: true, min: 0, max: 1, description: '0 = top edge, 1 = bottom edge' }
    },
    handler: async ({ x, y }) => { await input.moveTo(x, y); return { message: 'Pointer moved.' }; }
  },
  {
    id: 'drag', tier: 2,
    description: 'Manual fallback: drag with the left button from one point to another (fractions 0 to 1 of the screen).',
    params: {
      from_x: { type: 'number', required: true, min: 0, max: 1, description: 'Start x' },
      from_y: { type: 'number', required: true, min: 0, max: 1, description: 'Start y' },
      to_x: { type: 'number', required: true, min: 0, max: 1, description: 'End x' },
      to_y: { type: 'number', required: true, min: 0, max: 1, description: 'End y' }
    },
    handler: async ({ from_x, from_y, to_x, to_y }) => {
      await input.moveTo(from_x, from_y);
      input.leftDown();
      for (let i = 1; i <= 10; i++) {
        await input.moveTo(from_x + ((to_x - from_x) * i) / 10, from_y + ((to_y - from_y) * i) / 10);
        await new Promise((r) => setTimeout(r, 20));
      }
      input.leftUp();
      return { message: 'Dragged.' };
    }
  },
  {
    id: 'start_screen_recording', tier: 2, keywords: ['record screen', 'start recording', 'screen recording'],
    description: 'Record the screen to an MP4 in Videos (needs ffmpeg installed). Stops after max_minutes or with stop_screen_recording.',
    params: { max_minutes: { type: 'integer', min: 1, max: 120, description: 'Safety limit, default 10' } },
    handler: async ({ max_minutes = 10 }) => {
      requireWindows();
      if (recording) throw new Error('Already recording.');
      const dir = resolveHome('Videos');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `Recording ${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.mp4`);
      const proc = spawn('ffmpeg', ['-y', '-f', 'gdigrab', '-framerate', '15', '-i', 'desktop', '-t', String(max_minutes * 60),
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
      await new Promise((resolve, reject) => {
        proc.once('error', () => reject(new Error('ffmpeg is not installed. Install it with: winget install ffmpeg')));
        setTimeout(resolve, 800);
      });
      recording = { proc, file };
      proc.on('exit', () => { if (recording?.proc === proc) recording = null; });
      return { message: `Recording to ${rel(file)}.`, path: rel(file) };
    }
  },
  {
    id: 'stop_screen_recording', tier: 2, keywords: ['stop recording'],
    description: 'Stop the screen recording and return the video path.',
    handler: async () => {
      if (!recording) throw new Error('No recording is running.');
      const { proc, file } = recording;
      recording = null;
      await new Promise((resolve) => { proc.once('exit', resolve); proc.stdin.write('q'); setTimeout(() => { proc.kill(); resolve(); }, 10000); });
      return { message: `Saved ${rel(file)}.`, path: rel(file) };
    }
  },
  {
    // Output format is a contract with the screen agent (lib/harness): first line
    // "Window: <title>", then one line per element: <indent>Type 'name' = 'value' @x,y
    id: 'read_screen_text', tier: 1, keywords: ['read screen', 'what does the window say', 'read window'],
    description: 'Read the front window as text: its buttons, fields, links and labels (UI Automation), each with its centre as x,y screen fractions usable by click_at. Cheaper and more exact than a screenshot.',
    params: { max_items: { type: 'integer', min: 20, max: 1000, description: 'Most elements to return, default 250' } },
    handler: async ({ max_items = 250 }) => {
      const out = await psCs('window.cs', `[LaptopAgent.Win]::DpiAware()
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$root = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr][LaptopAgent.Win]::Foreground())
$tw = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$max = [int]$env:ARG1
$out = New-Object System.Collections.Generic.List[string]
$out.Add("Window: $($root.Current.Name)")
function Walk($el, $d) {
  if ($out.Count -ge $max -or $d -gt 14) { return }
  $c = $el.Current
  $val = ''
  try { $val = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}
  if (($c.Name -or $val) -and -not $c.IsOffscreen) {
    $type = $c.ControlType.ProgrammaticName -replace '^ControlType\\.', ''
    $r = $c.BoundingRectangle
    $pos = if (-not $r.IsEmpty -and $r.Width -gt 0) { ' @' + [math]::Round(($r.X + $r.Width / 2 - $b.X) / $b.Width, 3) + ',' + [math]::Round(($r.Y + $r.Height / 2 - $b.Y) / $b.Height, 3) } else { '' }
    $name = "$($c.Name)"; if ($name.Length -gt 120) { $name = $name.Substring(0, 120) + '...' }
    if ($val.Length -gt 200) { $val = $val.Substring(0, 200) + '...' }
    $out.Add(('  ' * $d) + "$type '$name'" + $(if ($val -and $val -ne $c.Name) { " = '$val'" } else { '' }) + $pos)
  }
  $ch = $tw.GetFirstChild($el)
  while ($ch -ne $null -and $out.Count -lt $max) { Walk $ch ($d + 1); $ch = $tw.GetNextSibling($ch) }
}
Walk $root 0
$out -join "\`n"`, { ARG1: max_items }, 45000);
      return { message: out || 'The front window exposes no readable controls.', text: out };
    }
  }
];
