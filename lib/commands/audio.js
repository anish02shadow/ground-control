const { input, psCs, ps, WINRT } = require('../win');

const steps = { steps: { type: 'integer', description: 'How many steps (each is about 2%). Default 5.' } };
const repeat = async (key, n) => {
  const count = Math.max(1, Math.min(50, Number(n) || 5));
  for (let i = 0; i < count; i++) await input.pressKeys(key);
  return count;
};

const audio = (script, args) => psCs('audio.cs', script, args);
const A = '[LaptopAgent.Audio]';
const appParam = { app: { type: 'string', required: true, description: 'App or process name, e.g. "spotify", "chrome", "zoom"' } };
// Sets $pids to the ids of every process whose name contains $env:ARG1.
const PIDS = `$q = $env:ARG1 -replace '\\.exe$',''
$pids = [int[]]@(Get-Process | Where-Object { $_.ProcessName -like "*$q*" } | ForEach-Object Id)
if (-not $pids.Count) { throw "No running app matches $q." }
`;

async function devices(mic) {
  const out = await audio(`${A}::Devices($${mic})`);
  return out.split(/\r?\n/).filter(Boolean).map((l) => { const [id, name, def] = l.split('\t'); return { id, name, default: def === '1' }; });
}

async function setDevice(mic, name) {
  const list = await devices(mic);
  const q = String(name).toLowerCase();
  const d = list.find((x) => x.name.toLowerCase() === q) || list.find((x) => x.name.toLowerCase().includes(q));
  if (!d) throw new Error(`No ${mic ? 'microphone' : 'output device'} matches "${name}". Available: ${list.map((x) => x.name).join('; ')}`);
  await audio(`${A}::SetDefault($env:ARG1)`, { ARG1: d.id });
  return d.name;
}

async function setApp(app, percent, mute) {
  const n = Number(await audio(`${PIDS}${A}::SetApp($pids, ${percent}, ${mute})`, { ARG1: app }));
  if (!n) throw new Error(`${app} is not playing audio right now.`);
}

module.exports = [
  { id: 'mute_toggle', tier: 2, keywords: ['mute', 'unmute'], description: 'Mute or unmute the laptop.',
    handler: async () => { await input.pressKeys('volumemute'); return { message: 'Toggled mute.' }; } },
  { id: 'volume_up', tier: 2, keywords: ['volume up', 'louder', 'turn it up', 'increase volume'], description: 'Raise the volume.', params: steps,
    handler: async ({ steps: n }) => ({ message: `Volume up ${(await repeat('volumeup', n)) * 2}%.` }) },
  { id: 'volume_down', tier: 2, keywords: ['volume down', 'quieter', 'turn it down', 'lower volume', 'decrease volume'], description: 'Lower the volume.', params: steps,
    handler: async ({ steps: n }) => ({ message: `Volume down ${(await repeat('volumedown', n)) * 2}%.` }) },
  { id: 'media_play_pause', tier: 1, keywords: ['play', 'pause', 'resume music', 'pause music'], description: 'Play or pause whatever media is playing.',
    handler: async () => { await input.pressKeys('mediaplaypause'); return { message: 'Play/pause sent.' }; } },
  { id: 'media_next', tier: 1, keywords: ['next track', 'next song', 'skip song', 'skip'], description: 'Skip to the next track.',
    handler: async () => { await input.pressKeys('medianext'); return { message: 'Next track.' }; } },
  { id: 'media_previous', tier: 1, keywords: ['previous track', 'previous song', 'last song', 'go back a song'], description: 'Go to the previous track.',
    handler: async () => { await input.pressKeys('mediaprev'); return { message: 'Previous track.' }; } },
  { id: 'media_stop', tier: 1, keywords: ['stop music', 'stop playback'], description: 'Stop media playback.',
    handler: async () => { await input.pressKeys('mediastop'); return { message: 'Stopped.' }; } },
  {
    id: 'get_volume', tier: 1, keywords: ['volume level', 'what is the volume', 'is it muted'],
    description: 'Current speaker volume, whether speakers are muted and whether the microphone is muted.',
    handler: async () => {
      const [volume, muted, micMuted] = (await audio(`${A}::GetVolume($false); ${A}::GetMute($false); ${A}::GetMute($true)`)).split(/\r?\n/);
      return {
        message: `Volume ${volume}%${muted === 'True' ? ' (muted)' : ''}. Mic ${micMuted === 'True' ? 'muted' : 'on'}.`,
        volume: Number(volume), muted: muted === 'True', micMuted: micMuted === 'True'
      };
    }
  },
  {
    id: 'set_volume', tier: 2, keywords: ['set volume', 'volume to'],
    description: 'Set the speaker volume to an exact percentage.',
    params: { percent: { type: 'integer', required: true, min: 0, max: 100, description: 'Volume 0 to 100' } },
    handler: async ({ percent }) => { await audio(`${A}::SetVolume($false, [int]$env:ARG1)`, { ARG1: percent }); return { message: `Volume set to ${percent}%.` }; }
  },
  { id: 'mute', tier: 2, keywords: ['mute sound', 'mute speakers'], description: 'Mute the speakers (not a toggle).',
    handler: async () => { await audio(`${A}::SetMute($false, $true)`); return { message: 'Muted.' }; } },
  { id: 'unmute', tier: 2, keywords: ['unmute sound', 'unmute speakers'], description: 'Unmute the speakers (not a toggle).',
    handler: async () => { await audio(`${A}::SetMute($false, $false)`); return { message: 'Unmuted.' }; } },
  { id: 'mute_mic', tier: 2, keywords: ['mute mic', 'mute microphone', 'mic off'], description: 'Mute the default microphone for all apps.',
    handler: async () => { await audio(`${A}::SetMute($true, $true)`); return { message: 'Microphone muted.' }; } },
  { id: 'unmute_mic', tier: 2, keywords: ['unmute mic', 'unmute microphone', 'mic on'], description: 'Unmute the default microphone.',
    handler: async () => { await audio(`${A}::SetMute($true, $false)`); return { message: 'Microphone unmuted.' }; } },
  {
    id: 'set_mic_volume', tier: 2, keywords: ['mic volume', 'microphone level'],
    description: 'Set the default microphone input level.',
    params: { percent: { type: 'integer', required: true, min: 0, max: 100, description: 'Level 0 to 100' } },
    handler: async ({ percent }) => { await audio(`${A}::SetVolume($true, [int]$env:ARG1)`, { ARG1: percent }); return { message: `Microphone level set to ${percent}%.` }; }
  },
  {
    id: 'list_audio_devices', tier: 1, keywords: ['audio devices', 'output devices', 'list speakers'],
    description: 'List speakers/headphones and microphones, marking the current defaults with *.',
    handler: async () => {
      const [outputs, inputs] = await Promise.all([devices(false), devices(true)]);
      const fmt = (l) => l.map((d) => `${d.default ? '* ' : '  '}${d.name}`).join('\n') || '  none';
      return { message: `Outputs:\n${fmt(outputs)}\nMicrophones:\n${fmt(inputs)}`, outputs, inputs };
    }
  },
  {
    id: 'set_audio_output', tier: 2, keywords: ['switch to headphones', 'switch to speakers', 'audio output'],
    description: 'Make a speaker or headphone device the default output, matched by part of its name (see list_audio_devices).',
    params: { name: { type: 'string', required: true, description: 'Part of the device name, e.g. "headphones", "Realtek"' } },
    handler: async ({ name }) => ({ message: `Output switched to ${await setDevice(false, name)}.` })
  },
  {
    id: 'set_audio_input', tier: 2, keywords: ['switch microphone', 'audio input'],
    description: 'Make a microphone the default input, matched by part of its name (see list_audio_devices).',
    params: { name: { type: 'string', required: true, description: 'Part of the microphone name' } },
    handler: async ({ name }) => ({ message: `Microphone switched to ${await setDevice(true, name)}.` })
  },
  {
    id: 'list_app_volumes', tier: 1, keywords: ['app volumes', 'volume mixer'],
    description: 'List apps that have audio sessions, with their volume and mute state.',
    handler: async () => {
      const out = await audio(`${A}::Sessions() | ForEach-Object { $f = $_ -split "\`t"; $n = (Get-Process -Id $f[0] -ErrorAction SilentlyContinue).ProcessName; "$n\`t$($f[1])\`t$($f[2])" }`);
      const apps = out.split(/\r?\n/).filter(Boolean).map((l) => { const [app, v, m] = l.split('\t'); return { app, volume: Number(v), muted: m === '1' }; });
      return { message: apps.map((a) => `${a.app}: ${a.volume}%${a.muted ? ' muted' : ''}`).join('\n') || 'No apps are using audio.', apps };
    }
  },
  {
    id: 'set_app_volume', tier: 2, keywords: ['app volume'],
    description: 'Set the volume of one app (volume mixer), e.g. make Spotify quieter without changing anything else.',
    params: { ...appParam, percent: { type: 'integer', required: true, min: 0, max: 100, description: 'Volume 0 to 100' } },
    handler: async ({ app, percent }) => { await setApp(app, percent, -1); return { message: `${app} volume set to ${percent}%.` }; }
  },
  {
    id: 'mute_app', tier: 2, keywords: ['mute app'],
    description: 'Mute or unmute just one app.',
    params: { ...appParam, muted: { type: 'boolean', description: 'true to mute (default), false to unmute' } },
    handler: async ({ app, muted = true }) => { await setApp(app, -1, muted ? 1 : 0); return { message: `${app} ${muted ? 'muted' : 'unmuted'}.` }; }
  },
  {
    id: 'now_playing', tier: 1, keywords: ['now playing', 'what song', "what's playing", 'what is playing'],
    description: 'What media is playing right now (title, artist, app), from Windows media controls.',
    handler: async () => {
      const out = await ps(`${WINRT}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$s = $mgr.GetCurrentSession()
if ($s) {
  $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  [pscustomobject]@{ title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; app = $s.SourceAppUserModelId; status = "$($s.GetPlaybackInfo().PlaybackStatus)" } | ConvertTo-Json -Compress
}`);
      if (!out) return { message: 'Nothing is playing.' };
      const m = JSON.parse(out);
      return { message: `${m.status}: ${m.title}${m.artist ? ' by ' + m.artist : ''} (${String(m.app).replace(/\.exe$|!.*$/i, '')})`, ...m };
    }
  }
];
