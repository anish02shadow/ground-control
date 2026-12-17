const { spawn } = require('child_process');
const { ps, requireWindows } = require('../win');
const { exec, parseWhen } = require('../util');
const si = require('systeminformation');

const powercfg = (...args) => exec('powercfg.exe', args);
const PLANS = { balanced: 'SCHEME_BALANCED', performance: 'SCHEME_MIN', power_saver: 'SCHEME_MAX' };
const when = {
  minutes: { type: 'number', description: 'Minutes from now', min: 1, max: 10080 },
  at: { type: 'string', description: 'Clock time instead of minutes, e.g. "23:30" or "11pm"' }
};
const timeoutParams = {
  minutes: { type: 'integer', description: 'Minutes; 0 means never', required: true, min: 0, max: 600 },
  power: { type: 'string', enum: ['plugged_in', 'battery', 'both'], description: 'Which power source the setting applies to. Default both.' }
};
async function setTimeoutSetting(kind, { minutes, power = 'both' }) {
  if (power !== 'battery') await powercfg('/change', `${kind}-timeout-ac`, String(minutes));
  if (power !== 'plugged_in') await powercfg('/change', `${kind}-timeout-dc`, String(minutes));
  return `${minutes ? minutes + ' minutes' : 'never'}${power === 'both' ? '' : ' on ' + power.replace('_', ' ')}`;
}

// Nothing on the phone can wake the laptop: a web page can't send a
// Wake-on-LAN packet, and there is no relay. Said on every confirm card for
// commands that take the laptop out of reach.
const NO_WAKE = "Your phone can't wake the laptop. After this, only a key press or the power button at the laptop brings it back.";
const AFTER_RESTART = 'The phone can reconnect only after someone signs in at the laptop (or with the lock-screen service installed).';

// A child PowerShell holds the "system required" execution state until it
// exits, so killing it ends keep-awake.
let awake = null;

module.exports = [
  {
    id: 'lock_screen', tier: 2, keywords: ['lock'],
    description: 'Lock the Windows session (same as Win+L). Unlocking needs the PIN or password at the laptop or over Remote Desktop.',
    handler: async () => { await ps('rundll32.exe user32.dll,LockWorkStation'); return { message: 'Laptop locked.' }; }
  },
  {
    id: 'sleep', tier: 3, keywords: ['sleep', 'suspend'], warning: NO_WAKE, alternative: 'lock_and_screen_off',
    description: 'Put the laptop to sleep. The connection drops until someone wakes it at the laptop.',
    handler: async () => {
      setTimeout(() => ps('Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)').catch(() => {}), 1500);
      return { message: 'Going to sleep in a moment.' };
    }
  },
  {
    id: 'restart', tier: 3, keywords: ['restart', 'reboot'], warning: AFTER_RESTART,
    description: 'Restart the laptop after 30 seconds. Can be cancelled with cancel_shutdown.',
    handler: async () => { await ps('shutdown.exe /r /t 30'); return { message: 'Restarting in 30 seconds. Say "cancel shutdown" to stop it.' }; }
  },
  {
    id: 'shutdown', tier: 3, keywords: ['shutdown', 'shut down', 'power off', 'turn off laptop'], warning: NO_WAKE, alternative: 'lock_and_screen_off',
    description: 'Shut the laptop down after 30 seconds. Can be cancelled with cancel_shutdown.',
    handler: async () => { await ps('shutdown.exe /s /t 30'); return { message: 'Shutting down in 30 seconds. Say "cancel shutdown" to stop it.' }; }
  },
  {
    id: 'lock_and_screen_off', tier: 2, label: 'Lock and turn off screen', keywords: ['lock and screen off', 'go dark', 'power down screen'],
    description: 'Lock the laptop and turn its screen off. Unlike sleep or shut down, it stays reachable from the phone. Prefer this when the user wants to "turn off" the laptop for a while.',
    handler: async () => {
      await ps('rundll32.exe user32.dll,LockWorkStation');
      setTimeout(() => { try { require('../win').input.monitorOff(); } catch {} }, 1000);
      return { message: 'Locked with the screen off. The laptop is still reachable from your phone.' };
    }
  },
  {
    id: 'cancel_shutdown', tier: 2, keywords: ['cancel shutdown', 'cancel restart', 'abort shutdown'],
    description: 'Cancel a pending shutdown or restart.',
    handler: async () => { await ps('shutdown.exe /a'); return { message: 'Pending shutdown cancelled.' }; }
  },
  {
    id: 'sign_out', tier: 3, keywords: ['sign out', 'log out', 'logout', 'log off'], warning: AFTER_RESTART,
    description: 'Sign out of Windows. Unsaved work in open apps may be lost.',
    handler: async () => {
      setTimeout(() => ps('shutdown.exe /l').catch(() => {}), 1500);
      return { message: 'Signing out.' };
    }
  },
  {
    id: 'get_battery', tier: 1, keywords: ['battery', 'charging', 'charge', 'power status'],
    description: 'Check battery level and whether the laptop is plugged in.',
    handler: async () => {
      const b = await si.battery();
      if (!b.hasBattery) return { message: 'No battery found; this machine runs on mains power.' };
      return {
        message: `Battery ${b.percent}%, ${b.isCharging ? 'charging' : b.acConnected ? 'plugged in' : 'on battery'}.`,
        percent: b.percent, charging: b.isCharging, pluggedIn: b.acConnected
      };
    }
  },
  {
    id: 'hibernate', tier: 3, keywords: ['hibernate'], warning: NO_WAKE, alternative: 'lock_and_screen_off',
    description: 'Hibernate the laptop (saves everything to disk and powers off). The connection drops until it is turned on again.',
    handler: async () => {
      requireWindows();
      setTimeout(() => exec('shutdown.exe', ['/h']).catch(() => {}), 1500);
      return { message: 'Hibernating in a moment.' };
    }
  },
  {
    id: 'schedule_shutdown', tier: 3, keywords: ['shut down in', 'shutdown at', 'restart at', 'restart in', 'schedule shutdown'], warning: NO_WAKE,
    description: 'Shut down or restart the laptop later, after some minutes or at a clock time. Cancel with cancel_shutdown.',
    params: { ...when, action: { type: 'string', enum: ['shutdown', 'restart'], description: 'Default shutdown' } },
    handler: async ({ minutes, at, action = 'shutdown' }) => {
      const t = parseWhen({ minutes, at });
      const secs = Math.max(30, Math.round((t - Date.now()) / 1000));
      await exec('shutdown.exe', [action === 'restart' ? '/r' : '/s', '/t', String(secs)]);
      return { message: `${action === 'restart' ? 'Restart' : 'Shutdown'} scheduled for ${new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`, at: new Date(t).toISOString() };
    }
  },
  {
    id: 'keep_awake', tier: 2, keywords: ['keep awake', 'stay awake', "don't sleep", 'dont sleep', 'caffeine'],
    description: 'Stop the laptop from sleeping or turning off the screen for a while.',
    params: { minutes: { type: 'integer', description: 'How long, default 60', min: 1, max: 1440 } },
    handler: async ({ minutes = 60 }) => {
      requireWindows();
      if (awake) awake.kill();
      awake = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `Add-Type -Namespace LA -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; [LA.P]::SetThreadExecutionState(0x80000003) | Out-Null; Start-Sleep -Seconds ${minutes * 60}`],
        { windowsHide: true, stdio: 'ignore' });
      const proc = awake;
      proc.on('exit', () => { if (awake === proc) awake = null; });
      return { message: `Keeping the laptop awake for ${minutes} minutes.` };
    }
  },
  {
    id: 'stop_keep_awake', tier: 2, keywords: ['allow sleep', 'stop keep awake', 'stop keeping awake'],
    description: 'Let the laptop sleep normally again after keep_awake.',
    handler: async () => {
      if (!awake) return { message: 'Keep-awake was not on.' };
      awake.kill(); awake = null;
      return { message: 'The laptop can sleep normally again.' };
    }
  },
  {
    id: 'get_power_plan', tier: 1, keywords: ['power plan', 'power mode'],
    description: 'Show the active Windows power plan.',
    handler: async () => {
      const out = await powercfg('/getactivescheme');
      const name = (out.match(/\(([^)]+)\)/) || [])[1] || out;
      return { message: `Power plan: ${name}.`, plan: name };
    }
  },
  {
    id: 'set_power_plan', tier: 2, keywords: ['high performance', 'power saver mode', 'balanced mode'],
    description: 'Switch the Windows power plan. Many laptops only have Balanced.',
    params: { plan: { type: 'string', enum: Object.keys(PLANS), required: true, description: 'balanced, performance or power_saver' } },
    handler: async ({ plan }) => {
      try { await powercfg('/setactive', PLANS[plan]); }
      catch { throw new Error(`This laptop has no ${plan.replace('_', ' ')} plan. Only plans listed by "powercfg /list" can be used.`); }
      return { message: `Power plan set to ${plan.replace('_', ' ')}.` };
    }
  },
  {
    id: 'set_battery_saver', tier: 2, keywords: ['battery saver', 'energy saver'],
    description: 'Turn battery saver on (it starts whenever the laptop is on battery) or back to the default 20% threshold.',
    params: { on: { type: 'boolean', required: true, description: 'true to turn on, false for default' } },
    handler: async ({ on }) => {
      await powercfg('/setdcvalueindex', 'SCHEME_CURRENT', 'SUB_ENERGYSAVER', 'ESBATTTHRESHOLD', on ? '100' : '20');
      await powercfg('/setactive', 'SCHEME_CURRENT');
      return { message: on ? 'Battery saver on whenever unplugged.' : 'Battery saver back to starting at 20%.' };
    }
  },
  {
    id: 'set_sleep_timeout', tier: 2, keywords: ['sleep after', 'sleep timeout'],
    description: 'Set how many idle minutes before the laptop sleeps.',
    params: timeoutParams,
    handler: async (p) => ({ message: `Sleep after ${await setTimeoutSetting('standby', p)}.` })
  },
  {
    id: 'set_screen_timeout', tier: 2, keywords: ['screen timeout', 'turn off screen after'],
    description: 'Set how many idle minutes before the screen turns off.',
    params: timeoutParams,
    handler: async (p) => ({ message: `Screen turns off after ${await setTimeoutSetting('monitor', p)}.` })
  },
  {
    id: 'battery_health', tier: 1, keywords: ['battery health', 'battery capacity', 'battery wear'],
    description: 'Battery wear: design capacity versus current full-charge capacity, and charge cycles if known.',
    handler: async () => {
      const b = await si.battery();
      if (!b.hasBattery) return { message: 'No battery found.' };
      const health = b.designedCapacity ? Math.round((b.maxCapacity / b.designedCapacity) * 100) : null;
      return {
        message: [health !== null && `Battery health ${health}% (${b.maxCapacity} of ${b.designedCapacity} ${b.capacityUnit})`, b.cycleCount && `${b.cycleCount} cycles`].filter(Boolean).join(', ') || 'Windows does not report battery capacity on this laptop.',
        health, cycles: b.cycleCount || null
      };
    }
  }
];
