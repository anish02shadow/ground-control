// Asking twice before the Windows helper is up must start it once. Nothing is really run.
const assert = require('assert'), fs = require('fs'), cp = require('child_process'), { EventEmitter } = require('events');
let spawned = 0;
fs.existsSync = () => true;
cp.spawn = () => { spawned++; const p = new EventEmitter(), out = new EventEmitter(); out.setEncoding = () => out; p.stdout = out; p.kill = () => {};
  p.stdin = { end() {}, write(s) { setImmediate(() => out.emit('data', s.split('\t')[0] + '\nend\n')); } }; return p; };
const helper = require('./helper');
(async () => {
  await Promise.all([helper.ask('media-sessions'), helper.start(), helper.ask('windows')]);
  await helper.start();
  assert.equal(spawned, 1, 'started ' + spawned + ' helpers');
  const late = helper.stop(); assert.equal(late, undefined);
  const pending = helper.start(); helper.stop(); await assert.rejects(pending); assert.equal(spawned, 1, 'a helper started after stop');
  console.log('helper: ok');
})().catch((e) => { console.error(e.message); process.exit(1); });
