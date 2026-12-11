import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { encodePublication, publicationHash, pushPublicationBranch } from '../runtime/publication.js';
import { initialRevision, openStore } from '../runtime/store.js';
import { createWorkspace } from '../runtime/workspace.js';

const exec = promisify(execFile);
const fixture = () => globalThis.ConcrescoDomain.seed();

test('publishes one reviewed artifact on a Git branch and imports it as a pending contribution', async t => {
  const root = await mkdtemp(join(tmpdir(), 'concresco-git-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const remote = join(root, 'remote.git');
  const checkout = join(root, 'source');
  const git = async (args, cwd = checkout) => (await exec('git', args, { cwd, windowsHide: true })).stdout;
  await git(['init', '--bare', '--initial-branch=main', remote], root);
  await git(['clone', remote, checkout], root);
  await git(['config', 'user.name', 'Concresco test']);
  await git(['config', 'user.email', 'concresco-test@example.invalid']);
  await git(['commit', '--allow-empty', '-m', 'Initial commit']);
  await git(['push', 'origin', 'main']);
  await writeFile(join(checkout, 'private-research.json'), '{"private":"never stage me"}');

  const workspace = createWorkspace(await openStore(join(root, 'workspace')));
  const actor = { id: 'test-owner', scopes: ['read', 'backup', 'publish', 'write', 'propose'] };
  const snapshot = await workspace.import(actor, initialRevision, fixture());
  const proposal = await workspace.propose(actor, snapshot.revision, {
    itemId: 'product', spaceId: 'concresco', base: 'product-v1',
    title: 'A public change', body: 'The reviewed text', reason: 'Propose a public revision'
  });
  await assert.rejects(workspace.publicArtifact({ id: 'reader', scopes: ['read'] }, proposal.id), { code: 'forbidden' });
  const artifact = await workspace.publicArtifact(actor, proposal.id);
  const text = encodePublication(artifact);
  const digest = publicationHash(text);
  await assert.rejects(pushPublicationBranch(remote, text + '\n', digest), /approved SHA-256/);
  assert.throws(() => encodePublication({ ...artifact, privateResearch: 'sensitive draft' }));
  assert.throws(() => encodePublication({ ...artifact, body: '-----BEGIN PRIVATE KEY-----' }), /credential material/);
  const published = await pushPublicationBranch(remote, text, digest);
  assert.equal((await pushPublicationBranch(remote, text, digest)).branch, published.branch);
  const committed = await git(['--git-dir=' + remote, 'ls-tree', '-r', '--name-only', published.branch], root);
  assert.deepEqual(committed.trim().split('\n'), [published.path]);
  assert.equal((await git(['--git-dir=' + remote, 'show', published.branch + ':' + published.path], root)), text);
  assert.equal((await git(['--git-dir=' + remote, 'ls-tree', '-r', '--name-only', 'main'], root)).trim(), '');

  const incoming = { url: 'https://github.com/example/test/pull/7', artifact, digest };
  const imported = await workspace.importPublication(actor, proposal.revision, incoming);
  const beforeDecision = await workspace.snapshot(actor);
  const newProposal = beforeDecision.state.proposals.find(entry => entry.id === imported.id);
  assert.equal(newProposal.status, 'open');
  assert.equal(newProposal.source.url, incoming.url);
  assert.equal(beforeDecision.state.spaces[0].refs.find(ref => ref.itemId === 'product').versionId, 'product-v1');
  const again = await workspace.importPublication(actor, imported.revision, incoming);
  assert.equal(again.id, imported.id);
  assert.equal(again.revision, imported.revision);
});
