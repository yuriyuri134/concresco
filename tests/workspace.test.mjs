import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { allScopes, createCredential } from '../runtime/access.js';
import { connectWorkspace } from '../runtime/client.js';
import { startServer } from '../runtime/server.js';
import { openStore, initialRevision } from '../runtime/store.js';
import { createWorkspace } from '../runtime/workspace.js';

const exec = promisify(execFile);
const owner = { id: 'test-owner', scopes: allScopes };
const fixture = () => globalThis.ConcrescoDomain.seed();
const mainRecord = { kind: 'research', title: 'Cross-surface research', body: 'Persistence integration test.' };

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'concresco-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { directory: join(root, 'data'), access: join(root, 'access') };
}

async function service(t, paths) {
  const running = await startServer({ ...paths, port: 0 });
  running.stop = () => new Promise((resolve, reject) => {
    running.server.close(error => error && error.code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve());
    running.server.closeAllConnections();
  });
  t.after(running.stop);
  return running;
}

test('independent files persist and two writers cannot overwrite the same base', async t => {
  const { directory } = await temporary(t);
  const first = createWorkspace(await openStore(directory));
  const second = createWorkspace(await openStore(directory));
  const initialized = await first.import(owner, initialRevision, fixture());
  const results = await Promise.allSettled([
    first.createRecord(owner, initialized.revision, mainRecord),
    second.createRecord(owner, initialized.revision, { ...mainRecord, title: 'Another writer' })
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'revision_conflict');
  const reloaded = createWorkspace(await openStore(directory));
  const snapshot = await reloaded.snapshot(owner);
  assert.equal(snapshot.state.items.length, fixture().items.length + 1);
  assert.equal(snapshot.operation.actor, owner.id);
  const checkpoint = await reloaded.checkpoint(owner, initialized.revision);
  assert.equal(checkpoint.state.items.length, fixture().items.length);
  assert.ok((await readdir(join(directory, 'artifacts'))).length > snapshot.state.items.length);
});

for (const format of ['concresco-local-v1', 'concresco-local-v2', 'concresco-local-v3']) {
  test(format + ' preview/import retains identities, references, histories and native data', async t => {
    const { directory } = await temporary(t);
    const app = createWorkspace(await openStore(directory));
    const source = fixture();
    source.format = format;
    if (format.endsWith('v1')) for (const space of source.spaces) delete space.structure;
    const normalized = globalThis.ConcrescoDomain.validate(structuredClone(source));
    const plan = await app.migration(owner, source);
    assert.equal(plan.additions.items, source.items.length);
    assert.equal((await app.snapshot(owner)).revision, initialRevision);
    const imported = await app.import(owner, plan.revision, source);
    const stored = await app.snapshot(owner);
    assert.deepEqual(stored.state, normalized);
    assert.equal((await app.import(owner, imported.revision, source)).revision, imported.revision);
    const altered = structuredClone(source);
    altered.items[0].versions[0].body = 'An edit with the same ID';
    assert.deepEqual((await app.migration(owner, altered)).conflicts, [{ collection: 'items', id: 'product' }]);
    await assert.rejects(app.import(owner, imported.revision, altered), { code: 'import_conflict' });
  });
}

test('HTTP, CLI and both MCP transports share identity, permissions and the persisted workspace', async t => {
  const paths = await temporary(t);
  const runtime = await service(t, paths);
  const webToken = await createCredential(paths.access, 'local-human', allScopes);
  const readToken = await createCredential(paths.access, 'reader', ['read']);
  const proposalToken = await createCredential(paths.access, 'research-agent', ['read', 'propose']);
  const env = { ...process.env, CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: webToken };
  const api = connectWorkspace(env);
  assert.equal((await fetch(runtime.origin + '/api/v1/workspace')).status, 401);
  assert.equal((await fetch(runtime.origin + '/api/v1/workspace', {
    headers: { Origin: 'http://example.test', Authorization: 'Bearer ' + webToken }
  })).status, 403);
  assert.equal((await fetch(runtime.origin + '/package-lock.json')).status, 404);
  await api.import(initialRevision, fixture());
  const base = await api.snapshot();
  const created = await api.createRecord(base.revision, mainRecord);
  await assert.rejects(api.createRecord(base.revision, mainRecord), { code: 'revision_conflict' });
  const { stdout } = await exec(process.execPath, [
    fileURLToPath(new URL('../runtime/cli.js', import.meta.url)), 'record', created.id
  ], { env });
  assert.equal(JSON.parse(stdout).record.versions[0].author, 'local-human');

  const httpClient = new Client({ name: 'test-http', version: '1' });
  t.after(() => httpClient.close());
  const http = new StreamableHTTPClientTransport(new URL('/mcp', runtime.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + readToken } }
  });
  await httpClient.connect(http);
  assert.ok((await httpClient.listTools()).tools.some(tool => tool.name === 'concresco_read_record'));
  assert.ok((await httpClient.listPrompts()).prompts.some(prompt => prompt.name === 'enter_workspace'));
  const listedResources = (await httpClient.listResources()).resources.map(r => r.uri);
  assert.ok(listedResources.includes('concresco://workspace/overview'));
  assert.ok(listedResources.includes('concresco://workspace/records/' + encodeURIComponent(created.id)));
  assert.ok(listedResources.includes('concresco://workspace/spaces/concresco'));
  const resource = await httpClient.readResource({ uri: 'concresco://workspace/overview' });
  assert.equal(JSON.parse(resource.contents[0].text).revision, created.revision);
  const overview = await httpClient.callTool({ name: 'concresco_workspace_overview', arguments: {} });
  assert.equal(overview.isError, undefined);
  assert.equal(overview.structuredContent.revision, created.revision);
  assert.equal(overview.structuredContent.records, fixture().items.length + 1);
  assert.ok(overview.structuredContent.spaces.some(space => space.id === 'concresco'));
  const spaceInfo = await httpClient.callTool({ name: 'concresco_read_space', arguments: { id: 'concresco' } });
  assert.equal(spaceInfo.isError, undefined);
  assert.equal(spaceInfo.structuredContent.space.id, 'concresco');
  const allRelations = await httpClient.callTool({ name: 'concresco_list_relations', arguments: {} });
  assert.equal(allRelations.isError, undefined);
  assert.equal(allRelations.structuredContent.total, fixture().relations.length);
  const filteredRelations = await httpClient.callTool({
    name: 'concresco_list_relations', arguments: { itemId: 'architecture' }
  });
  assert.equal(filteredRelations.isError, undefined);
  assert.ok(filteredRelations.structuredContent.relations.length > 0);
  assert.ok(filteredRelations.structuredContent.relations.every(r => r.from === 'architecture' || r.to === 'architecture'));
  const denied = await httpClient.callTool({
    name: 'concresco_create_record', arguments: { revision: created.revision, ...mainRecord }
  });
  assert.equal(denied.isError, true);
  assert.equal(JSON.parse(denied.content[0].text).code, 'forbidden');

  const stdioClient = new Client({ name: 'test-stdio', version: '1' });
  t.after(() => stdioClient.close());
  const stdio = new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL('../runtime/mcp.js', import.meta.url))],
    env: { CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: proposalToken }
  });
  await stdioClient.connect(stdio);
  const record = await stdioClient.callTool({ name: 'concresco_read_record', arguments: { id: created.id } });
  assert.equal(record.structuredContent.record.versions[0].title, mainRecord.title);
  const proposal = await stdioClient.callTool({
    name: 'concresco_propose', arguments: {
      revision: created.revision, itemId: 'product', spaceId: 'concresco', base: 'product-v1',
      title: 'Candidate from an independent process', body: 'A reviewable change.', reason: 'Acceptance test'
    }
  });
  assert.equal(proposal.isError, undefined);
  const proposalId = proposal.structuredContent.id;
  const comparison = await stdioClient.callTool({
    name: 'concresco_compare_contribution', arguments: { id: proposalId }
  });
  assert.equal(comparison.structuredContent.base.id, 'product-v1');
  const deniedDecision = await stdioClient.callTool({
    name: 'concresco_decide_contribution', arguments: {
      revision: proposal.structuredContent.revision, proposalId, status: 'adopted'
    }
  });
  assert.equal(JSON.parse(deniedDecision.content[0].text).code, 'forbidden');
  await runtime.stop();
  const restarted = await service(t, paths);
  const restartedApi = connectWorkspace({ ...env, CONCRESCO_URL: restarted.origin });
  const after = await restartedApi.snapshot();
  assert.equal(after.state.proposals.find(p => p.id === proposalId).author, 'research-agent');
  assert.equal(after.state.spaces[0].refs.find(r => r.itemId === 'product').versionId, 'product-v1');
  await restartedApi.decide(after.revision, { proposalId, status: 'adopted' });
  assert.equal((await restartedApi.snapshot()).state.spaces[0].refs.find(r => r.itemId === 'product').versionId,
    proposal.structuredContent.versionId);
});
