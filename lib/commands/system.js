const si = require('systeminformation');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { ps, psCs, jsonRows } = require('../win');
const { HOME, exec, walk, human } = require('../util');

const gb = (n) => (n / 1e9).toFixed(1);

function uptimeText(s) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, `${m}m`].filter(Boolean).join(' ');
}

module.exports = [
  {
    id: 'system_summary', tier: 1, keywords: ['status', 'how is my laptop', 'system summary', 'health'],
    description: 'One-line health check: CPU, memory, disk, battery and uptime.',
    handler: async () => {
      const [load, mem, disks, bat] = await Promise.all([si.currentLoad(), si.mem(), si.fsSize(), si.battery()]);
      const sys = disks.find((d) => /^c:/i.test(d.mount)) || disks[0];
      const parts = [
        `CPU ${Math.round(load.currentLoad)}%`,
        `RAM ${gb(mem.active)}/${gb(mem.total)} GB`,
        sys && `Disk ${gb(sys.size - sys.used)} GB free`,
        bat.hasBattery && `Battery ${bat.percent}%${bat.isCharging ? ' charging' : ''}`,
        `Up ${uptimeText(os.uptime())}`
      ].filter(Boolean);
      return { message: parts.join(' · ') };
    }
  },
  {
    id: 'cpu_usage', tier: 1, keywords: ['cpu'],
    description: 'Current CPU load.',
    handler: async () => { const l = await si.currentLoad(); return { message: `CPU at ${Math.round(l.currentLoad)}%.` }; }
  },
  {
    id: 'memory_usage', tier: 1, keywords: ['memory', 'ram'],
    description: 'Current memory use.',
    handler: async () => { const m = await si.mem(); return { message: `Using ${gb(m.active)} of ${gb(m.total)} GB RAM.` }; }
  },
  {
    id: 'disk_space', tier: 1, keywords: ['disk', 'storage', 'space left'],
    description: 'Free space on each drive.',
    handler: async () => {
      const d = await si.fsSize();
      return { message: d.map((x) => `${x.mount} ${gb(x.size - x.used)} GB free of ${gb(x.size)} GB`).join('\n') };
    }
  },
  {
    id: 'top_processes', tier: 1, keywords: ['slow', 'eating my cpu', 'top processes', 'using memory', 'whats using'],
    description: 'The processes using the most CPU and memory right now.',
    handler: async () => {
      const p = await si.processes();
      const top = p.list.sort((a, b) => (b.cpu + b.mem) - (a.cpu + a.mem)).slice(0, 8);
      return { message: top.map((x) => `${x.name}: CPU ${x.cpu.toFixed(1)}%, RAM ${x.mem.toFixed(1)}%`).join('\n') };
    }
  },
  {
    id: 'uptime', tier: 1, keywords: ['uptime', 'last restart'],
    description: 'How long since the last restart.',
    handler: async () => ({ message: `Up for ${uptimeText(os.uptime())}.` })
  },
  {
    id: 'network_status', tier: 1, keywords: ['internet', 'online', 'wifi', 'wi-fi', 'network', 'ip address'],
    description: 'Wi-Fi name, local IP addresses and internet latency.',
    handler: async () => {
      const ips = Object.entries(os.networkInterfaces())
        .flatMap(([n, a]) => a.filter((x) => !x.internal && (x.family === 'IPv4' || (x.family === 'IPv6' && !x.address.startsWith('fe80')))).map((x) => `${n}: ${x.address}`));
      let ssid = '';
      try { ssid = (await ps('(netsh wlan show interfaces) -match "^\\s+SSID" | Select-Object -First 1')).split(':').slice(1).join(':').trim(); } catch {}
      let latency = null;
      try { latency = await si.inetLatency('1.1.1.1'); } catch {}
      return {
        message: [
          ssid && `Wi-Fi: ${ssid}`,
          latency ? `Internet: ${Math.round(latency)} ms to 1.1.1.1` : 'Internet: not reachable',
          ...ips
        ].filter(Boolean).join('\n')
      };
    }
  },
  {
    id: 'system_info', tier: 1, keywords: ['system info', 'specs', 'what laptop is this', 'windows version'],
    description: 'Laptop model, Windows version, CPU, GPU, RAM and disks.',
    handler: async () => {
      const [sys, osi, cpu, gfx, mem, disks] = await Promise.all([si.system(), si.osInfo(), si.cpu(), si.graphics().catch(() => ({ controllers: [] })), si.mem(), si.diskLayout().catch(() => [])]);
      const info = {
        model: `${sys.manufacturer} ${sys.model}`.trim(), os: `${osi.distro} ${osi.release} (build ${osi.build})`, hostname: osi.hostname,
        cpu: `${cpu.manufacturer} ${cpu.brand} (${cpu.physicalCores} cores)`, gpu: gfx.controllers.map((c) => c.model).filter(Boolean),
        ramGB: Number(gb(mem.total)), disks: disks.map((d) => `${d.name} ${gb(d.size)} GB ${d.type}`)
      };
      return { message: [info.model, info.os, info.cpu, info.gpu.length && 'GPU: ' + info.gpu.join(', '), `${info.ramGB} GB RAM`, ...info.disks].filter(Boolean).join('\n'), ...info };
    }
  },
  {
    id: 'temperatures', tier: 1, keywords: ['temperature', 'how hot', 'overheating', 'cpu temp'],
    description: 'CPU temperature if Windows exposes it (many laptops do not without admin rights).',
    handler: async () => {
      const t = await si.cpuTemperature();
      if (t.main == null) {
        const z = await ps('(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentTemperature').catch(() => '');
        if (!z) return { message: 'This laptop does not report temperatures to normal apps.' };
        const c = Math.round(Number(z) / 10 - 273.15);
        return { message: `Thermal zone ${c}°C.`, celsius: c };
      }
      return { message: `CPU ${Math.round(t.main)}°C${t.max ? `, hottest core ${Math.round(t.max)}°C` : ''}.`, celsius: t.main };
    }
  },
  {
    id: 'get_date_time', tier: 1, keywords: ['what time is it', 'date', 'time zone'],
    description: "The laptop's current date, time and time zone.",
    handler: async () => {
      const now = new Date();
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return { message: `${now.toLocaleString()} (${zone}).`, iso: now.toISOString(), timeZone: zone };
    }
  },
  {
    id: 'list_printers', tier: 1, keywords: ['printers', 'default printer'],
    description: 'List installed printers and which is the default.',
    handler: async () => {
      const rows = jsonRows(await ps('Get-CimInstance Win32_Printer | Select-Object Name, Default, @{n="Offline";e={$_.WorkOffline}} | ConvertTo-Json -Compress'));
      return { message: rows.map((r) => `${r.Default ? '* ' : '  '}${r.Name}${r.Offline ? ' (offline)' : ''}`).join('\n') || 'No printers.', printers: rows };
    }
  },
  {
    id: 'set_default_printer', tier: 2, keywords: ['set default printer'],
    description: 'Make a printer the default, matched by part of its name.',
    params: { name: { type: 'string', required: true, description: 'Part of the printer name' } },
    handler: async ({ name }) => {
      const out = await ps(`$p = Get-CimInstance Win32_Printer | Where-Object { $_.Name -like "*$env:ARG1*" } | Select-Object -First 1
        if (-not $p) { throw "No printer matches $env:ARG1." }
        Invoke-CimMethod -InputObject $p -MethodName SetDefaultPrinter | Out-Null; $p.Name`, { ARG1: name });
      return { message: `${out} is now the default printer.` };
    }
  },
  {
    id: 'print_queue', tier: 1, keywords: ['print queue', 'print jobs', 'is it printing'],
    description: 'Show documents waiting to print on every printer.',
    handler: async () => {
      const rows = jsonRows(await ps('Get-Printer | ForEach-Object { $n = $_.Name; Get-PrintJob -PrinterName $n -ErrorAction SilentlyContinue | Select-Object @{n="printer";e={$n}}, DocumentName, JobStatus, Id } | ConvertTo-Json -Compress'));
      return { message: rows.map((r) => `${r.printer}: ${r.DocumentName} (${r.JobStatus || 'queued'})`).join('\n') || 'Nothing is waiting to print.', jobs: rows };
    }
  },
  {
    id: 'clear_print_queue', tier: 2, keywords: ['cancel printing', 'clear print queue'],
    description: 'Cancel every document waiting to print.',
    handler: async () => {
      const n = await ps('$j = Get-Printer | ForEach-Object { Get-PrintJob -PrinterName $_.Name -ErrorAction SilentlyContinue }; $j | Remove-PrintJob -ErrorAction SilentlyContinue; @($j).Count');
      return { message: `Cancelled ${Number(n) || 0} print jobs.` };
    }
  },
  {
    id: 'windows_update_status', tier: 1, keywords: ['windows update', 'pending updates', 'updates available'],
    description: 'Check which Windows updates are available but not installed (can take a minute).',
    handler: async () => {
      const rows = jsonRows(await ps(`$s = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
        $r = $s.Search("IsInstalled=0 and IsHidden=0")
        @($r.Updates | ForEach-Object { [pscustomobject]@{ title = $_.Title; sizeMB = [int]($_.MaxDownloadSize / 1MB); reboot = $_.RebootRequired } }) | ConvertTo-Json -Compress`, {}, 180000));
      const reboot = await ps('Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired"').catch(() => 'False');
      return {
        message: (rows.length ? `${rows.length} updates available:\n${rows.map((r) => '- ' + r.title).join('\n')}` : 'Windows is up to date.') + (reboot === 'True' ? '\nA restart is needed to finish installing updates.' : ''),
        updates: rows, restartNeeded: reboot === 'True'
      };
    }
  },
  {
    id: 'install_windows_updates', tier: 2, keywords: ['install updates', 'update windows'],
    description: 'Open Windows Update and start checking for and downloading updates. Restarting is a separate step.',
    handler: async () => {
      await ps('Start-Process "ms-settings:windowsupdate-action"');
      await exec('UsoClient.exe', ['StartInteractiveScan']).catch(() => {});
      return { message: 'Windows Update is checking and will download updates. I will not restart without asking.' };
    }
  },
  {
    id: 'set_do_not_disturb', tier: 2, keywords: ['do not disturb', 'dnd', 'focus mode', 'silence notifications'],
    description: 'Turn notification banners off (do not disturb) or back on for this account.',
    params: { on: { type: 'boolean', required: true, description: 'true silences notifications, false allows them' } },
    handler: async ({ on }) => {
      // Earlier versions only wrote ToastEnabled, which applies after the next
      // sign-in, so the command said "on" while banners kept coming. Focus
      // Assist (alarms only) applies at once. Turning it off also clears the
      // old ToastEnabled=0 so banners are not left off for good.
      const out = await psCs('focus.cs', `$r = [LaptopAgent.Focus]::Set([int]$env:ARG1); Start-Sleep -Milliseconds 300; "$r $([LaptopAgent.Focus]::Get())"
        if ($env:ARG1 -eq '0') { $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications'; if (Test-Path $p) { Set-ItemProperty $p -Name ToastEnabled -Type DWord -Value 1 } }`, { ARG1: on ? 2 : 0 });
      const [code, now] = out.trim().split(/\s+/).map(Number);
      if (code !== 0 || now !== (on ? 2 : 0)) throw new Error(`Windows did not change Focus Assist (code ${code}). Turn it ${on ? 'on' : 'off'} from the Action Center instead.`);
      return { message: on ? 'Do not disturb on: Focus Assist is set to alarms only.' : 'Do not disturb off: notifications are back on.' };
    }
  },
  {
    id: 'clear_temp_files', tier: 3, keywords: ['clear temp', 'temp files', 'clean up disk'],
    description: 'Delete temporary files in your temp folder that are over a day old (files in use are skipped).',
    handler: async () => {
      const dir = os.tmpdir();
      const cutoff = Date.now() - 86400000;
      let n = 0, bytes = 0;
      for (const e of fs.readdirSync(dir)) {
        const full = path.join(dir, e);
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs > cutoff || e.startsWith('laptop-agent')) continue;
          const size = st.isDirectory() ? 0 : st.size;
          fs.rmSync(full, { recursive: true, force: true, maxRetries: 0 });
          n++; bytes += size;
        } catch { /* in use */ }
      }
      return { message: `Removed ${n} temp items (${(bytes / 1e6).toFixed(0)} MB+).` };
    }
  },
  {
    id: 'empty_recycle_bin', tier: 3, keywords: ['empty recycle bin', 'empty trash', 'clear recycle bin'],
    description: 'Empty the Recycle Bin on every drive. The files in it are deleted for good.',
    handler: async () => {
      const out = await ps(`$n = @((New-Object -ComObject Shell.Application).NameSpace(10).Items()).Count; Clear-RecycleBin -Force -ErrorAction SilentlyContinue; $n`);
      const n = parseInt(String(out).trim(), 10) || 0;
      return { message: n ? `Emptied the Recycle Bin (${n} item${n > 1 ? 's' : ''}).` : 'The Recycle Bin was already empty.' };
    }
  },
  {
    id: 'storage_breakdown', tier: 1, keywords: ['storage breakdown', 'which folders are big', 'folder sizes'],
    description: 'Size of each top-level folder in your user folder, biggest first.',
    handler: async () => {
      const rows = [];
      for (const e of fs.readdirSync(HOME, { withFileTypes: true })) {
        if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'AppData') continue;
        let size = 0; for (const f of walk(path.join(HOME, e.name), { maxFiles: 200000 })) size += f.size;
        rows.push({ folder: e.name, size });
      }
      rows.sort((a, b) => b.size - a.size);
      return { message: rows.slice(0, 20).map((r) => `${human(r.size).padStart(8)}  ${r.folder}`).join('\n'), folders: rows };
    }
  }
];
