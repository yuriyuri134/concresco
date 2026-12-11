import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import { allScopes, createCredential } from '../runtime/access.js';
import { connectWorkspace } from '../runtime/client.js';
import { encodePublication, githubPublications, publicationHash, pushPublicationBranch } from '../runtime/publication.js';
import { startServer } from '../runtime/server.js';
import { initialRevision } from '../runtime/store.js';

const exec = promisify(execFile);
const fixture = () => globalThis.ConcrescoDomain.seed();
const cliPath = fileURLToPath(new URL('../runtime/cli.js', import.meta.url));

test('enforces publish scope, workspace origin, and server-verified GitHub provenance across API and CLI', async t => {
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

  let publishCalls = 0;
  let readCalls = 0;
  const publications = {
    async publish(text, approved) {
      publishCalls++;
      return pushPublicationBranch(remote, text, approved, {
        openPullRequest: async () => 'https://github.com/example/test/pull/7'
      });
    },
    async read(number) {
      readCalls++;
      if (number !== '7') throw Error('Pull request #' + number + ' was not found.');
      const branch = 'concresco/contribution/' + digest.slice(0, 24);
      const path = 'concresco-contributions/' + digest + '.json';
      const headSha = (await git(['--git-dir=' + remote, 'rev-parse', branch], root)).trim();
      const raw = await git(['--git-dir=' + remote, 'show', branch + ':' + path], root);
      return {
        artifact: JSON.parse(raw),
        digest,
        repository: 'example/test',
        headSha,
        url: 'https://github.com/example/test/pull/7'
      };
    }
  };

  const accessDir = join(root, 'access');
  const runtime = await startServer({ directory: join(root, 'workspace'), access: accessDir, port: 0, publications });
  t.after(() => new Promise(resolve => { runtime.server.close(resolve); runtime.server.closeAllConnections(); }));
  const ownerToken = await createCredential(accessDir, 'test-owner', allScopes);
  const proposeOnlyToken = await createCredential(accessDir, 'propose-agent', ['read', 'write', 'propose']);
  const ownerEnv = { ...process.env, CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: ownerToken };
  const proposeEnv = { ...process.env, CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: proposeOnlyToken };
  const ownerApi = connectWorkspace(ownerEnv);
  const proposeApi = connectWorkspace(proposeEnv);

  const snapshot = await ownerApi.import(initialRevision, fixture());
  const proposal = await ownerApi.propose(snapshot.revision, {
    itemId: 'product', spaceId: 'concresco', base: 'product-v1',
    title: 'A public change', body: 'The reviewed text', reason: 'Propose a public revision'
  });
  await assert.rejects(proposeApi.publicArtifact(proposal.id), { code: 'forbidden' });
  const artifact = await ownerApi.publicArtifact(proposal.id);
  const text = encodePublication(artifact);
  const digest = publicationHash(text);

  await assert.rejects(pushPublicationBranch(remote, text + '\n', digest), /approved SHA-256/);
  assert.throws(() => encodePublication({ ...artifact, privateResearch: 'sensitive draft' }));
  assert.throws(() => encodePublication({ ...artifact, body: '-----BEGIN PRIVATE KEY-----' }), /credential material/);

  const artifactFile = join(root, 'approved.json');
  await writeFile(artifactFile, text, 'utf8');
  await assert.rejects(proposeApi.publishPublication({ text, digest }), { code: 'forbidden' });
  await assert.rejects(exec(process.execPath, [cliPath, 'share-publish', artifactFile, digest], { env: proposeEnv }),
    error => /publish permission/.test(error.stderr));
  assert.equal(publishCalls, 0);

  const nonWorkspaceArtifact = { ...artifact, title: 'Forged unproposed text' };
  const nonWorkspaceText = encodePublication(nonWorkspaceArtifact);
  await assert.rejects(
    ownerApi.publishPublication({ text: nonWorkspaceText, digest: publicationHash(nonWorkspaceText) }),
    { code: 'invalid_publication' }
  );
  assert.equal(publishCalls, 0);

  const cliPublished = JSON.parse((await exec(process.execPath,
    [cliPath, 'share-publish', artifactFile, digest], { env: ownerEnv })).stdout);
  assert.equal(cliPublished.authorizedBy, 'test-owner');
  assert.equal(publishCalls, 1);
  assert.equal((await ownerApi.publishPublication({ text, digest })).branch, cliPublished.branch);
  const committed = await git(['--git-dir=' + remote, 'ls-tree', '-r', '--name-only', cliPublished.branch], root);
  assert.deepEqual(committed.trim().split('\n'), [cliPublished.path]);
  assert.equal((await git(['--git-dir=' + remote, 'show', cliPublished.branch + ':' + cliPublished.path], root)), text);
  assert.equal((await git(['--git-dir=' + remote, 'ls-tree', '-r', '--name-only', 'main'], root)).trim(), '');

  await assert.rejects(
    proposeApi.importPublication(proposal.revision, { url: 'https://github.com/evil/fake/pull/1', artifact, digest }),
    { code: 'invalid_input' }
  );
  assert.equal(readCalls, 0);
  await assert.rejects(
    proposeApi.importPublication(proposal.revision, { pullRequest: '999' }),
    { code: 'invalid_publication' }
  );
  assert.equal(readCalls, 1);

  const imported = JSON.parse((await exec(process.execPath,
    [cliPath, 'share-import', '7', proposal.revision], { env: proposeEnv })).stdout);
  const beforeDecision = await ownerApi.snapshot();
  const newProposal = beforeDecision.state.proposals.find(entry => entry.id === imported.id);
  assert.equal(newProposal.status, 'open');
  assert.equal(newProposal.source.type, 'github-pull-request');
  assert.equal(newProposal.source.verified, true);
  assert.equal(newProposal.source.repository, 'example/test');
  assert.equal(newProposal.source.pullRequest, 7);
  assert.equal(newProposal.source.url, 'https://github.com/example/test/pull/7');
  assert.match(newProposal.source.headSha, /^[a-f0-9]{40}$/);
  assert.equal(beforeDecision.state.spaces[0].refs.find(ref => ref.itemId === 'product').versionId, 'product-v1');
  const again = await proposeApi.importPublication(imported.revision, { pullRequest: '7' });
  assert.equal(again.id, imported.id);
  assert.equal(again.revision, imported.revision);
});

test('githubPublications retries transient read errors and rejects changed head SHA or multi-file PRs', async () => {
  const artifact = {
    format: 'concresco-contribution-v1', itemId: 'product', spaceId: 'concresco', base: 'product-v1',
    title: 'Retry probe', body: 'Reviewed text', reason: 'Verify transient gh read retry'
  };
  const text = encodePublication(artifact);
  const digest = publicationHash(text);
  const path = 'concresco-contributions/' + digest + '.json';
  const blobSha = 'a'.repeat(40);
  const headSha = 'b'.repeat(40);
  const encoded = Buffer.from(text, 'utf8').toString('base64');

  let headChecks = 0;
  const pub = githubPublications('example/test', {
    retryDelayMs: 0,
    async runGh(args) {
      if (args[0] === 'api' && args[1] === 'repos/example/test/pulls/7' && args[2] === '--jq') {
        headChecks++;
        if (headChecks === 1) throw Object.assign(Error('Command failed'), { stderr: 'Get "https://api.github.com/repos/example/test/pulls/7": EOF' });
        return { stdout: headSha + '\n' };
      }
      if (args[1] === 'repos/example/test/pulls/7') {
        return { stdout: JSON.stringify({ changed_files: 1, base: { ref: 'main' }, head: { sha: headSha } }) };
      }
      if (args[1] === 'repos/example/test/pulls/7/files?per_page=2') {
        return { stdout: JSON.stringify([{ filename: path, status: 'added', sha: blobSha }]) };
      }
      if (args[1] === 'repos/example/test/git/blobs/' + blobSha) {
        return { stdout: JSON.stringify({ encoding: 'base64', size: text.length, content: encoded }) };
      }
      throw Error('Unexpected gh args: ' + args.join(' '));
    }
  });
  const result = await pub.read('7');
  assert.equal(headChecks, 2);
  assert.deepEqual(result.artifact, artifact);
  assert.equal(result.digest, digest);
  assert.equal(result.repository, 'example/test');
  assert.equal(result.headSha, headSha);
  assert.equal(result.url, 'https://github.com/example/test/pull/7');

  const changedHeadPub = githubPublications('example/test', {
    retryDelayMs: 0,
    async runGh(args) {
      if (args[1] === 'repos/example/test/pulls/7' && args[2] === '--jq') return { stdout: 'c'.repeat(40) };
      if (args[1] === 'repos/example/test/pulls/7') return { stdout: JSON.stringify({ changed_files: 1, base: { ref: 'main' }, head: { sha: headSha } }) };
      if (args[1] === 'repos/example/test/pulls/7/files?per_page=2') return { stdout: JSON.stringify([{ filename: path, status: 'added', sha: blobSha }]) };
      if (args[1] === 'repos/example/test/git/blobs/' + blobSha) return { stdout: JSON.stringify({ encoding: 'base64', size: text.length, content: encoded }) };
      throw Error('Unexpected gh args');
    }
  });
  await assert.rejects(changedHeadPub.read('7'), /changed during review/);

  const multiFilePub = githubPublications('example/test', {
    retryDelayMs: 0,
    async runGh(args) {
      if (args[1] === 'repos/example/test/pulls/7') return { stdout: JSON.stringify({ changed_files: 2, base: { ref: 'main' }, head: { sha: headSha } }) };
      if (args[1] === 'repos/example/test/pulls/7/files?per_page=2') {
        return { stdout: JSON.stringify([{ filename: path, status: 'added', sha: blobSha }, { filename: 'extra.json', status: 'added', sha: blobSha }]) };
      }
      throw Error('Unexpected gh args');
    }
  });
  await assert.rejects(multiFilePub.read('7'), /adds exactly one public contribution/);
});
