import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openV4Store } from '../../store/store.mjs';
import { INITIAL_V4_REVISION } from '../../store/cas.mjs';
import { createV4Service } from '../v4-service.mjs';
import { createV4McpAdapter } from '../v4-mcp.mjs';
import { createV4AgentAdapter } from '../v4-agent.mjs';
import { startV4PreviewServer } from '../preview-server.mjs';
import { createCredential } from '../../../runtime/access.js';
import { startServer } from '../../../runtime/server.js';

test('Counterexample #6: Browser HTTP, MCP v4, and Space Agent v4 share 100% identical truth projection', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-v4-parity-'));
  let srv;
  try {
    const store = await openV4Store(dir, { autoRebuild: false });
    const seed = {
      format: 'concresco-v4.0',
      settings: {},
      scopes: [{
        id: 'us-scope',
        name: '测试经济空间',
        description: '',
        defaultView: 'flow',
        createdAt: '2026-12-20T00:00:00.000Z',
        pointers: [
          { presenceId: 'kw-border', versionId: 'kw-border-v2' },
          { presenceId: 'kw-lender', versionId: 'kw-lender-v1' },
          { presenceId: 'claim-174', versionId: 'claim-174-v1' },
          { presenceId: 'kw-reply', versionId: 'kw-reply-v1' }
        ],
        structure: { head: null, revisions: [] }
      }],
      presences: [
        {
          id: 'kw-border',
          maturity: 'operational',
          versions: [
            { id: 'kw-border-v1', parent: null, title: '非金融企业边界（6月旧版）', body: '旧版', author: 'a', at: '2026-06-11T00:00:00.000Z', representationType: 'document', releaseVintage: '2026-06-11' },
            { id: 'kw-border-v2', parent: 'kw-border-v1', title: '非金融企业边界（12月新版）', body: '新版', author: 'a', at: '2026-12-10T00:00:00.000Z', representationType: 'document', releaseVintage: '2026-12-10' }
          ]
        },
        {
          id: 'kw-lender',
          maturity: 'grounded',
          versions: [
            { id: 'kw-lender-v1', parent: null, title: '非金融企业净贷出（已采用）', body: ' adopted ', author: 'a', at: '2026-12-10T00:00:00.000Z', representationType: 'document' },
            { id: 'kw-lender-kept', parent: 'kw-lender-v1', title: '非金融企业净贷出（未采纳候选）', body: ' candidate ', author: 'b', at: '2026-12-15T00:00:00.000Z', representationType: 'document' }
          ]
        },
        {
          id: 'claim-174',
          maturity: 'grounded',
          versions: [
            { id: 'claim-174-v1', parent: null, title: '连续三年净借入结论', body: '原文判断', author: 'a', at: '2026-12-10T00:00:00.000Z', representationType: 'document' }
          ]
        },
        {
          id: 'kw-reply',
          maturity: 'grounded',
          versions: [
            {
              id: 'kw-reply-v1',
              parent: null,
              title: '「连续三年」需要注明数据批次',
              body: '纠正：12月版修改了历史值',
              author: 'reviewer',
              at: '2026-12-21T00:00:00.000Z',
              representationType: 'document',
              legacyMeta: { replyTo: { itemId: 'claim-174', versionId: 'claim-174-v1', stance: '纠正' } }
            }
          ]
        }
      ],
      participations: [{
        id: 'p-reply',
        participants: [
          { anchor: { presenceId: 'kw-reply', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'correction' },
          { anchor: { presenceId: 'claim-174', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'target' }
        ],
        from: 'kw-reply',
        to: 'claim-174',
        relationType: 'corrects:reading',
        lensId: 'competing',
        polarity: 'asserted',
        participationMode: 'counterexample',
        dependency: true,
        dependencyDirection: 'to-depends-on-from'
      }],
      identityAssertions: [],
      proposals: [],
      workingContexts: [],
      events: [],
      surfacingItems: []
    };

    const { revision } = await store.cas.commit(INITIAL_V4_REVISION, seed, { type: 'seed' });
    await store.rebuildIndex(revision, { forceRecreate: true });
    store.close();

    srv = await startV4PreviewServer({ v4Dir: dir, port: 0, allowIsolatedWrites: true });
    const service = createV4Service(srv.store);
    const mcp = createV4McpAdapter(service);
    const agent = createV4AgentAdapter(service);

    // 1. Search parity across HTTP, MCP, Space Agent
    const httpSearch = await (await fetch(`${srv.origin}/api/v4/search?q=${encodeURIComponent('非金融企业')}&scope=us-scope`)).json();
    const mcpSearch = await mcp.call('v4_search', { q: '非金融企业', scopeId: 'us-scope' });
    const agentSearch = agent.search({ q: '非金融企业', scopeId: 'us-scope' });
    assert.deepEqual(httpSearch, mcpSearch);
    assert.deepEqual(mcpSearch, agentSearch);
    assert.equal(httpSearch.results[0].adoptionState, 'adopted-here');
    assert.ok(httpSearch.results.some(r => r.versionId === 'kw-border-v2' && r.adoptionState === 'adopted-here'));
    assert.ok(httpSearch.results.some(r => r.versionId === 'kw-border-v1' && r.adoptionState === 'historical'));

    // 2. Presence + Correction-First surfacing parity on claim-174
    const httpP = await (await fetch(`${srv.origin}/api/v4/presences/claim-174?scope=us-scope`)).json();
    const mcpP = await mcp.call('v4_get_presence', { presenceId: 'claim-174', scopeId: 'us-scope' });
    const agentP = agent.getPresence('claim-174', { scopeId: 'us-scope' });
    assert.deepEqual(httpP, mcpP);
    assert.deepEqual(mcpP, agentP);
    assert.ok(httpP.surfacing.some(s => s.kind === 'correction' || s.kind === 'counterexample'));

    // 3. 4-tier impact parity
    const httpImp = await (await fetch(`${srv.origin}/api/v4/presences/kw-reply/impact?changeType=numeric-data-change`)).json();
    const mcpImp = await mcp.call('v4_impact', { presenceId: 'kw-reply', changeType: 'numeric-data-change' });
    const agentImp = agent.getImpact('kw-reply', { changeType: 'numeric-data-change' });
    assert.deepEqual(httpImp, mcpImp);
    assert.deepEqual(mcpImp, agentImp);
    assert.equal(httpImp.counts.review, 1);

    // 4. Semantic guard sandbox API works via HTTP
    const guardRes = await (await fetch(`${srv.origin}/api/v4/sandbox/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'demo:semantic-guard', args: { scenario: 'non-additive-share' } })
    })).json();
    assert.equal(guardRes.blocked, true);
    assert.equal(guardRes.code, 'NON_ADDITIVE_AGGREGATION');
  } finally {
    if (srv) await srv.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('Legacy v3 server exposes authenticated /api/v1/health with git worktree metadata', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-v3-health-'));
  const accessDir = join(dir, 'access');
  const wsDir = join(dir, 'ws');
  const token = await createCredential(accessDir, 'HealthCheck', ['read']);
  const srv = await startServer({ directory: wsDir, access: accessDir, port: 0, localBrowser: false });
  try {
    const unauth = await fetch(`${srv.origin}/api/v1/health`);
    assert.equal(unauth.status, 401);
    const res = await fetch(`${srv.origin}/api/v1/health`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.format, 'concresco-local-v3');
    assert.ok(typeof body.gitHead === 'string' && body.gitHead.length >= 7);
    assert.ok(typeof body.branch === 'string' && body.branch.length > 0);
    assert.ok(typeof body.worktreePath === 'string' && body.worktreePath.length > 0);
    assert.ok(typeof body.workspaceDir === 'string' && body.workspaceDir.length > 0);
  } finally {
    await new Promise(r => srv.server.close(r));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
