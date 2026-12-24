import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {extend} from './labs.mjs'

test('fork owns its ancestry, uses the fork point as patch baseline and isolates actors', async t => {
  const state = mkdtempSync(join(tmpdir(), 'cc-lineage-'));
  t.after(() => rmSync(state, { recursive: true, force: true, maxRetries: 3 }));
  writeFileSync(join(state, 'a.js'), 'one');
  const head = 'a'.repeat(40);
  const version = createHash('sha256').update(JSON.stringify([head, [['a.js', 'one']]])).digest('hex');
  const client = actor => extend({ git: 'git', state, root: state, actor, labImage: 'sha256:' + '0'.repeat(64) }, () => ({ structuredContent: { head, version, editable: ['a.js'], readOnly: [] } }));
  const muse = client('Muse');
  const selfDev = client('Concresco Self Developer');
  async function call(target, key, args) {
    const r = await target('concresco_dev_lab_' + key, args);
    assert.ok(!r.isError, r.content[0].text);
    return r.structuredContent;
  }
  const first = await call(muse, 'fork', { lab: 'parent' });
  const parent = await call(muse, 'edit', { lab: 'parent', expected: first.head, message: 'parent edit', changes: [{ op: 'put', path: 'a.js', content: 'two' }] });
  assert.equal((await selfDev('concresco_dev_lab_fork', { lab: 'other', from: 'parent' })).isError, true);
  const child = await call(muse, 'fork', { lab: 'child', from: 'parent' });
  assert.equal(child.initial, parent.head);
  assert.equal(child.initial, (await call(muse, 'inspect', { lab: 'child' })).source.initial);
  assert.equal((await call(muse, 'inspect', { lab: 'child', view: 'patch' })).text, '');
  const restore = await call(muse, 'restore', { lab: 'child', expected: child.head, target: first.head });
  assert.equal((await call(muse, 'inspect', { lab: 'parent', view: 'file', path: 'a.js' })).text, 'two');
  rmSync(join(state, 'labs-v1', 'muse', 'lab-parent'), { recursive: true, maxRetries: 3 });
  assert.ok((await call(muse, 'inspect', { lab: 'child', view: 'history' })).text.includes(first.head));
  assert.equal((await call(muse, 'inspect', { lab: 'child', view: 'file', path: 'a.js' })).text, 'one');
  const restored = await call(muse, 'restore', { lab: 'child', expected: restore.head, target: parent.head });
  assert.equal((await call(muse, 'inspect', { lab: 'child', view: 'file', path: 'a.js' })).text, 'two');

  // Share, review, and apply patch into another actor's lab
  const edited = await call(muse, 'edit', {
    lab: 'child', expected: restored.head, message: 'replace and move',
    changes: [
      { op: 'replace', path: 'a.js', find: 'two', content: 'three' },
      { op: 'move', path: 'a.js', to: 'b.js' }
    ]
  });
  const shared = await call(muse, 'share', { lab: 'child', expected: edited.head });
  const reviewed = await call(selfDev, 'review', { id: shared.id });
  assert.match(reviewed.text, /three/);
  assert.equal((await selfDev('concresco_dev_lab_review', { id: 'f'.repeat(64) })).content[0].text, 'review_missing');
  const other = await call(selfDev, 'fork', { lab: 'receiver' });
  await call(selfDev, 'edit', { lab: 'receiver', expected: other.head, message: 'align base', changes: [{ op: 'put', path: 'a.js', content: 'two' }] });
  const recHead = (await call(selfDev, 'inspect', { lab: 'receiver' })).head;
  const applied = await call(selfDev, 'apply', { lab: 'receiver', expected: recHead, id: shared.id });
  assert.equal((await call(selfDev, 'inspect', { lab: 'receiver', view: 'file', path: 'b.js' })).text, 'three');
  assert.equal((await selfDev('concresco_dev_lab_run', { lab: 'receiver', expected: applied.head, task: 'script' })).content[0].text, 'missing_script');
});
