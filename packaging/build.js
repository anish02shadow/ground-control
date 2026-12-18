// Builds the Ground Control download: a folder with the app, its two npm packages and its own Node.js,
// so people only unzip it and double-click "Start Ground Control". The "Build Windows download" workflow
// runs it on a Windows machine; it also runs anywhere for a dry look at the layout.
//
//   node packaging/build.js <out folder> [--no-install] [--exe]
//
// Layout of the folder:
//   Start Ground Control.exe   README.txt   LICENSE   THIRD_PARTY_NOTICES.md   LICENSES/
//   node/       node.exe and Node.js's own LICENSE
//   program/    app/, lib/, package.json and node_modules/
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2), OUT = path.resolve(args.find((a) => !a.startsWith('--')) || 'dist/GroundControl');
const INSTALL = !args.includes('--no-install'), PROGRAM = path.join(OUT, 'program');

// Only files tracked in git, so nothing local (browser profiles, logs, data/) can slip in.
const tracked = execFileSync('git', ['ls-files', '-z', 'app', 'lib', 'package.json', 'package-lock.json'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
const SKIP = [/^app\/(test|test-listen|sweep)\.js$/, /(^|\/)\.gitignore$/];
const files = tracked.filter((f) => !SKIP.some((re) => re.test(f)));

fs.rmSync(OUT, { recursive: true, force: true });
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
for (const f of files) copy(path.join(ROOT, f), path.join(PROGRAM, f));

if (INSTALL) execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: PROGRAM, stdio: 'inherit', shell: process.platform === 'win32' });

// Its own Node.js: the one running this script (the workflow installs the official Node 22 build).
// NODE_LICENSE points at Node.js's LICENSE file, which has to travel with node.exe.
fs.mkdirSync(path.join(OUT, 'node'), { recursive: true });
if (process.platform === 'win32') fs.copyFileSync(process.execPath, path.join(OUT, 'node', 'node.exe'));
if (process.env.NODE_LICENSE) fs.copyFileSync(process.env.NODE_LICENSE, path.join(OUT, 'node', 'LICENSE.txt'));

// What people double-click: "Start Ground Control.exe", built from launcher.cs with the C# compiler that comes with
// Windows (Mono's mcs elsewhere). Without a compiler it falls back to "Start Ground Control.cmd", which does the same.
// --exe makes a missing compiler an error, so the release always has the .exe.
function launcher() {
  const win = process.env.WINDIR || 'C:\\Windows', csc = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const out = path.join(OUT, 'Start Ground Control.exe'), icon = path.join(ROOT, 'app', 'ui', 'icon.ico'), src = path.join(__dirname, 'launcher.cs');
  const opts = ['/nologo', '/optimize', '/target:exe', `/win32icon:${icon}`, `/out:${out}`, src];
  for (const [exe, args] of [[csc, opts], ['mcs', opts.filter((o) => o !== '/nologo')]]) {
    if (exe === csc && (process.platform !== 'win32' || !fs.existsSync(csc))) continue;
    try { execFileSync(exe, args, { stdio: 'pipe' }); return true; } catch { /* try the next one */ }
  }
  return false;
}
if (launcher()) console.log('Built "Start Ground Control.exe".');
else if (args.includes('--exe')) throw new Error('No C# compiler found to build "Start Ground Control.exe".');
else copy(path.join(__dirname, 'Start Ground Control.cmd'), path.join(OUT, 'Start Ground Control.cmd'));
copy(path.join(__dirname, 'README.txt'), path.join(OUT, 'README.txt'));
copy(path.join(ROOT, 'LICENSE'), path.join(OUT, 'LICENSE.txt'));
copy(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), path.join(OUT, 'THIRD_PARTY_NOTICES.md'));
for (const f of fs.readdirSync(path.join(ROOT, 'LICENSES'))) copy(path.join(ROOT, 'LICENSES', f), path.join(OUT, 'LICENSES', f));
fs.writeFileSync(path.join(PROGRAM, 'BUILD.txt'), `Built ${new Date().toISOString()} from ${process.env.GITHUB_SHA || 'a local checkout'}.\r\n`);

console.log(`Built ${OUT} (${files.length} files).`);
