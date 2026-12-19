// node app/test-mine.js : your own commands. Names, checks, saving, "when I say ...", and running the steps in order
// (with pretend keys, no screen).
const fs = require('fs'), os = require('os'), path = require('path');
process.env.GC_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-mine-'));
require('./helper').ask = async () => []; // no screen in this test
const M = require('./mine'), A = require('./actions');
let bad = 0, n = 0; const eq = (got, want, what) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got)); } };
(async () => {
  // names
  for (const s of ['start work', 'end of day', 'focus mode', 'gaming time', 'good morning']) eq(M.badName(s), null, `“${s}” can be a name`);
  for (const s of ['open notepad', 'mute', 'scroll down', 'copy', 'stop', 'yes', 'cancel that', 'show numbers', '5', 'three', 'run all', 'when I say hi', 'volume 30']) eq(typeof M.badName(s), 'string', `“${s}” can't be a name`);
  // when I say ...
  eq(M.teach('when I say start work, open Slack and open VS Code'), { name: 'start work', steps: ['open Slack', 'open VS Code'] }, 'teach with a comma');
  eq(M.teach('when i say start work open notepad and type hello'), { name: 'start work', steps: ['open notepad', 'type hello'] }, 'teach without a comma');
  eq(M.teach('when I say "focus mode" turn on do not disturb then volume 30'), { name: 'focus mode', steps: ['turn on do not disturb', 'volume 30'] }, 'teach with quotes');
  eq(M.teach('when I say hello blorp the gizmo').steps, [], 'teach with nothing understood still opens the builder');
  eq(M.teach('open notepad'), null, 'not teaching');
  eq(M.teach('when I say start my day'), { name: 'start my day', steps: [] }, 'a longer name on its own is kept whole');
  eq(M.teach('when I say movie night please'), { name: 'movie night', steps: [] }, 'please is not part of the name');
  for (const s of ['done', 'that\'s it', 'discard command']) eq(typeof M.badName(s), 'string', `“${s}” is for the builder, not a name`);
  // checks and saving
  let c = M.check({ name: 'start work', steps: ['open notepad', 'wait 2 seconds', 'blorp'] });
  eq([c.ok, c.steps.map((s) => s.ok)], [false, [true, true, false]], 'a step it does not know is flagged');
  eq(M.check({ name: 'start work', steps: [] }).none, 'Add a step first', 'needs a step');
  eq(M.check({ name: 'x', steps: Array(21).fill('press a') }).many, 'Up to 20 steps', 'at most 20 steps');
  eq(M.save({ name: 'Start Work', steps: ['press a', 'press b'] }).saved, 'Start Work', 'saved');
  M.reload(); eq(M.all(), [{ name: 'Start Work', steps: ['press a', 'press b'] }], 'kept on disk'); eq(fs.existsSync(M.FILE), true, 'in the user folder');
  eq(M.save({ name: 'start work', steps: ['press c'] }).name, 'You already have “Start Work”', 'no two with one name');
  eq(M.save({ name: 'start work', steps: ['press c', 'press d'], was: 'Start Work' }).saved, 'start work', 'editing keeps it one command');
  eq(M.save({ name: 'morning', steps: ['press z', 'start work'] }).saved, 'morning', 'a command can use another');
  eq(M.check({ name: 'start work', steps: ['morning'], was: 'start work' }).loop, 'One of its steps runs this command again', 'no loops');
  eq(M.check({ name: 'start work', steps: ['start work'], was: 'start work' }).steps[0].ok, false, 'not itself');
  // saying it
  eq(A.understand('start work').cmds, [{ id: 'mine', name: 'start work' }], 'the name runs it'); eq(A.understand('Start work please.').cmds[0].id, 'mine', 'punctuation and please');
  eq(A.understand(['start walk', 'start work']).cmds[0].id, 'mine', 'a second guess that is your command wins');
  eq(A.understand('start working on the doc').cmds && A.understand('start working on the doc').cmds[0].id === 'mine', false, 'only the whole phrase');
  eq(A.understand('when I say lunch, press l').cmds[0], { id: 'teach', name: 'lunch', steps: ['press l'] }, 'teaching by voice');
  eq(A.understand('delete command morning').cmds[0], { id: 'forget', name: 'morning' }, 'delete by voice'); eq(A.understand('show my commands').cmds[0].id, 'mylist', 'show my commands');
  // running: steps in order, with pretend keys
  const did = [], real = { ...A.DO }; A.DO.key = async (c) => { did.push(c.combo); return c.combo === 'x' ? { ok: false, message: 'No x here' } : { ok: true, message: 'Pressed ' + c.combo }; };
  let r = await A.submit('morning').done; eq([did, r.ok, r.message, r.steps.map((s) => s.ok)], [['z', 'c', 'd'], true, 'Ran all 2 steps', [true, true]], 'runs every step, also another command');
  did.length = 0; r = await A.runSteps('test', ['press a', 'press x', 'press b']).done; eq([did, r.ok, r.message], [['a', 'x'], false, 'Step 2 of 3, “press x”: No x here'], 'a failed step stops the rest and says which');
  eq(r.steps.map((s) => s.ok), [true, false], 'the builder gets a tick for each step tried');
  // a step that asks for "yes" waits, and "yes" carries on with the rest
  // (emptying the Recycle Bin asks first; here it only pretends, through the real "yes" path)
  did.length = 0; A.DO.run = (c, o) => (o.sure ? (did.push('emptied'), { ok: true, message: 'Emptied the Recycle Bin' }) : A.DO.confirm({ ask: 'empty the Recycle Bin', then: c }));
  M.save({ name: 'clean up', steps: ['press a', 'empty the recycle bin', 'press b'] });
  r = await A.submit('clean up').done; eq([did, r.asked, /^Step 2 of 3/.test(r.message)], [['a'], true, true], 'waits for yes partway');
  r = await A.submit('yes').done; eq([did, r.ok], [['a', 'emptied', 'b'], true], '"yes" does it, then the rest');
  did.length = 0; await A.submit('clean up').done; r = await A.submit('press q').done; eq(did, ['a', 'q'], 'anything else drops the rest');
  // deleting by voice asks first
  r = await A.submit('delete command morning').done; eq([r.asked, !!M.find('morning')], [true, true], 'asks before deleting'); r = await A.submit('yes').done; eq([r.ok, M.find('morning')], [true, null], 'deleted on yes');
  Object.assign(A.DO, real);
  fs.rmSync(process.env.GC_HOME, { recursive: true, force: true });
  console.log(`${n - bad}/${n} own-command checks passed`); process.exit(bad ? 1 : 0);
})();
