const dgram = require('dgram');
const { ps, WINRT, jsonRows } = require('../win');
const { exec } = require('../util');

const netsh = (...args) => exec('netsh.exe', ['wlan', ...args]);

// Turn a Wi-Fi or Bluetooth radio on or off through Windows.Devices.Radios,
// which works without admin rights (unlike disabling the network adapter).
async function setRadio(kind, on) {
  const out = await ps(`${WINRT}
[Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null
$radios = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
$n = 0
foreach ($r in $radios) { if ($env:ARG1 -eq 'all' -or "$($r.Kind)" -eq $env:ARG1) { Await ($r.SetStateAsync($env:ARG2)) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null; $n++ } }
$n`, { ARG1: kind, ARG2: on ? 'On' : 'Off' });
  if (!Number(out)) throw new Error(`No ${kind === 'all' ? 'wireless' : kind} radio found.`);
}

function magicPacket(mac) {
  const hex = String(mac).replace(/[^0-9a-f]/gi, '');
  if (hex.length !== 12) throw new Error('Give a MAC address like AA:BB:CC:DD:EE:FF.');
  const m = Buffer.from(hex, 'hex');
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m)]);
}

// netsh prints "SSID 1 : name" followed by "key : value" lines per network.
function parseNetsh(out) {
  const nets = []; let cur = null;
  for (const line of String(out).split(/\r?\n/)) {
    const m = line.match(/^\s*([^:]+?)\s*:\s*(.*)$/);
    if (!m) continue;
    if (/^SSID \d+$/.test(m[1])) { cur = { ssid: m[2].trim() }; nets.push(cur); } else if (cur) cur[m[1].toLowerCase()] ??= m[2].trim();
  }
  return nets;
}

const onParam = (what) => ({ on: { type: 'boolean', required: true, description: `true to turn ${what} on, false for off` } });

module.exports = [
  {
    id: 'set_wifi', tier: 2, keywords: ['wifi off', 'wifi on', 'turn off wifi', 'turn on wifi'],
    description: 'Turn the Wi-Fi radio on or off. Turning it off disconnects the phone unless the laptop has another connection.',
    params: onParam('Wi-Fi'),
    handler: async ({ on }) => { await setRadio('WiFi', on); return { message: `Wi-Fi ${on ? 'on' : 'off'}.` }; }
  },
  {
    id: 'set_bluetooth', tier: 2, keywords: ['bluetooth on', 'bluetooth off', 'turn on bluetooth', 'turn off bluetooth'],
    description: 'Turn Bluetooth on or off.',
    params: onParam('Bluetooth'),
    handler: async ({ on }) => { await setRadio('Bluetooth', on); return { message: `Bluetooth ${on ? 'on' : 'off'}.` }; }
  },
  {
    id: 'set_airplane_mode', tier: 3, keywords: ['airplane mode', 'flight mode'],
    description: 'Turn all wireless radios off (airplane mode) or back on. Turning them off will likely disconnect the phone.',
    params: onParam('airplane mode'),
    handler: async ({ on }) => { await setRadio('all', !on); return { message: `Airplane mode ${on ? 'on' : 'off'}.` }; }
  },
  {
    id: 'list_wifi_networks', tier: 1, keywords: ['wifi networks', 'available networks', 'nearby wifi'],
    description: 'List Wi-Fi networks in range with signal strength.',
    handler: async () => {
      const nets = parseNetsh(await netsh('show', 'networks', 'mode=bssid')).filter((n) => n.ssid)
        .map((n) => ({ ssid: n.ssid, signal: parseInt(n.signal) || 0, security: n.authentication }))
        .sort((a, b) => b.signal - a.signal);
      return { message: nets.map((n) => `${n.ssid}  ${n.signal}%  ${n.security}`).join('\n') || 'No networks in range.', networks: nets };
    }
  },
  {
    id: 'saved_wifi_networks', tier: 1, keywords: ['saved wifi', 'known networks'],
    description: 'List Wi-Fi networks this laptop has saved and can join with connect_wifi.',
    handler: async () => {
      const names = [...(await netsh('show', 'profiles')).matchAll(/All User Profile\s*:\s*(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
      return { message: names.join('\n') || 'No saved networks.', networks: names };
    }
  },
  {
    id: 'connect_wifi', tier: 2, keywords: ['connect to wifi', 'join wifi', 'switch wifi'],
    description: 'Connect to a saved Wi-Fi network by name (see saved_wifi_networks). The phone may disconnect briefly.',
    params: { name: { type: 'string', required: true, description: 'Network name (SSID)' } },
    handler: async ({ name }) => {
      await netsh('connect', `name=${name}`).catch(() => { throw new Error(`"${name}" is not a saved network. Join it once from Windows first.`); });
      return { message: `Connecting to ${name}.` };
    }
  },
  {
    id: 'disconnect_wifi', tier: 3, keywords: ['disconnect wifi'],
    description: 'Disconnect from the current Wi-Fi network. This will likely disconnect the phone.',
    handler: async () => { await netsh('disconnect'); return { message: 'Disconnected from Wi-Fi.' }; }
  },
  {
    id: 'public_ip', tier: 1, keywords: ['public ip', 'external ip', 'my ip'],
    description: 'The public internet IP address and approximate location of the laptop network.',
    handler: async () => {
      const r = await fetch('https://ipinfo.io/json', { signal: AbortSignal.timeout(8000) }).then((x) => x.json());
      return { message: `Public IP ${r.ip}${r.city ? ` (${r.city}, ${r.country}, ${r.org})` : ''}.`, ip: r.ip, city: r.city, country: r.country, org: r.org };
    }
  },
  {
    id: 'speed_test', tier: 1, keywords: ['speed test', 'internet speed', 'how fast is my internet'],
    description: 'Measure internet latency and download/upload speed (uses about 30 MB of data).',
    handler: async () => {
      const base = 'https://speed.cloudflare.com';
      const t0 = Date.now();
      await fetch(`${base}/__down?bytes=0`, { signal: AbortSignal.timeout(8000) }).then((r) => r.arrayBuffer());
      const pingMs = Date.now() - t0;
      const t1 = Date.now();
      const down = await fetch(`${base}/__down?bytes=25000000`, { signal: AbortSignal.timeout(60000) }).then((r) => r.arrayBuffer());
      const downMbps = (down.byteLength * 8) / ((Date.now() - t1) / 1000) / 1e6;
      const t2 = Date.now();
      await fetch(`${base}/__up`, { method: 'POST', body: Buffer.alloc(5e6), signal: AbortSignal.timeout(60000) }).then((r) => r.arrayBuffer());
      const upMbps = (5e6 * 8) / ((Date.now() - t2) / 1000) / 1e6;
      return { message: `Download ${downMbps.toFixed(0)} Mbps, upload ${upMbps.toFixed(0)} Mbps, latency ${pingMs} ms.`, downMbps, upMbps, pingMs };
    }
  },
  {
    id: 'ping_host', tier: 1, keywords: ['ping'],
    description: 'Ping a host or IP address to check it is reachable and how fast.',
    params: { host: { type: 'string', required: true, description: 'Host name or IP, e.g. "google.com", "192.168.1.1"' } },
    handler: async ({ host }) => {
      if (!/^[\w.:-]+$/.test(host) || host.startsWith('-')) throw new Error('That is not a valid host name.');
      const out = await exec('ping', process.platform === 'win32' ? ['-n', '4', host] : ['-c', '4', host], { timeout: 20000 }).catch((e) => e.stdout || e.message);
      const avg = out.match(/Average = (\d+)ms|= [\d.]+\/([\d.]+)\//);
      return { message: avg ? `${host} is reachable, average ${avg[1] || avg[2]} ms.` : `${host} did not answer.`, reachable: !!avg };
    }
  },
  {
    id: 'check_website', tier: 1, keywords: ['is it down', 'website down', 'check site'],
    description: 'Check whether a website responds, with its HTTP status and response time.',
    params: { url: { type: 'string', required: true, description: 'URL or domain' } },
    handler: async ({ url }) => {
      const u = /^https?:\/\//i.test(url) ? url : 'https://' + url;
      const t = Date.now();
      try {
        const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
        return { message: `${u} answered ${r.status} in ${Date.now() - t} ms.`, status: r.status, up: r.status < 500 };
      } catch (e) {
        return { message: `${u} is not reachable from the laptop (${e.cause?.code || e.name}).`, up: false };
      }
    }
  },
  {
    id: 'flush_dns', tier: 2, keywords: ['flush dns', 'reset dns'],
    description: 'Clear the DNS cache, which can fix sites that will not load after a network change.',
    handler: async () => { await exec('ipconfig', ['/flushdns']); return { message: 'DNS cache cleared.' }; }
  },
  {
    id: 'list_vpns', tier: 1, keywords: ['vpn', 'vpn status'],
    description: 'List Windows VPN connections and whether each is connected.',
    handler: async () => {
      const rows = jsonRows(await ps('Get-VpnConnection | Select-Object Name, ConnectionStatus, ServerAddress | ConvertTo-Json -Compress'));
      return { message: rows.map((r) => `${r.Name}: ${r.ConnectionStatus}`).join('\n') || 'No Windows VPN connections are set up.', vpns: rows };
    }
  },
  {
    id: 'connect_vpn', tier: 2, keywords: ['connect vpn'],
    description: 'Connect a Windows VPN connection by name, using its saved credentials.',
    params: { name: { type: 'string', required: true, description: 'VPN name from list_vpns' } },
    handler: async ({ name }) => { await exec('rasdial', [name], { timeout: 60000 }); return { message: `Connected to ${name}.` }; }
  },
  {
    id: 'disconnect_vpn', tier: 2, keywords: ['disconnect vpn'],
    description: 'Disconnect a Windows VPN connection by name.',
    params: { name: { type: 'string', required: true, description: 'VPN name from list_vpns' } },
    handler: async ({ name }) => { await exec('rasdial', [name, '/disconnect']); return { message: `Disconnected ${name}.` }; }
  },
  {
    id: 'list_bluetooth_devices', tier: 1, keywords: ['bluetooth devices', 'paired devices'],
    description: 'List paired Bluetooth devices and whether each is currently present.',
    handler: async () => {
      const rows = jsonRows(await ps(`Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -and ($_.InstanceId -like 'BTHENUM*' -or $_.InstanceId -like 'BTHLE\\DEV*') } |
        Select-Object @{n='name';e={$_.FriendlyName}}, @{n='connected';e={$_.Status -eq 'OK'}} | Sort-Object name -Unique | ConvertTo-Json -Compress`));
      return { message: rows.map((r) => `${r.connected ? 'present     ' : 'not present '} ${r.name}`).join('\n') || 'No paired Bluetooth devices.', devices: rows };
    }
  },
  {
    id: 'wake_device', tier: 2, keywords: ['wake on lan', 'wake my pc', 'wake desktop'],
    description: 'Wake another computer on the same network with a Wake-on-LAN magic packet.',
    params: { mac: { type: 'string', required: true, description: 'MAC address of the computer to wake, e.g. AA:BB:CC:DD:EE:FF' } },
    handler: async ({ mac }) => {
      const pkt = magicPacket(mac);
      const sock = dgram.createSocket('udp4');
      await new Promise((resolve, reject) => sock.bind(() => {
        sock.setBroadcast(true);
        sock.send(pkt, 9, '255.255.255.255', (e) => { sock.close(); e ? reject(e) : resolve(); });
      }));
      return { message: `Wake-on-LAN packet sent to ${mac}.` };
    }
  }
];

module.exports.magicPacket = magicPacket;
module.exports.parseNetsh = parseNetsh;
