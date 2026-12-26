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
  const self = new Client({name:'test-self',version:'1'});
  t.after(()=>self.close());
  await self.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL('../runtime/mcp.js', import.meta.url))],
    env:{CONCRESCO_URL:runtime.origin, CONCRESCO_TOKEN:proposalToken, CONCRESCO_MCP_PROFILE:'self'}
  }));
  const catalog=(await self.listTools()).tools;
  assert.equal(catalog.length,13);
  assert.deepEqual(catalog.filter(t=>!t.annotations.readOnlyHint).map(t=>t.name),['concresco_propose']);
  assert.ok(catalog.find(t=>t.name==='concresco_propose').inputSchema.properties.bundle);
  assert.ok(catalog.some(t=>t.name==='concresco_evaluate_model'));
  assert.ok(!(await self.callTool({name:'concresco_impact_analysis',arguments:{id:created.id}})).isError);
  assert.ok(!(await self.callTool({name:'concresco_list_bridges',arguments:{}})).isError);
  const record = await stdioClient.callTool({ name: 'concresco_read_record', arguments: { id: created.id } });
  assert.equal(record.structuredContent.record.versions[0].title, mainRecord.title);
  const proposal = await self.callTool({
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
  assert.match(setCookie, /Path=\/api(?:\/v1)?(?:;|$)/i);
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

test('MCP atomic proposal bundles materialize records, nullable tables, relations, placements and coexist across frameworks', async t => {
  const paths = await temporary(t);
  const running = await service(t, paths);
  const ownerToken = await createCredential(paths.access, 'owner', allScopes);
  const proposerToken = await createCredential(paths.access, 'muse-pilot', ['read', 'propose']);
  const ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: ownerToken });
  const seed = fixture();
  const { revision: baseRev } = await ownerApi.import(initialRevision, seed);

  async function mcpClient(name, token) {
    const c = new Client({ name, version: '1' });
    t.after(() => c.close());
    await c.connect(new StreamableHTTPClientTransport(new URL('/mcp', running.origin), {
      requestInit: { headers: { Authorization: 'Bearer ' + token } }
    }));
    return (tool, args = {}) => c.callTool({ name: 'concresco_' + tool, arguments: args });
  }
  const muse = await mcpClient('muse-pilot', proposerToken);
  const owner = await mcpClient('owner', ownerToken);

  const schemaRes = await owner('workspace_overview');
  assert.ok(schemaRes.structuredContent.revision);

  const tableWithMissing = {
    type: 'table',
    columns: [
      { name: '行业', type: 'text' },
      { name: '增加值（十亿美元）', type: 'number' },
      { name: '非农就业（千人）', type: 'number' }
    ],
    rows: [
      ['房地产、租赁', 4230, 2450],
      ['采矿', 398.7, null],
      ['农林渔猎', 255.9, null]
    ],
    meta: {
      source: 'BEA / BLS',
      edition: '2025',
      coverage: '示例子集',
      missingNotes: 'BLS 非农口径不含农业，采矿未拆出伐木，故标为 null 而非 0',
      nonAdditive: true,
      units: '十亿美元 / 千人'
    }
  };

  const beforeSnap = await ownerApi.snapshot();
  const bundleInput = {
    revision: beforeSnap.revision,
    spaceId: 'economics',
    title: '美国经济行业试点包',
    reason: '将大杂烩拆为原子对象、显式关系与含缺失声明的底表',
    bundle: {
      records: [
        { ref: 're', kind: 'object', title: '房地产、租赁（NAICS 53）', body: '含估算租金，占 GDP 13.7%。' },
        { ref: 'mining', kind: 'object', title: '采矿（NAICS 21）', body: '非农就业单列缺失。' },
        { ref: 'agri', kind: 'object', title: '农林渔猎（NAICS 11）', body: '非农口径不覆盖农业。' }
      ],
      updates: [
        {
          itemId: 'econ-data',
          base: 'econ-data-v1',
          title: '行业增加值与就业对照',
          body: '保留缺失值为 null。',
          payload: tableWithMissing
        }
      ],
      relations: [
        { from: 're', to: 'econ-data', framework:'NAICS', conditions:'2025 only', basis:'BEA-unique-probe', type: '数据来源' },
        { from: 'ref:mining', to: 'econ-data', type: '数据来源' },
        { from: 'agri', to: 'economy', type: '属于经济体' }
      ],
      placements: [
        { partId: 'econ-scope', member: 're' },
        { partId: 'econ-scope', member: 'mining' },
        { partId: 'econ-scope', member: 'agri' }
      ],
      checks: [
        '为什么采矿和农林渔猎的非农就业列是缺失而不是 0？',
        '房地产在经济体中属于哪个结构部分？'
      ]
    }
  };

  // Muse (read+propose) can submit a bundle proposal, cannot decide or create directly.
  const proposedRes = await muse('propose', bundleInput);
  assert.equal(proposedRes.isError, undefined);
  const prop = proposedRes.structuredContent;
  assert.equal(prop.kind, 'bundle');
  assert.equal(prop.status, 'open');
  assert.deepEqual(prop.counts, { records: 3, updates: 1, relations: 3, placements: 3, checks: 2 });

  const hits = (await muse('search',{query:'BEA-unique-probe'})).structuredContent;
  assert.equal(hits.candidates[0].proposalId, prop.id);
  assert.equal(hits.candidates[0].records[0].ref,'re');
  assert.equal(hits.total,0);
  // While open, workspace items, relations, refs, and structure remain completely untouched.
  const whileOpen = await ownerApi.snapshot();
  assert.equal(whileOpen.state.items.length, beforeSnap.state.items.length);
  assert.equal(whileOpen.state.relations.length, beforeSnap.state.relations.length);
  assert.equal(whileOpen.state.spaces.find(s => s.id === 'economics').refs.length, beforeSnap.state.spaces.find(s => s.id === 'economics').refs.length);

  // Compare returns full resolved bundle details.
  const cmp = (await muse('compare_contribution', { id: prop.id })).structuredContent;
  assert.equal(cmp.records.length, 3);
  assert.equal(cmp.updates[0].stale, false);
  assert.equal(cmp.relations[0].fromTitle, '房地产、租赁（NAICS 53）');
  assert.equal(cmp.checks.length, 2);

  // overview surfaces open bundle without crashing.
  const ov = (await muse('workspace_overview')).structuredContent;
  assert.ok(ov.pending.some(p => p.id === prop.id && p.kind === 'bundle'));

  // read/propose cannot adopt or bypass via create_record.
  assert.equal((await muse('decide_contribution', { revision: whileOpen.revision, proposalId: prop.id, status: 'adopted' })).isError, true);
  assert.equal((await muse('create_record', { revision: whileOpen.revision, ...mainRecord })).isError, true);

  // Reject invalid bundle (duplicate ref / unknown part without partName).
  assert.equal((await muse('propose', {
    revision: whileOpen.revision,
    spaceId: 'economics',
    reason: 'bad part',
    bundle: { records: [{ ref: 'dup', kind: 'object', title: 'X', body: 'x' }], placements: [{ partId: 'missing-part', member: 'dup' }] }
  })).isError, true);

  // Owner rejects/keeps a second dummy bundle -> zero side effects.
  const dummy = (await muse('propose', {
    revision: whileOpen.revision,
    spaceId: 'economics',
    reason: 'discard me',
    bundle: { records: [{ kind: 'observation', title: '临时观察', body: '不应落库' }] }
  })).structuredContent;
  const kept = (await owner('decide_contribution', { revision: dummy.revision, proposalId: dummy.id, status: 'kept' })).structuredContent;
  assert.equal(kept.status, 'kept');
  assert.equal((await ownerApi.snapshot()).state.items.some(i => i.versions[0].title === '临时观察'), false);

  // Owner adopts the US Economy bundle atomically.
  const adoptedRes = (await owner('decide_contribution', { revision: kept.revision, proposalId: prop.id, status: 'adopted' })).structuredContent;
  assert.equal(adoptedRes.status, 'adopted');
  assert.equal(adoptedRes.adopted.records.length, 3);
  assert.equal(adoptedRes.adopted.updates.length, 1);
  assert.equal(adoptedRes.adopted.relationIds.length, 3);
  assert.ok(adoptedRes.adopted.structureRevisionId);

  const afterAdopt = await ownerApi.snapshot();
  const econSpace = afterAdopt.state.spaces.find(s => s.id === 'economics');
  const econDataRef = econSpace.refs.find(r => r.itemId === 'econ-data');
  const econDataVer = afterAdopt.state.items.find(i => i.id === 'econ-data').versions.find(v => v.id === econDataRef.versionId);
  assert.equal(econDataVer.payload.rows[1][2], null);
  assert.equal(econDataVer.payload.meta.nonAdditive, true);
  assert.equal(afterAdopt.state.items.length, beforeSnap.state.items.length + 3);
  assert.equal(afterAdopt.state.relations.length, beforeSnap.state.relations.length + 3);
  const reId = adoptedRes.adopted.records.find(r => r.ref === 're').itemId;
  const link = afterAdopt.state.relations.find(r=>r.from===reId && r.basis==='BEA-unique-probe');
  assert.equal(link.framework,'NAICS');
  assert.equal(link.conditions,'2025 only');
  assert.equal((await muse('search',{query:'BEA-unique-probe'})).structuredContent.candidateTotal,0);
  const miningId = adoptedRes.adopted.records.find(r => r.ref === 'mining').itemId;
  const headParts = econSpace.structure.revisions.find(r => r.id === econSpace.structure.head).parts;
  assert.ok(headParts.find(pt => pt.id === 'econ-scope').members.includes(reId));

  // Multi-framework coexistence: second bundle adds a SECOND framework part & relation over existing records (zero duplicates).
  const fw2 = (await muse('propose', {
    revision: afterAdopt.revision,
    spaceId: 'economics',
    title: '产业链视角叠加框架',
    reason: '同一批行业实体共存于第二种关系组织框架',
    bundle: {
      relations: [{ from: reId, to: miningId, type: '建材上游依赖' }],
      placements: [
        { partId: 'value-chain', partName: '产业链视角', partNote: '与国民账户视角并存', member: reId, entry: true },
        { partId: 'value-chain', member: miningId }
      ]
    }
  })).structuredContent;
  const fw2Adopted = (await owner('decide_contribution', { revision: fw2.revision, proposalId: fw2.id, status: 'adopted' })).structuredContent;
  assert.equal(fw2Adopted.adopted.records.length, 0);
  const finalSnap = await ownerApi.snapshot();
  assert.equal(finalSnap.state.items.length, afterAdopt.state.items.length);
  const finalParts = finalSnap.state.spaces.find(s => s.id === 'economics').structure.revisions.find(r => r.id === finalSnap.state.spaces.find(s => s.id === 'economics').structure.head).parts;
  assert.ok(finalParts.find(pt => pt.id === 'econ-scope').members.includes(reId));
  assert.ok(finalParts.find(pt => pt.id === 'value-chain').members.includes(reId));
  assert.equal(finalParts.find(pt => pt.id === 'value-chain').entryId, reId);

  // Stale base conflict (409) when a bundle targets an already-superseded version.
  const staleBundle = (await muse('propose', {
    revision: finalSnap.revision,
    spaceId: 'economics',
    reason: 'old base',
    bundle: { updates: [{ itemId: 'econ-data', base: 'econ-data-v1', title: '旧基线', body: 'should fail' }] }
  }));
  assert.equal(staleBundle.isError, true);

  // browserSave continues working cleanly after bundle adoption.
  const saveRes = await fetch(running.origin + '/api/v1/workspace', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + ownerToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: finalSnap.revision, data: finalSnap.state })
  });
  assert.equal(saveRes.status, 200);
  const savedAfter = await saveRes.json();
  assert.equal(savedAfter.revision, finalSnap.revision);
});

test('dependency-marked bundle relations materialize, drive impact analysis, and reject invalid marks', async t => {
  const paths = await temporary(t);
  const app = createWorkspace(await openStore(paths.directory));
  const seeded = await app.import(owner, initialRevision, fixture());

  // Invalid marks are rejected at the write door, before any state change.
  await assert.rejects(
    app.createRelation(owner, seeded.revision, { from: 'product', to: 'architecture', type: 'nipa:x', dependency: 'yes' }),
    { code: 'invalid_input' });
  await assert.rejects(
    app.createRelation(owner, seeded.revision, { from: 'product', to: 'architecture', type: 'nipa:x', dependencyDirection: 'to-depends-on-from' }),
    { code: 'invalid_input' });
  await assert.rejects(
    app.propose(owner, seeded.revision, {
      spaceId: 'economics', title: 'bad mark', reason: 'test',
      bundle: { relations: [{ from: 'product', to: 'architecture', type: 'nipa:x', dependency: 1 }] }
    }),
    { code: 'invalid_input' });

  const prop = await app.propose(owner, seeded.revision, {
    spaceId: 'economics', title: 'dependency marks', reason: 'impact visibility',
    bundle: {
      records: [
        { ref: 'hh', kind: 'object', title: '家庭部门', body: 'households' },
        { ref: 'firm', kind: 'object', title: '企业部门', body: 'firms' }
      ],
      relations: [
        { from: 'hh', to: 'firm', type: 'nipa:consumption', framework: 'NIPA', dependency: true, dependencyDirection: 'to-depends-on-from' },
        { from: 'firm', to: 'hh', type: 'io:labor-input', framework: 'IO' }
      ]
    }
  });
  const decided = await app.decide(owner, prop.revision, { proposalId: prop.id, status: 'adopted' });
  const hhId = decided.adopted.records.find(r => r.ref === 'hh').itemId;
  const firmId = decided.adopted.records.find(r => r.ref === 'firm').itemId;
  const snap = await app.snapshot(owner);
  const marked = snap.state.relations.find(r => r.type === 'nipa:consumption');
  assert.equal(marked.dependency, true);
  assert.equal(marked.dependencyDirection, 'to-depends-on-from');
  assert.equal(snap.state.relations.find(r => r.type === 'io:labor-input').dependency, undefined);

  const impact = await app.impact(owner, hhId);
  const firmEntry = impact.affected.find(a => a.itemId === firmId);
  assert.ok(firmEntry);
  assert.equal(firmEntry.via, 'nipa:consumption');
  assert.equal(firmEntry.dependency, true);
  assert.equal((await app.impact(owner, firmId)).affected.some(a => a.itemId === hhId), false);

  // A marked relation is not deduplicated into an identical unmarked one.
  const before = (await app.snapshot(owner)).state.relations.length;
  const unmarked = await app.createRelation(owner, snap.revision,
    { from: hhId, to: firmId, type: 'nipa:consumption', framework: 'NIPA' });
  assert.notEqual(unmarked.id, marked.id);
  assert.equal((await app.snapshot(owner)).state.relations.length, before + 1);
});

test('controlled self-loops, list_relations filters/pagination, impact depth/selfLoops, and bundle partLinks work end-to-end', async t => {
  const paths = await temporary(t);
  const app = createWorkspace(await openStore(paths.directory));
  const seeded = await app.import(owner, initialRevision, fixture());

  // 1. Self-loop without conditions or basis is rejected on both createRelation and bundle propose.
  await assert.rejects(
    app.createRelation(owner, seeded.revision, { from: 'economy', to: 'economy', type: 'io:intermediate-input' }),
    { code: 'invalid_relation' });
  await assert.rejects(
    app.propose(owner, seeded.revision, {
      spaceId: 'economics', title: 'bare self loop', reason: 'should fail',
      bundle: { relations: [{ from: 'economy', to: 'economy', type: 'io:intermediate-input', framework: 'io' }] }
    }),
    { code: 'invalid_relation' });

  // 2. Controlled self-loop with conditions/basis + framework succeeds and round-trips context fields.
  const selfProp = await app.propose(owner, seeded.revision, {
    spaceId: 'economics', title: 'io self loop', reason: 'intermediate input cycle',
    bundle: {
      relations: [{
        from: 'economy', to: 'economy', type: 'io:intermediate-input',
        framework: 'io', conditions: '产业间中间购买', basis: 'BEA 投入产出表主对角线'
      }]
    }
  });
  const selfDecided = await app.decide(owner, selfProp.revision, { proposalId: selfProp.id, status: 'adopted' });
  const impact = await app.impact(owner, 'economy');
  assert.equal(impact.selfLoops.length, 1);
  assert.equal(impact.selfLoops[0].framework, 'io');
  assert.equal(impact.selfLoops[0].conditions, '产业间中间购买');
  assert.equal(impact.selfLoops[0].basis, 'BEA 投入产出表主对角线');
  assert.equal(impact.affected.every(a => typeof a.depth === 'number' && a.depth >= 1), true);

  // 3. bundle.partLinks connects existing parts as an acyclic DAG and rejects cycles / unknown parts.
  const head = (await app.snapshot(owner)).state.spaces.find(s => s.id === 'economics').structure.revisions.at(-1);
  const pA = head.parts[0].id;
  const pB = head.parts[1].id;
  await assert.rejects(
    app.propose(owner, selfDecided.revision, {
      spaceId: 'economics', title: 'bad partLink', reason: 'missing',
      bundle: { partLinks: [{ parentPartId: pA, childPartId: 'nonexistent-part' }] }
    }),
    { code: 'invalid_bundle' });
  await assert.rejects(
    app.propose(owner, selfDecided.revision, {
      spaceId: 'economics', title: 'cycle partLink', reason: 'cycle',
      bundle: { partLinks: [{ parentPartId: pB, childPartId: pA }] }
    }),
    { code: 'invalid_bundle' });

  const linkProp = await app.propose(owner, selfDecided.revision, {
    spaceId: 'economics', title: 'new child part', reason: 'attach new part',
    bundle: {
      placements: [{ partId: 'sub-io', partName: 'IO 子部分', member: 'economy' }],
      partLinks: [{ parentPartId: pA, childPartId: 'sub-io' }]
    }
  });
  const linked = await app.decide(owner, linkProp.revision, { proposalId: linkProp.id, status: 'adopted' });
  assert.ok(linked.adopted.structureRevisionId);
  const afterSpace = (await app.snapshot(owner)).state.spaces.find(s => s.id === 'economics');
  const afterHead = afterSpace.structure.revisions.find(r => r.id === afterSpace.structure.head);
  assert.ok(afterHead.parts.find(p => p.id === pA).children.includes('sub-io'));

  // 4. concresco_list_relations filters and deterministic pagination via real HTTP MCP endpoint.
  const token = await createCredential(paths.access, 'test-reader', ['read']);
  const running = await service(t, paths);
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(running.origin + '/mcp'), {
    requestInit: { headers: { Authorization: 'Bearer ' + token } }
  }));
  try {
    const p1 = JSON.parse((await client.callTool({ name: 'concresco_list_relations', arguments: { limit: 3, offset: 0 } })).content[0].text);
    const p2 = JSON.parse((await client.callTool({ name: 'concresco_list_relations', arguments: { limit: 3, offset: 3 } })).content[0].text);
    assert.equal(p1.returned, 3);
    assert.equal(p1.truncated, true);
    assert.equal(p1.nextOffset, 3);
    assert.equal(p1.total, p2.total);
    assert.equal(p1.relations.some(r => p2.relations.some(x => x.id === r.id)), false);

    const byFw = JSON.parse((await client.callTool({ name: 'concresco_list_relations', arguments: { framework: 'io', typePrefix: 'io:', spaceId: 'economics' } })).content[0].text);
    assert.equal(byFw.total, 1);
    assert.equal(byFw.truncated, false);
    assert.equal(byFw.nextOffset, null);
    assert.equal(byFw.relations[0].framework, 'io');
    assert.equal(byFw.relations[0].conditions, '产业间中间购买');
    assert.equal(byFw.relations[0].basis, 'BEA 投入产出表主对角线');
  } finally {
    await client.close();
  }
});

test('bundle relationUpdates patch relation context in place without a parallel edge', async t => {
  const paths = await temporary(t);
  const app = createWorkspace(await openStore(paths.directory));
  const seeded = await app.import(owner, initialRevision, fixture());

  const created = await app.createRelation(owner, seeded.revision,
    { from: 'product', to: 'architecture', type: 'nipa:consumption' });
  const countBefore = (await app.snapshot(owner)).state.relations.length;
  assert.equal((await app.impact(owner, 'product')).affected.some(a => a.itemId === 'architecture'), false);

  // Unknown target, duplicate target, and empty patch are rejected at proposal time.
  await assert.rejects(app.propose(owner, created.revision, {
    spaceId: 'economics', title: 'bad target', reason: 'test',
    bundle: { relationUpdates: [{ relationId: 'no-such-relation', set: { dependency: true } }] }
  }), { code: 'invalid_bundle' });
  await assert.rejects(app.propose(owner, created.revision, {
    spaceId: 'economics', title: 'duplicate target', reason: 'test',
    bundle: { relationUpdates: [
      { relationId: created.id, set: { dependency: true } },
      { relationId: created.id, set: { framework: 'NIPA' } }
    ] }
  }), { code: 'invalid_bundle' });
  await assert.rejects(app.propose(owner, created.revision, {
    spaceId: 'economics', title: 'empty patch', reason: 'test',
    bundle: { relationUpdates: [{ relationId: created.id, set: {} }] }
  }), { code: 'invalid_input' });

  const prop = await app.propose(owner, created.revision, {
    spaceId: 'economics', title: 'mark existing relation', reason: 'dependency backfill',
    bundle: { relationUpdates: [{
      relationId: created.id,
      base: { dependency: null, dependencyDirection: null },
      set: { dependency: true, dependencyDirection: 'to-depends-on-from', framework: 'NIPA' }
    }] }
  });
  assert.equal(prop.counts.relationUpdates, 1);
  const comparison = await app.comparison(owner, prop.id);
  assert.equal(comparison.relationUpdates[0].relation.type, 'nipa:consumption');
  assert.deepEqual(comparison.relationUpdates[0].relation.current, {});

  const decided = await app.decide(owner, prop.revision, { proposalId: prop.id, status: 'adopted' });
  assert.deepEqual(decided.adopted.relationUpdates, [{
    relationId: created.id,
    before: {},
    after: { framework: 'NIPA', dependency: true, dependencyDirection: 'to-depends-on-from' }
  }]);
  const snap = await app.snapshot(owner);
  assert.equal(snap.state.relations.length, countBefore);
  const marked = snap.state.relations.find(r => r.id === created.id);
  assert.equal(marked.dependency, true);
  assert.equal(marked.dependencyDirection, 'to-depends-on-from');
  const impact = await app.impact(owner, 'product');
  assert.equal(impact.affected.find(a => a.itemId === 'architecture')?.via, 'nipa:consumption');

  // A stale base (context changed since the proposer saw it) conflicts.
  await assert.rejects(app.propose(owner, snap.revision, {
    spaceId: 'economics', title: 'stale base', reason: 'test',
    bundle: { relationUpdates: [{
      relationId: created.id,
      base: { dependency: null },
      set: { dependencyDirection: 'from-depends-on-to' }
    }] }
  }), { code: 'proposal_base_conflict' });

  // Null clears fields; direction cannot outlive the dependency mark.
  const clear = await app.propose(owner, snap.revision, {
    spaceId: 'economics', title: 'clear mark', reason: 'test',
    bundle: { relationUpdates: [{
      relationId: created.id,
      base: { dependency: true, dependencyDirection: 'to-depends-on-from' },
      set: { dependency: null, dependencyDirection: null }
    }] }
  });
  const cleared = await app.decide(owner, clear.revision, { proposalId: clear.id, status: 'adopted' });
  const after = (await app.snapshot(owner)).state.relations.find(r => r.id === created.id);
  assert.equal(after.dependency, undefined);
  assert.equal(after.dependencyDirection, undefined);
  assert.equal(after.framework, 'NIPA');
  assert.ok(cleared.adopted.relationUpdates[0].before.dependency);

  // Clearing the context that legitimizes a self-loop is rejected.
  const loop = await app.createRelation(owner, cleared.revision,
    { from: 'economy', to: 'economy', type: 'io:intermediate-input', conditions: '产业间中间购买' });
  await assert.rejects(app.propose(owner, loop.revision, {
    spaceId: 'economics', title: 'bare the loop', reason: 'test',
    bundle: { relationUpdates: [{ relationId: loop.id, set: { conditions: null } }] }
  }), { code: 'invalid_relation' });
});
