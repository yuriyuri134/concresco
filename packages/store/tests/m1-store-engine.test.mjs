import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openV4Store } from '../store.mjs';
import { ErrorCodes } from '../../core/index.mjs';

const HUMAN_ACTOR = { id: 'owner', role: 'human', scopes: ['read', 'write', 'propose', 'adopt'] };
const AI_ACTOR = { id: 'ai-agent', role: 'ai', scopes: ['read', 'propose'] };
const V4_DEV_DIR = process.env.CONCRESCO_V4_DIR || 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev';

test('M1 Store Engine: full 5-primitive writes, lazy reification continuity, CoW chunks, AI 403 guard & WorkingContext promotion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-m1-store-'));
  let store;
  try {
    store = await openV4Store(dir, { autoRebuild: false });
    // Rebuild index with latest core semantic classifiers before asserting surfacing kinds
    await store.rebuildIndex(await store.currentRevision(), { forceRecreate: true });

    // 1. Create Presence (untitled spark + structured dataset >1000 rows sharded into 5 chunks)
    const bigRows = Array.from({ length: 10_000 }, (_, i) => [`R${String(i).padStart(5, '0')}`, i % 2 === 0 ? '制造业' : '电力热力', i * 10]);
    const pSpark = await store.createPresence({ id: 'spark-1', title: '', body: '先留一段无标题观察' });
    assert.equal(pSpark.presence.versions[0].title, '');
    const pBig = await store.createPresence({
      id: 'big-ds',
      title: '万行分片大表',
      representation: {
        type: 'dataset',
        keyColumn: 'id',
        columns: [{ name: 'id', type: 'text' }, { name: 'sector', type: 'text' }, { name: 'val', type: 'number' }],
        rows: bigRows,
        stockFlow: 'flow',
        nonAdditive: false
      }
    });
    const origChunks = pBig.presence.versions[0].representation.rowChunks;
    assert.equal(origChunks.length, 5); // 10,000 / 2,000 = 5 chunks

    // 2. Constraint #6: Incremental CoW chunk patch (modify 1 row in middle chunk -> 4/5 chunks reused!)
    const patchRes = await store.patchDatasetRows('big-ds', pBig.versionId, {
      upsertRows: [['R04500', '新能源', 999999]]
    });
    assert.equal(patchRes.touchedChunks, 1);
    assert.equal(patchRes.reusedChunks, 4);
    const oldRow = await store.queryDatasetRows('big-ds', pBig.versionId, { rowKey: 'R04500' });
    const newRow = await store.queryDatasetRows('big-ds', patchRes.newVersionId, { rowKey: 'R04500' });
    assert.equal(oldRow.rows[0].data.val, 45000);
    assert.equal(newRow.rows[0].data.val, 999999);
    assert.equal(newRow.rows[0].data.sector, '新能源');

    // 3. Revise Presence immutably
    const rev2 = await store.revisePresence('spark-1', { title: '已成长', body: '追加版本不重写历史', maturity: 'grounded' });
    assert.equal(rev2.presence.versions.length, 2);
    assert.equal(rev2.presence.versions[0].title, '');

    // 4. Promote anchor + AnchorEquivalence
    const prom = await store.promoteAnchor({
      sourceAnchor: { presenceId: 'big-ds', versionRef: { mode: 'exact', versionId: patchRes.newVersionId }, locator: { kind: 'table:row', rowKey: 'R04500' } },
      title: '异常值 R04500',
      body: '单独升格跟踪',
      semanticPreservation: 'exact-numeric'
    });
    assert.equal(prom.presence.originAnchor.locator.rowKey, 'R04500');
    assert.equal(store.index.listAnchorEquivalences('big-ds').length, 1);

    // 5. Constraint #2: Lazy reification preserves participation:edge anchor
    const part = await store.createParticipation({
      id: 'edge-42',
      from: 'spark-1',
      to: 'big-ds',
      relationType: 'investigates',
      participationMode: 'live-claim'
    });
    const reified = await store.reifyParticipation(part.participation.id, {
      title: '关系专题研究',
      body: '对 spark-1 -> big-ds 关系的深入展开'
    });
    assert.equal(reified.participation.id, 'edge-42');
    assert.equal(reified.participation.reifiedPresenceId, reified.presence.id);
    assert.equal(store.index.getParticipationById('edge-42').reifiedPresenceId, reified.presence.id);

    // 6. Bidirectional identity assertion indexed via identity_assertion_links
    await store.addIdentityAssertion({
      id: 'ia-1',
      kind: 'split-from',
      subjectIds: ['mod-a', 'mod-b', 'mod-c'],
      objectIds: ['mod-root']
    });
    assert.equal(store.index.getIdentityLineage('mod-root').descendants.length, 3);
    assert.deepEqual(store.index.getIdentityLineage('mod-b').ancestors, ['mod-root']);

    // 7. Constraint #1 & #3: WorkingContext promotion blocked for counterfactual output, allowed -> Proposal -> AI 403 block
    const ctxRes = await store.saveWorkingContext({
      id: 'ctx-m1',
      name: '沙盒测试上下文',
      mode: 'sandbox',
      activeLens: 'flow',
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z'
    });
    assert.ok(ctxRes.context.id);
    // Inject a target scope for promotion
    const sc = {
      id: 'sc-m1',
      name: 'M1 目标空间',
      description: '',
      defaultView: 'flow',
      createdAt: '2026-12-25T00:00:00.000Z',
      pointers: [{ presenceId: 'spark-1', versionId: 'spark-1-v1' }],
      structure: { head: null, revisions: [] }
    };
    await store.cas.commitUpsert(await store.currentRevision(), 'scopes', [sc], { type: 'seed-scope' });
    store.index.syncScope(sc);

    await assert.rejects(
      () => store.promoteWorkingContextToProposal({
        contextId: 'ctx-m1',
        targetScopeId: 'sc-m1',
        evaluationResults: [{ promotableAsFact: false, status: 'counterfactual-exploration', counterfactualOutputs: ['price_clearing_signal'] }],
        actor: HUMAN_ACTOR
      }),
      err => err.code === ErrorCodes.COUNTERFACTUAL_PROMOTION_BLOCKED
    );

    const promoted = await store.promoteWorkingContextToProposal({
      contextId: 'ctx-m1',
      targetScopeId: 'sc-m1',
      title: '晋升 spark-1 新版',
      changes: { itemId: 'spark-1', base: 'spark-1-v1', next: rev2.version.id },
      actor: AI_ACTOR
    });
    assert.equal(promoted.proposal.status, 'open');

    // AI CANNOT auto-adopt!
    await assert.rejects(
      () => store.decideProposal(promoted.proposal.id, { decision: 'adopted', actor: AI_ACTOR }),
      err => err.status === 403 && err.code === ErrorCodes.AI_AUTO_ADOPT_FORBIDDEN
    );

    // Human adopts cleanly
    const decided = await store.decideProposal(promoted.proposal.id, { decision: 'adopted', actor: HUMAN_ACTOR });
    assert.equal(decided.proposal.status, 'adopted');
    assert.equal(store.index.getScope('sc-m1').pointers.find(p => p.presenceId === 'spark-1').versionId, rev2.version.id);

    // 8. Rebuild Parity
    const countsBefore = store.index.getCounts();
    const rebuilt = await store.rebuildIndex(await store.currentRevision(), { forceRecreate: true });
    assert.deepEqual(rebuilt.counts, countsBefore);
  } finally {
    store?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('M1 Constraint #8 & Bug #1: Real 6 open proposals adopt cleanly on isolated clone & search shows scope-aware adoption', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-m1-6bundles-'));
  cpSync(V4_DEV_DIR, dir, { recursive: true });
  let store;
  try {
    store = await openV4Store(dir, { autoRebuild: false });
    // Rebuild index with latest core semantic classifiers before asserting surfacing kinds
    await store.rebuildIndex(await store.currentRevision(), { forceRecreate: true });

    // Verify Bug #1 Fix on real migrated data: searching "非金融企业" inside Concresco Self distinguishes adopted-here vs adopted-other!
    const selfSearch = store.index.search({ q: '非金融企业', scopeId: 'cc-space-self' });
    assert.ok(selfSearch.results.some(r => r.adoptionState === 'adopted-here'));
    const otherHit = selfSearch.results.find(r => r.adoptionState === 'adopted-other');
    assert.ok(otherHit, 'Expected US economy items to be labeled adopted-other when searching inside Concresco Self');
    assert.ok(otherHit.adoptedScopes.some(s => s.scopeName.includes('美国经济')));

    // Verify Bug #2 Fix: real surfacing semantics & explicit counts
    const surfCounts = store.index.getSurfacingCounts('cc-space-self');
    assert.ok(surfCounts.workspaceTotal >= surfCounts.scopeTotal);
    const selfSurf = store.index.getSurfacingLedger({ scopeId: 'cc-space-self' });
    const auditItem = selfSurf.find(s => s.proposalId === 'b84cebf5-1136-4f07-a5c3-cc093d588b5e');
    const mechItem = selfSurf.find(s => s.proposalId === 'f9dea584-717d-48b9-b032-5056d7f13d16');
    const museItem = selfSurf.find(s => s.proposalId === 'd51bd909-3392-43cd-bd24-1a0c8b46817b');
    assert.equal(auditItem?.kind, 'evidence-extension');
    assert.equal(mechItem?.kind, 'mechanism-extension');
    assert.equal(museItem?.kind, 'competing-proposal');

    // Adopt ALL real open proposals (09e7fb33 superseding 624b6c99 + b84cebf5 + f9dea584 + d51bd909 + 43fc9daf)
    const beforeOpen = store.index.listProposals({ status: 'open' }).length;
    assert.equal(beforeOpen, 6);
    const beforeCounts = store.index.getCounts();

    const r1 = await store.decideProposal('09e7fb33-7e84-4ec5-81c5-1941f1bde8f9', {
      decision: 'adopted',
      actor: HUMAN_ACTOR,
      supersedesProposalIds: ['624b6c99-508b-4cb3-a8bb-36214d96adff']
    });
    assert.equal(r1.proposal.adopted.records.length, 7);
    assert.equal(r1.proposal.adopted.relations.length, 17);
    assert.equal(r1.proposal.adopted.relationUpdates.length, 7);
    assert.equal(store.index.getProposalById('624b6c99-508b-4cb3-a8bb-36214d96adff').status, 'superseded');

    for (const pid of [
      'b84cebf5-1136-4f07-a5c3-cc093d588b5e',
      'f9dea584-717d-48b9-b032-5056d7f13d16',
      'd51bd909-3392-43cd-bd24-1a0c8b46817b',
      '43fc9daf-c1fb-4f74-af1b-ab5993d9756f'
    ]) {
      const dr = await store.decideProposal(pid, { decision: 'adopted', actor: HUMAN_ACTOR });
      assert.equal(dr.proposal.status, 'adopted');
    }

    assert.equal(store.index.listProposals({ status: 'open' }).length, 0);
    const afterCounts = store.index.getCounts();
    assert.equal(afterCounts.presences, beforeCounts.presences + 10); // 7 + 1 + 1 + 1 new records

    // Verify deterministic SQLite rebuild reproduces exact post-adoption counts!
    const rebuilt = await store.rebuildIndex(await store.currentRevision(), { forceRecreate: true });
    assert.deepEqual(rebuilt.counts, afterCounts);
  } finally {
    store?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
