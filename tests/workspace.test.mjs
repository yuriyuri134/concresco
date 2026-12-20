import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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
  const localhostApi = connectWorkspace({ ...env, CONCRESCO_URL: restarted.origin.replace('127.0.0.1', 'localhost') });
  assert.equal((await localhostApi.snapshot()).revision, (await restartedApi.snapshot()).revision);
  const after = await restartedApi.snapshot();
  assert.equal(after.state.proposals.find(p => p.id === proposalId).author, 'research-agent');
  assert.equal(after.state.spaces[0].refs.find(r => r.itemId === 'product').versionId, 'product-v1');
  await restartedApi.decide(after.revision, { proposalId, status: 'adopted' });
  assert.equal((await restartedApi.snapshot()).state.spaces[0].refs.find(r => r.itemId === 'product').versionId,
    proposal.structuredContent.versionId);
});

test('MCP resources, prompts, revisions, relations and bounded calculations enforce permissions and decode URIs', async t => {
  const paths = await temporary(t);
  const runtime = await service(t, paths);
  const ownerToken = await createCredential(paths.access, 'calc-owner', allScopes);
  const readToken = await createCredential(paths.access, 'calc-reader', ['read']);
  const writeToken = await createCredential(paths.access, 'calc-writer', ['read', 'write']);
  const api = connectWorkspace({ CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: ownerToken });
  const seed = fixture();
  const specialId = '研究 1/alpha';
  seed.items.push({
    id: specialId, kind: 'research',
    versions: [{ id: 'special-v1', parent: null, title: 'Special URI record', body: 'Encoded ID check.', author: 'test', at: '2026-12-12T00:00:00.000Z' }]
  });
  const imported = await api.import(initialRevision, seed);

  const readClient = new Client({ name: 'mcp-read', version: '1' });
  t.after(() => readClient.close());
  await readClient.connect(new StreamableHTTPClientTransport(new URL('/mcp', runtime.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + readToken } }
  }));
  const listed = (await readClient.listResources()).resources.map(r => r.uri);
  const specialUri = 'concresco://workspace/records/' + encodeURIComponent(specialId);
  assert.ok(listed.includes('concresco://workspace/history'));
  assert.ok(listed.includes('concresco://workspace/schemas'));
  assert.ok(listed.includes(specialUri));
  const decodedResource = await readClient.readResource({ uri: specialUri });
  assert.equal(JSON.parse(decodedResource.contents[0].text).record.id, specialId);
  const historyRes = JSON.parse((await readClient.readResource({ uri: 'concresco://workspace/history' })).contents[0].text);
  assert.equal(historyRes.revision, imported.revision);
  assert.ok(historyRes.totalEvents >= 1);
  const schemasRes = JSON.parse((await readClient.readResource({ uri: 'concresco://workspace/schemas' })).contents[0].text);
  assert.deepEqual(schemasRes.calculations.operations, ['summary', 'multiplier']);
  const prompt = await readClient.getPrompt({ name: 'research_topic', arguments: { topic: 'Fiscal multiplier', recordId: 'econ-data' } });
  assert.match(prompt.messages[0].content.text, /Fiscal multiplier/);
  const historyTool = await readClient.callTool({ name: 'concresco_workspace_history', arguments: { limit: 5 } });
  assert.equal(historyTool.structuredContent.revision, imported.revision);
  const deniedCalc = await readClient.callTool({
    name: 'concresco_run_calculation',
    arguments: { revision: imported.revision, itemId: 'econ-data', versionId: 'econ-data-v1', operation: 'summary', columns: [1] }
  });
  assert.equal(deniedCalc.isError, true);
  assert.equal(JSON.parse(deniedCalc.content[0].text).code, 'forbidden');

  const writeClient = new Client({ name: 'mcp-writer', version: '1' });
  t.after(() => writeClient.close());
  await writeClient.connect(new StreamableHTTPClientTransport(new URL('/mcp', runtime.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + writeToken } }
  }));
  const revised = await writeClient.callTool({
    name: 'concresco_revise_record',
    arguments: {
      revision: imported.revision, itemId: 'product', parent: 'product-v1',
      title: 'Branch title', body: 'Independent branch body', note: 'Branch test'
    }
  });
  assert.equal(revised.isError, undefined);
  const related = await writeClient.callTool({
    name: 'concresco_create_relation',
    arguments: { revision: revised.structuredContent.revision, from: specialId, to: 'product', type: '参考' }
  });
  assert.equal(related.isError, undefined);
  const summary = await writeClient.callTool({
    name: 'concresco_run_calculation',
    arguments: { revision: related.structuredContent.revision, itemId: 'econ-data', versionId: 'econ-data-v1', operation: 'summary', columns: [1], spaceId: 'economics' }
  });
  assert.equal(summary.isError, undefined);
  assert.equal(summary.structuredContent.payload.run.operation, 'summary');
  assert.deepEqual(summary.structuredContent.payload.run.input, { itemId: 'econ-data', versionId: 'econ-data-v1' });
  const multiplier = await writeClient.callTool({
    name: 'concresco_run_calculation',
    arguments: { revision: summary.structuredContent.revision, itemId: 'econ-data', versionId: 'econ-data-v1', operation: 'multiplier', columns: [1, 2] }
  });
  assert.equal(multiplier.isError, undefined);
  assert.equal(multiplier.structuredContent.payload.run.operation, 'multiplier');
  assert.equal(multiplier.structuredContent.payload.rows.length, 3);
  const snap = await api.snapshot();
  assert.equal(snap.state.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'product').versionId, 'product-v1');
  assert.ok(snap.state.relations.some(r => r.id === related.structuredContent.id && r.type === '参考'));
  assert.ok(snap.state.relations.some(r => r.id === multiplier.structuredContent.relationId && r.to === 'econ-data'));
});

test('CLI backup, validate and import restore a workspace into a fresh instance', async t => {
  const sourcePaths = await temporary(t);
  const targetPaths = await temporary(t);
  const scratch = await mkdtemp(join(tmpdir(), 'concresco-cli-backup-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const source = await service(t, sourcePaths);
  const target = await service(t, targetPaths);
  const sourceToken = await createCredential(sourcePaths.access, 'backup-owner', allScopes);
  const targetToken = await createCredential(targetPaths.access, 'restore-owner', allScopes);
  const cliPath = fileURLToPath(new URL('../runtime/cli.js', import.meta.url));
  const sourceEnv = { ...process.env, CONCRESCO_URL: source.origin, CONCRESCO_TOKEN: sourceToken };
  const targetEnv = { ...process.env, CONCRESCO_URL: target.origin, CONCRESCO_TOKEN: targetToken };

  const sourceApi = connectWorkspace(sourceEnv);
  const imported = await sourceApi.import(initialRevision, fixture());
  const extra = await sourceApi.createRecord(imported.revision, mainRecord);
  const backupFile = join(scratch, 'workspace-backup.json');
  const inspectOut = JSON.parse((await exec(process.execPath, [cliPath, 'inspect'], { env: sourceEnv })).stdout);
  assert.equal(inspectOut.revision, extra.revision);
  const backupOut = JSON.parse((await exec(process.execPath, [cliPath, 'backup', backupFile], { env: sourceEnv })).stdout);
  assert.equal(backupOut.revision, extra.revision);

  const validateOut = JSON.parse((await exec(process.execPath, [cliPath, 'validate', backupFile], { env: targetEnv })).stdout);
  assert.equal(validateOut.additions.items, fixture().items.length + 1);
  assert.deepEqual(validateOut.conflicts, []);
  await exec(process.execPath, [cliPath, 'import', backupFile], { env: targetEnv });

  const original = await sourceApi.snapshot();
  const restored = await connectWorkspace(targetEnv).snapshot();
  assert.deepEqual(restored.state, original.state);
});

test('browserSave protects relations, structure proposals, structure head, and blocks forged external provenance', async t => {
  const { directory } = await temporary(t);
  const app = createWorkspace(await openStore(directory));
  const initialized = await app.import(owner, initialRevision, fixture());
  const current = await app.snapshot(owner);

  const deletedRelation = structuredClone(current.state);
  deletedRelation.relations.pop();
  await assert.rejects(app.browserSave(owner, initialized.revision, deletedRelation), { code: 'history_rewrite' });

  const rewrittenRelation = structuredClone(current.state);
  rewrittenRelation.relations[0].type = '篡改关系';
  await assert.rejects(app.browserSave(owner, initialized.revision, rewrittenRelation), { code: 'history_rewrite' });

  const withOpenStruct = structuredClone(current.state);
  const concrescoSpace = withOpenStruct.spaces.find(s => s.id === 'concresco');
  const newRevId = 'struct-rev-2';
  concrescoSpace.structure.revisions.push({
    id: newRevId, parent: concrescoSpace.structure.head, parts: [], reason: 'Propose empty layout',
    author: 'spoofed', at: '2026-12-12T00:00:00.000Z'
  });
  concrescoSpace.structure.proposals.push({ revisionId: newRevId, status: 'open' });
  const savedOpen = await app.browserSave(owner, initialized.revision, withOpenStruct);

  const deletedStructProposal = structuredClone(savedOpen.state);
  deletedStructProposal.spaces.find(s => s.id === 'concresco').structure.proposals.pop();
  await assert.rejects(app.browserSave(owner, savedOpen.revision, deletedStructProposal), { code: 'invalid_workspace' });
  deletedStructProposal.spaces.find(s => s.id === 'concresco').structure.revisions.pop();
  await assert.rejects(app.browserSave(owner, savedOpen.revision, deletedStructProposal), { code: 'history_rewrite' });

  const preDecidedStruct = structuredClone(savedOpen.state);
  const sPre = preDecidedStruct.spaces.find(s => s.id === 'concresco');
  sPre.structure.revisions.push({
    id: 'struct-rev-pre', parent: sPre.structure.head, parts: [], reason: 'Skip open',
    author: 'spoofed', at: '2026-12-12T00:00:00.000Z'
  });
  sPre.structure.proposals.push({
    revisionId: 'struct-rev-pre', status: 'kept', decidedBy: 'someone', decidedAt: '2026-12-12T00:00:00.000Z'
  });
  await assert.rejects(app.browserSave(owner, savedOpen.revision, preDecidedStruct), { code: 'history_rewrite' });

  const forgedSource = structuredClone(savedOpen.state);
  forgedSource.items[0].versions.push({
    id: 'forged-v2', parent: 'product-v1', title: 'Forged', body: 'Forged body', author: 'spoof', at: '2026-12-12T00:00:00.000Z'
  });
  forgedSource.proposals.push({
    id: 'forged-p1', spaceId: 'concresco', itemId: 'product', base: 'product-v1', next: 'forged-v2',
    reason: 'Spoofed GitHub origin', status: 'open', author: 'spoof', at: '2026-12-12T00:00:00.000Z',
    source: { type: 'github-pull-request', verified: true, url: 'https://github.com/example/test/pull/1' }
  });
  await assert.rejects(app.browserSave(owner, savedOpen.revision, forgedSource), { code: 'invalid_publication' });

  const adoptStruct = structuredClone(savedOpen.state);
  const sAdopt = adoptStruct.spaces.find(s => s.id === 'concresco');
  sAdopt.structure.head = newRevId;
  Object.assign(sAdopt.structure.proposals.find(p => p.revisionId === newRevId), {
    status: 'adopted', decidedBy: 'client-claim', decidedAt: '2026-12-12T00:00:00.000Z'
  });
  adoptStruct.relations.push({ id: 'rel-added', from: 'product', to: 'architecture', type: '补充关系' });
  const savedAdopted = await app.browserSave(owner, savedOpen.revision, adoptStruct);
  const adoptedProp = savedAdopted.state.spaces.find(s => s.id === 'concresco').structure.proposals
    .find(p => p.revisionId === newRevId);
  assert.equal(adoptedProp.decidedBy, owner.id);
  assert.equal(savedAdopted.state.spaces.find(s => s.id === 'concresco').structure.head, newRevId);

  const rolledBackHead = structuredClone(savedAdopted.state);
  rolledBackHead.spaces.find(s => s.id === 'concresco').structure.head = 'concresco-structure-v1';
  await assert.rejects(app.browserSave(owner, savedAdopted.revision, rolledBackHead), { code: 'history_rewrite' });

  const rewriteDecided = structuredClone(savedAdopted.state);
  rewriteDecided.spaces.find(s => s.id === 'concresco').structure.proposals
    .find(p => p.revisionId === newRevId).decidedBy = 'forged-actor';
  await assert.rejects(app.browserSave(owner, savedAdopted.revision, rewriteDecided), { code: 'history_rewrite' });

  const revised = await app.reviseRecord(owner, savedAdopted.revision, {
    itemId: 'product', parent: 'product-v1', title: 'Unproposed branch', body: 'Branch text'
  });
  const afterRevise = await app.snapshot(owner);

  const changedRefNoProposal = structuredClone(afterRevise.state);
  changedRefNoProposal.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'product').versionId = revised.versionId;
  await assert.rejects(app.browserSave(owner, afterRevise.revision, changedRefNoProposal), { code: 'history_rewrite' });

  const wrongItemAdopt = structuredClone(afterRevise.state);
  wrongItemAdopt.proposals.find(p => p.id === 'p-example').status = 'adopted';
  wrongItemAdopt.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'product').versionId = revised.versionId;
  await assert.rejects(app.browserSave(owner, afterRevise.revision, wrongItemAdopt), { code: 'history_rewrite' });

  const adoptWithoutRefUpdate = structuredClone(afterRevise.state);
  adoptWithoutRefUpdate.proposals.find(p => p.id === 'p-example').status = 'adopted';
  await assert.rejects(app.browserSave(owner, afterRevise.revision, adoptWithoutRefUpdate), { code: 'history_rewrite' });

  const silentUnlink = structuredClone(afterRevise.state);
  const cs = silentUnlink.spaces.find(s => s.id === 'concresco');
  cs.refs = cs.refs.filter(r => r.itemId !== 'gemini');
  await assert.rejects(app.browserSave(owner, afterRevise.revision, silentUnlink), { code: 'history_rewrite' });

  const silentLink = structuredClone(afterRevise.state);
  silentLink.spaces.find(s => s.id === 'concresco').refs.push({ itemId: 'transfer', versionId: 'transfer-v1' });
  await assert.rejects(app.browserSave(owner, afterRevise.revision, silentLink), { code: 'history_rewrite' });

  const mutatedKind = structuredClone(afterRevise.state);
  mutatedKind.items.find(i => i.id === 'product').kind = 'question';
  await assert.rejects(app.browserSave(owner, afterRevise.revision, mutatedKind), { code: 'history_rewrite' });

  const mutatedCreatedAt = structuredClone(afterRevise.state);
  mutatedCreatedAt.spaces.find(s => s.id === 'concresco').createdAt = '2026-01-01T00:00:00.000Z';
  await assert.rejects(app.browserSave(owner, afterRevise.revision, mutatedCreatedAt), { code: 'history_rewrite' });

  const validAdopt = structuredClone(afterRevise.state);
  validAdopt.proposals.find(p => p.id === 'p-example').status = 'adopted';
  validAdopt.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'architecture').versionId = 'architecture-v2';
  const savedValidAdopt = await app.browserSave(owner, afterRevise.revision, validAdopt);
  assert.equal(savedValidAdopt.state.proposals.find(p => p.id === 'p-example').decidedBy, owner.id);
  assert.equal(
    savedValidAdopt.state.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'architecture').versionId,
    'architecture-v2'
  );

  const staleBaseProposal = await app.propose(owner, savedValidAdopt.revision, {
    itemId: 'product', spaceId: 'concresco', base: 'product-v1',
    title: 'Second branch', body: 'Candidate', reason: 'Test stale base on browserSave'
  });
  const prop2 = await app.propose(owner, staleBaseProposal.revision, {
    itemId: 'product', spaceId: 'concresco', base: 'product-v1',
    title: 'Competing proposal', body: 'Candidate 2', reason: 'Competing'
  });
  const afterFirstAdopt = await app.decide(owner, prop2.revision, { proposalId: staleBaseProposal.id, status: 'adopted' });
  const beforeStale = await app.snapshot(owner);
  const adoptStale = structuredClone(beforeStale.state);
  adoptStale.proposals.find(p => p.id === prop2.id).status = 'adopted';
  adoptStale.spaces.find(s => s.id === 'concresco').refs.find(r => r.itemId === 'product').versionId = prop2.versionId;
  await assert.rejects(app.browserSave(owner, afterFirstAdopt.revision, adoptStale), { code: 'proposal_base_conflict' });
});

test('unreference enforces structure membership, permissions, and provenance across HTTP, CLI, and MCP', async t => {
  const paths = await temporary(t);
  const runtime = await service(t, paths);
  const ownerToken = await createCredential(paths.access, 'unlink-owner', allScopes);
  const readToken = await createCredential(paths.access, 'unlink-reader', ['read']);
  const writeToken = await createCredential(paths.access, 'unlink-writer', ['read', 'write']);
  const ownerApi = connectWorkspace({ CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: ownerToken });
  const cliPath = fileURLToPath(new URL('../runtime/cli.js', import.meta.url));
  const seeded = await ownerApi.import(initialRevision, fixture());

  await assert.rejects(
    ownerApi.unreference(seeded.revision, { spaceId: 'concresco', itemId: 'product' }),
    { code: 'reference_in_structure' }
  );

  const linked = await ownerApi.reference(seeded.revision, { spaceId: 'concresco', itemId: 'transfer', versionId: 'transfer-v1' });
  const readClient = new Client({ name: 'unlink-read', version: '1' });
  t.after(() => readClient.close());
  await readClient.connect(new StreamableHTTPClientTransport(new URL('/mcp', runtime.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + readToken } }
  }));
  const deniedUnlink = await readClient.callTool({
    name: 'concresco_unreference', arguments: { revision: linked.revision, spaceId: 'concresco', itemId: 'transfer' }
  });
  assert.equal(deniedUnlink.isError, true);
  assert.equal(JSON.parse(deniedUnlink.content[0].text).code, 'forbidden');

  const writeClient = new Client({ name: 'unlink-write', version: '1' });
  t.after(() => writeClient.close());
  await writeClient.connect(new StreamableHTTPClientTransport(new URL('/mcp', runtime.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + writeToken } }
  }));
  const unlinked = await writeClient.callTool({
    name: 'concresco_unreference', arguments: { revision: linked.revision, spaceId: 'concresco', itemId: 'transfer' }
  });
  assert.equal(unlinked.isError, undefined);
  const after = await ownerApi.snapshot();
  assert.equal(after.state.spaces.find(s => s.id === 'concresco').refs.some(r => r.itemId === 'transfer'), false);
  assert.equal(after.state.items.some(i => i.id === 'transfer'), true);
  assert.equal(after.state.events[0].author, 'unlink-writer');
  assert.match(after.state.events[0].text, /移出「.*」的空间引用/);

  const reLinked = await ownerApi.reference(after.revision, { spaceId: 'concresco', itemId: 'transfer', versionId: 'transfer-v1' });
  const scratch = await mkdtemp(join(tmpdir(), 'concresco-unlink-cli-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const payloadFile = join(scratch, 'unlink.json');
  await writeFile(payloadFile, JSON.stringify({ spaceId: 'concresco', itemId: 'transfer' }));
  await exec(process.execPath, [cliPath, 'unreference', payloadFile], {
    env: { ...process.env, CONCRESCO_URL: runtime.origin, CONCRESCO_TOKEN: ownerToken }
  });
  const afterCli = await ownerApi.snapshot();
  assert.notEqual(afterCli.revision, reLinked.revision);
  assert.equal(afterCli.state.spaces.find(s => s.id === 'concresco').refs.some(r => r.itemId === 'transfer'), false);
});

test('MCP responses cite immutable text and cannot use proposal privileges to append records',async t=>{
  const paths=await temporary(t);
  const runtime=await service(t,paths);
  const ownerToken=await createCredential(paths.access,'test-owner',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:runtime.origin,CONCRESCO_TOKEN:ownerToken});
  const {revision}=await api.import(initialRevision,fixture());
  const target=await api.createRecord(revision,{kind:'research',title:'Model',body:'one\r\ntwo'});
  async function clientFor(name,scopes){
    const token=await createCredential(paths.access,name,scopes);
    const client=new Client({name,version:'1'});
    t.after(()=>client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',runtime.origin),{
      requestInit:{headers:{Authorization:'Bearer '+token}}
    }));
    return client;
  }
  const read=await clientFor('tester-reader',['read','propose']);
  const writer=await clientFor('tester-writer',['read','write']);
  const replyTo={itemId:target.id,versionId:target.versionId,stance:'evidence',start:4,quote:'two'};
  const create={name:'concresco_create_record',arguments:{revision:target.revision,...mainRecord,replyTo}};
  assert.equal((await read.callTool(create)).isError,true);
  for(const wrong of [{quote:'one'},{start:99},{versionId:'unknown'}]){
    await assert.rejects(api.createRecord(target.revision,{...mainRecord,replyTo:{...replyTo,...wrong}}),
      error=>error.status===422);
  }
  const saved=await writer.callTool(create);
  assert.ok(saved.structuredContent?.id);
  const found=await read.callTool({name:'concresco_list_responses',arguments:{itemId:target.id,versionId:target.versionId}});
  assert.equal(found.structuredContent.total,1);
  assert.equal(found.structuredContent.replies[0].author,'tester-writer');
  assert.deepEqual((await api.record(saved.structuredContent.id)).record.versions[0].replyTo,replyTo);
});

test('a proposer can find a shared discussion and cite an earlier candidate without adopting',async t=>{
  const paths=await temporary(t);
  const running=await service(t,paths);
  const token=await createCredential(paths.access,'owner',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const seed=fixture();
  seed.spaces[1].refs.push({itemId:'architecture',versionId:'architecture-v1'});
  const {revision}=await api.import(initialRevision,seed);
  const agent=await createCredential(paths.access,'reviewer',['read','propose']);
  const client=new Client({name:'reviewer',version:'1'});
  t.after(()=>client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',running.origin),{
    requestInit:{headers:{Authorization:'Bearer '+agent}}
  }));
  const call=(name,args={})=>client.callTool({name:'concresco_'+name,arguments:args});
  const overview=(await call('workspace_overview')).structuredContent;
  assert.equal(overview.pending[0].id,'p-example');
  const other=(await call('read_space',{id:'economics'})).structuredContent;
  assert.equal(other.related[0].id,'p-example');
  assert.equal(other.contributions.length,0);
  const input={itemId:'architecture',base:'architecture-v1',spaceId:'concresco',revision,title:'New',body:'New idea',reason:'test'};
  const cite={versionId:'architecture-v2',stance:'补充',quote:'新增设计说明'};
  for(const c of [{...cite,quote:'不存在的引文'},{...cite,versionId:'product-v1'}]){
    assert.equal((await call('propose',{...input,citations:[c]})).isError,true);
  }
  const result=(await call('propose',{...input,citations:[cite]})).structuredContent;
  assert.deepEqual((await api.comparison(result.id)).proposal.citations,[cite]);
  const match = (await call('search', { query: 'New idea' })).structuredContent.records[0];
  assert.equal(match.versionId, result.versionId);
  const read = (await call('read_record', { id: match.id })).structuredContent;
  assert.deepEqual(read.continuation.adoptedIn, [
    { spaceId: 'concresco', versionId: 'architecture-v1' },
    { spaceId: 'economics', versionId: 'architecture-v1' }
  ]);
  assert.ok(read.continuation.openProposals.some(p =>
    p.proposalId === result.id && p.candidate === match.versionId && p.base === 'architecture-v1'));
  assert.equal(read.continuation.replyCount, 0);
  assert.equal(read.continuation.citationCount, 1);
  assert.deepEqual(read.continuation.citations[0], {
    proposalId: result.id, sourceVersionId: result.versionId,
    targetVersionId: cite.versionId, stance: cite.stance
  });
  const resumed = await client.getPrompt({ name: 'research_topic', arguments: { recordId: match.id } });
  assert.deepEqual(JSON.parse(resumed.messages[1].content.text),
    { recordId: match.id, revision: read.revision, ...read.continuation });
  assert.deepEqual((await api.snapshot()).state.spaces.map(s=>s.refs),seed.spaces.map(s=>s.refs));
});

import {accountInput} from './journey.mjs';

test('MCP journey provenance, branching, pinned sources and scope',async t=>{
  const paths=await temporary(t),running=await service(t,paths);
  const token=await createCredential(paths.access,'owner',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const agent=await createCredential(paths.access,'reviewer',['read','propose']);
  const client=new Client({name:'reviewer',version:'1'});
  t.after(()=>client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',running.origin),{
    requestInit:{headers:{Authorization:'Bearer '+agent}}
  }));
  const call=(name,args={})=>client.callTool({name:'concresco_'+name,arguments:args});
  const {revision}=await api.import(initialRevision,fixture());
  const [a,b]=accountInput.journey.steps;
  for(const steps of [[b,a],[a,a],[{...a,sources:[]}],[{...a,basis:'true'}],
    [{...a,sources:[{...a.sources[1],versionId:'product-v1'}]}],[a,{...b,parents:['origin','origin']}]]){
    const bad={...accountInput,journey:{...accountInput.journey,steps}};
    await assert.rejects(api.propose(revision,bad),{status:422});
    const state=fixture();
    state.items[0].versions[0].journey=bad.journey;
    assert.throws(()=>globalThis.ConcrescoDomain.validate(state));
  }
  const proposed=(await call('propose',{revision,...accountInput})).structuredContent;
  const result=await api.comparison(proposed.id);
  assert.deepEqual(result.candidate.journey,accountInput.journey);
  assert.equal(result.adoptedVersion,'product-v1');
  assert.equal(result.candidate.author,'reviewer');
  assert.equal((await api.search('分层抽样')).records[0].versionId,proposed.versionId);
  await assert.rejects(api.publicArtifact(proposed.id),{code:'unsupported_publication'});
  const target={itemId:'product',versionId:proposed.versionId,stance:'质疑'};
  await assert.rejects(api.createRecord(proposed.revision,{...mainRecord,replyTo:{...target,stepId:'unknown'}}),{status:422});
  const other=await api.propose(proposed.revision,{...accountInput,title:'另一种解释'});
  await api.decide(other.revision,{proposalId:proposed.id,status:'adopted'});
  const data=(await call('list_journeys',{sourceItemId:'architecture'})).structuredContent;
  assert.equal(data.total,2);
  assert.deepEqual(data.journeys.map(r=>r.adoptedIn),[[],['concresco']]);
  assert.equal((await call('workspace_overview')).structuredContent.journeyCount,2);
});

test('local trusted browser session unlocks loopback API without weakening MCP or explicit bearer scopes', async t => {
  const paths = await temporary(t);
  const running = await startServer({ ...paths, port: 0, localBrowser: true, localActor: 'local-browser-user' });
  t.after(() => new Promise(resolve => { running.server.close(resolve); running.server.closeAllConnections(); }));
  const readToken = await createCredential(paths.access, 'strict-reader', ['read']);

  assert.equal((await fetch(running.origin + '/api/v1/workspace')).status, 401);

  const indexRes = await fetch(running.origin + '/');
  assert.equal(indexRes.status, 200);
  const setCookie = indexRes.headers.get('set-cookie') || '';
  assert.match(setCookie, /^concresco_local_session=[^;]+;/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  assert.match(setCookie, /Path=\/api\/v1/i);
  const cookie = setCookie.split(';')[0];

  const workspaceRes = await fetch(running.origin + '/api/v1/workspace', { headers: { Cookie: cookie } });
  assert.equal(workspaceRes.status, 200);
  const initial = await workspaceRes.json();

  const createRes = await fetch(running.origin + '/api/v1/records', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' },
    body: JSON.stringify({ revision: initial.revision, data: mainRecord })
  });
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  const readBack = await (await fetch(running.origin + '/api/v1/records/' + encodeURIComponent(created.id), {
    headers: { Cookie: cookie }
  })).json();
  assert.equal(readBack.record.versions[0].author, 'local-browser-user');

  assert.equal((await fetch(running.origin + '/api/v1/workspace', {
    headers: { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' }
  })).status, 403);
  assert.equal((await fetch(running.origin + '/api/v1/workspace', {
    headers: { Cookie: cookie, Origin: 'http://evil.example' }
  })).status, 403);

  assert.equal((await fetch(running.origin + '/mcp', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
  })).status, 401);

  const escalated = await fetch(running.origin + '/api/v1/records', {
    method: 'POST',
    headers: { Cookie: cookie, Authorization: 'Bearer ' + readToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: created.revision, data: mainRecord })
  });
  assert.equal(escalated.status, 403);
  assert.equal((await escalated.json()).error, 'forbidden');

  const strictPaths = await temporary(t);
  const strictRunning = await startServer({ ...strictPaths, port: 0, localBrowser: false });
  t.after(() => new Promise(resolve => { strictRunning.server.close(resolve); strictRunning.server.closeAllConnections(); }));
  const strictIndex = await fetch(strictRunning.origin + '/');
  assert.equal(strictIndex.headers.get('set-cookie'), null);
  assert.equal((await fetch(strictRunning.origin + '/api/v1/workspace')).status, 401);
});

import '../src/packs.js';

test('world packs import idempotently and model/run/impact/bridges API & MCP enforce permissions', async t => {
  const paths = await temporary(t);
  const running = await service(t, paths);
  const ownerToken = await createCredential(paths.access, 'owner', allScopes);
  const readerToken = await createCredential(paths.access, 'reader', ['read']);
  const ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: ownerToken });
  const readerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: readerToken });

  const usPack = globalThis.ConcrescoPacks.usEconomyPack();
  const inqPack = globalThis.ConcrescoPacks.inquiryLabPack();
  const imp1 = await ownerApi.import(initialRevision, usPack);
  const imp1Again = await ownerApi.import(imp1.revision, usPack);
  assert.equal(imp1Again.revision, imp1.revision);
  const imp2 = await ownerApi.import(imp1.revision, inqPack);

  // Reader can evaluate models, read impact & bridges, but cannot save runs
  const evBoundary = await readerApi.evaluateModel({
    itemId: 'us-econ-sectors', versionId: 'us-econ-sectors-v1',
    params: { base: ['unincorporated', 'corporations'], scope: ['unincorporated', 'corporations', 'finance'], year: 2025 }
  });
  assert.deepEqual(evBoundary.result.current.flippedMetrics, ['资本账户', '金融账户']);
  await assert.rejects(readerApi.saveRun(imp2.revision, {
    modelItemId: 'us-econ-sectors', modelVersionId: 'us-econ-sectors-v1', params: { year: 2025 }
  }), { status: 403 });

  // MCP tools parity
  const client = new Client({ name: 'unified-mcp', version: '1' });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', running.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + ownerToken } }
  }));
  const call = (name, args = {}) => client.callTool({ name: 'concresco_' + name, arguments: args });

  const evalRes = (await call('evaluate_model', {
    itemId: 'us-econ-trade-flow', versionId: 'us-econ-trade-flow-v1',
    params: { assumptions: [4000, 3900] }
  })).structuredContent;
  assert.equal(evalRes.engine, 'constraint-flow');
  assert.equal(evalRes.result.delta, -100);

  const savedRun = (await call('save_run', {
    revision: imp2.revision,
    modelItemId: 'model-lamps',
    modelVersionId: 'model-lamps-v1',
    params: { enabled: [true, false] },
    title: '禁用关掉A运行快照',
    spaceId: 'inquiry-lab'
  })).structuredContent;
  assert.equal(savedRun.engine, 'state-model');
  assert.equal(savedRun.payload.result.different, false);

  const bridges1 = (await call('list_bridges')).structuredContent;
  assert.ok(bridges1.models.length >= 7);
  assert.ok(bridges1.mappings.length >= 2);
  assert.equal(bridges1.staleRuns.length, 0);

  // Revise model-lamps so the saved run becomes stale
  const revised = await ownerApi.reviseRecord(savedRun.revision, {
    itemId: 'model-lamps', parent: 'model-lamps-v1', title: '两盏灯 v2', body: '更新规则',
    payload: { ...globalThis.ConcrescoModels.lampsTemplate(), enabled: [true, true] }
  });
  assert.ok(revised.versionId);

  const impact = (await call('impact_analysis', { id: 'model-lamps' })).structuredContent;
  assert.equal(impact.staleRuns.length, 1);
  assert.equal(impact.staleRuns[0].itemId, savedRun.id);

  const bridges2 = (await call('list_bridges')).structuredContent;
  assert.equal(bridges2.staleRuns.length, 1);

  // Dynamic predicate boundary evaluation via MCP
  const predBoundary = (await call('evaluate_model', {
    itemId: 'us-econ-sectors', versionId: 'us-econ-sectors-v1',
    params: { year: 2025, predicate: 'capital * financial < 0' }
  })).structuredContent;
  assert.deepEqual(predBoundary.result.matchedIds, ['corporations']);
  assert.equal(predBoundary.result.predicateError, null);

  // Formula-model evaluate, save_run, revise -> stale detection via MCP
  const fmEval = (await call('evaluate_model', {
    itemId: 'model-multiplier-formula', versionId: 'model-multiplier-formula-v1',
    params: { values: { dG: 20, c: 0.8 } }
  })).structuredContent;
  assert.equal(fmEval.engine, 'formula-model');
  assert.equal(fmEval.result.outputs[1].value, 100);

  const fmRun = (await call('save_run', {
    revision: revised.revision,
    modelItemId: 'model-multiplier-formula',
    modelVersionId: 'model-multiplier-formula-v1',
    params: { values: { dG: 20, c: 0.8 } },
    title: '公式模型快照'
  })).structuredContent;
  assert.equal(fmRun.engine, 'formula-model');

  const fmRev = await ownerApi.reviseRecord(fmRun.revision, {
    itemId: 'model-multiplier-formula',
    parent: 'model-multiplier-formula-v1',
    title: '支出乘数公式模型 v2',
    body: '加入固定基数',
    payload: {
      type: 'formula-model', title: '支出乘数公式模型 v2',
      inputs: [
        { id: 'dG', label: '额外支出 ΔG', value: 10, min: 0, max: 100, step: 1 },
        { id: 'c', label: '边际消费倾向 c', value: 0.65, min: 0, max: 0.95, step: 0.05 }
      ],
      formulas: [{ id: 'dY', label: '产出变化', expr: 'dG / (1 - c) + 5' }]
    }
  });
  assert.ok(fmRev.versionId);
  const fmImpact = (await call('impact_analysis', { id: 'model-multiplier-formula' })).structuredContent;
  assert.ok(fmImpact.staleRuns.some(r => r.itemId === fmRun.id));
});
