import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCredential, allScopes } from '../runtime/access.js';
import { startServer } from '../runtime/server.js';
import { openStore } from '../runtime/store.js';
import { createWorkspace } from '../runtime/workspace.js';

const admin = { id: 'Owner', scopes: allScopes };
const reader = { id: 'Reader', scopes: ['read'] };
const proposer = { id: 'Proposer', scopes: ['read', 'propose'] };

test('Dirty Dozen security, epistemic preservation, and pre-import backup invariants', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'concresco-dirty12-'));
  const accessDir = join(dir, 'access');
  const readToken = await createCredential(accessDir, 'Reader', ['read']);
  const store = await openStore(join(dir, 'workspace'));
  const ws = createWorkspace(store);
  const { server: srv, origin: base } = await startServer({ directory: join(dir, 'workspace'), access: accessDir, port: 0, localBrowser: false });
  try {
    // 1. Unauthenticated request blocked (401)
    assert.equal((await fetch(`${base}/api/v1/workspace`)).status, 401);

    // 2. Read-only bearer token blocked from write/propose/backup/publish (403)
    const roHeaders = { Authorization: `Bearer ${readToken}`, 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${base}/api/v1/workspace`, { headers: roHeaders })).status, 200);
    const snap0 = await ws.snapshot(admin);
    for (const ep of ['/api/v1/records', '/api/v1/contributions', '/api/v1/migration/preview']) {
      const res = await fetch(`${base}${ep}`, {
        method: 'POST',
        headers: roHeaders,
        body: JSON.stringify({ revision: snap0.revision, data: {} })
      });
      assert.equal(res.status, 403, `expected 403 on ${ep}`);
    }
    await assert.rejects(() => ws.createRecord(reader, snap0.revision, { kind: 'research', title: 'x', body: 'y' }), e => e.status === 403);

    // Seed space + record
    const sp = await ws.createSpace(admin, snap0.revision, { name: '安全测试', description: 'desc' });
    const rec = await ws.createRecord(admin, sp.revision, {
      kind: 'research',
      title: '基线记录',
      body: '原文',
      spaceId: sp.id,
      epistemic: { origin: 'user_input', verification: 'externally_grounded', adoption: 'adopted', condition: '2026 测试范围' }
    });
    const rec2 = await ws.createRecord(admin, rec.revision, { kind: 'observation', title: '另一条', body: 'obs', spaceId: sp.id });

    // 3. Shadow field injection rejected (422) on createRecord, createRelation, propose, decide
    await assert.rejects(() => ws.createRecord(admin, rec2.revision, { kind: 'research', title: 't', body: 'b', isAdmin: true }), e => e.status === 422);
    await assert.rejects(() => ws.createRelation(admin, rec2.revision, { from: rec.id, to: rec2.id, type: '依据', isAdmin: true }), e => e.status === 422);
    await assert.rejects(() => ws.propose(proposer, rec2.revision, { spaceId: sp.id, itemId: rec.id, base: rec.versionId, title: 't', body: 'b', reason: 'r', isAdmin: true }), e => e.status === 422);
    await assert.rejects(() => ws.decide(admin, rec2.revision, { proposalId: 'nope', status: 'adopted', isAdmin: true }), e => e.status === 422);

    // 4. Immutable item.kind & existing version rewrite blocked in browserSave (422 history_rewrite)
    const cur = await ws.snapshot(admin);
    const badKind = structuredClone(cur.state);
    badKind.items.find(i => i.id === rec.id).kind = 'object';
    await assert.rejects(() => ws.browserSave(admin, cur.revision, badKind), e => e.status === 422 && e.code === 'history_rewrite');

    const badVer = structuredClone(cur.state);
    badVer.items.find(i => i.id === rec.id).versions[0].body = 'tampered';
    await assert.rejects(() => ws.browserSave(admin, cur.revision, badVer), e => e.status === 422 && e.code === 'history_rewrite');

    // 5. Immutable relation deletion/tampering blocked in browserSave (422 history_rewrite)
    const rel = await ws.createRelation(admin, cur.revision, { from: rec2.id, to: rec.id, type: '冲突', framework: 'F1' });
    const withRel = await ws.snapshot(admin);
    const dropRel = structuredClone(withRel.state);
    dropRel.relations = [];
    await assert.rejects(() => ws.browserSave(admin, withRel.revision, dropRel), e => e.status === 422 && e.code === 'history_rewrite');

    // 6. Forged external publication provenance blocked in browserSave (422)
    const forged = structuredClone(withRel.state);
    forged.proposals.push({
      id: 'forged-prop',
      spaceId: sp.id,
      itemId: rec.id,
      base: rec.versionId,
      next: 'v-forged',
      reason: 'fake',
      status: 'open',
      author: 'Owner',
      at: new Date().toISOString(),
      source: { type: 'github-pull-request', verified: true, digest: 'a'.repeat(64) }
    });
    forged.items.find(i => i.id === rec.id).versions.push({
      id: 'v-forged', parent: rec.versionId, title: 'f', body: 'f', author: 'Owner', at: new Date().toISOString()
    });
    await assert.rejects(() => ws.browserSave(admin, withRel.revision, forged), e => e.status === 422);

    // 7. Oversized title/body/relation context rejected (422)
    await assert.rejects(() => ws.createRecord(admin, rel.revision, { kind: 'research', title: 'a'.repeat(200), body: 'ok' }), e => e.status === 422);
    await assert.rejects(() => ws.createRecord(admin, rel.revision, { kind: 'research', title: 'ok', body: 'a'.repeat(50_001) }), e => e.status === 422);
    await assert.rejects(() => ws.createRelation(admin, rel.revision, { from: rec.id, to: rec2.id, type: '依据', framework: 'f'.repeat(250) }), e => e.status === 422);

    // 8. Invalid epistemic enum or unknown shadow key rejected (422)
    await assert.rejects(() => ws.createRecord(admin, rel.revision, {
      kind: 'research', title: 'bad-ep', body: 'b', epistemic: { origin: 'ghost' }
    }), e => e.status === 422);
    await assert.rejects(() => ws.createRecord(admin, rel.revision, {
      kind: 'research', title: 'bad-ep2', body: 'b', epistemic: { origin: 'ai_synthesis', verifiedByAdmin: true }
    }), e => e.status === 422);

    // 9. Cross-origin Origin header spoofing blocked (403 invalid_origin)
    const spoofRes = await fetch(`${base}/api/v1/workspace`, {
      headers: { Authorization: `Bearer ${readToken}`, Origin: 'https://evil.example' }
    });
    assert.equal(spoofRes.status, 403);
    assert.equal((await spoofRes.json()).error, 'invalid_origin');

    // 10. Stale revision optimistic lock conflict enforced (409 revision_conflict)
    await assert.rejects(() => ws.createRecord(admin, snap0.revision, { kind: 'research', title: 'stale', body: 'b' }), e => e.status === 409 && e.code === 'revision_conflict');

    // 11. Proposal adoption preserves original epistemic origin & verification while setting adoption='adopted'
    const prop = await ws.propose(proposer, rel.revision, {
      spaceId: sp.id,
      itemId: rec.id,
      base: rec.versionId,
      title: '候选新版本',
      body: '新正文',
      reason: 'AI 综合修订',
      epistemic: { origin: 'ai_synthesis', verification: 'unverified', condition: '仅限 Q4' }
    });
    const beforeDecide = await ws.record(admin, rec.id);
    assert.equal(beforeDecide.record.versions.find(v => v.id === prop.versionId).epistemic.adoption, 'candidate');

    const decided = await ws.decide(admin, prop.revision, { proposalId: prop.id, status: 'adopted' });
    const afterDecide = await ws.record(admin, rec.id);
    const adoptedVer = afterDecide.record.versions.find(v => v.id === prop.versionId);
    assert.deepEqual(adoptedVer.epistemic, {
      origin: 'ai_synthesis',
      verification: 'unverified',
      adoption: 'adopted',
      condition: '仅限 Q4'
    });

    // 12. Non-empty workspace import writes automatic preImportBackup & returns integritySummary
    const importState = (await ws.snapshot(admin)).state;
    importState.items.push({
      id: 'imported-extra',
      kind: 'observation',
      versions: [{ id: 'imported-extra-v1', parent: null, title: '导入新增', body: 'from backup', author: 'External', at: new Date().toISOString() }]
    });
    const preview = await ws.migration(admin, importState);
    assert.ok(preview.integritySummary.items >= 2);
    assert.equal(preview.incomingSummary.items, preview.integritySummary.items + 1);
    const imported = await ws.import(admin, decided.revision, importState);
    assert.ok(imported.preImportBackup && existsSync(imported.preImportBackup), 'expected preImportBackup file on disk');
    const backupJson = JSON.parse(await readFile(imported.preImportBackup, 'utf8'));
    assert.equal(backupJson.revision, decided.revision);
    assert.equal(backupJson.integritySummary.items, preview.integritySummary.items);
    assert.equal(imported.integritySummary.items, preview.incomingSummary.items);
  } finally {
    srv.closeAllConnections?.();
    await new Promise(resolve => srv.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
