import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { startV4PreviewServer } from '../preview-server.mjs';
import { createV4AgentAdapter } from '../v4-agent.mjs';
import { createV4Service } from '../v4-service.mjs';
import { openV4Store } from '../../store/store.mjs';
import { ErrorCodes } from '../../core/index.mjs';

const V4_DEV_DIR = process.env.CONCRESCO_V4_DIR || 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev';

test('M1 End-to-End 3 Domains + Real Clean MCP Stdio (Constraint #7) + Tri-Client Parity', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-m1-e2e-'));
  cpSync(V4_DEV_DIR, dir, { recursive: true });
  const srv = await startV4PreviewServer({ v4Dir: dir, port: 0, allowIsolatedWrites: true });
  const mcpClient = new Client({ name: 'm1-e2e-verifier', version: '1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/runtime/v4-mcp-stdio.mjs'],
    cwd: process.cwd(),
    env: { ...process.env, CONCRESCO_V4_DIR: dir },
    stderr: 'pipe'
  });

  let stderrBuf = '';
  if (transport.stderr) {
    transport.stderr.on('data', chunk => { stderrBuf += chunk.toString('utf8'); });
  }

  try {
    await mcpClient.connect(transport);
    const agent = createV4AgentAdapter(srv.service);

    // 1. Constraint #7: Real MCP stdio parity & ZERO ExperimentalWarning pollution on stderr!
    const mcpSearchRaw = await mcpClient.callTool({
      name: 'v4_search',
      arguments: { q: '非金融企业', scopeId: 'cc-space-self' }
    });
    const mcpSearch = mcpSearchRaw.structuredContent;
    const httpSearch = await (await fetch(`${srv.origin}/api/v4/search?q=${encodeURIComponent('非金融企业')}&scope=cc-space-self`)).json();
    const agentSearch = agent.search({ q: '非金融企业', scopeId: 'cc-space-self' });
    assert.deepEqual(httpSearch, mcpSearch);
    assert.deepEqual(mcpSearch, agentSearch);
    assert.ok(!/ExperimentalWarning|SQLite is an experimental/i.test(stderrBuf), `Unexpected stderr warning: ${stderrBuf}`);

    // 2. Domain 1 — US Economy: live method-template transfer & semantic guard via HTTP
    const guardBlock = await (await fetch(`${srv.origin}/api/v4/sandbox/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'demo:semantic-guard', args: { scenario: 'stock-plus-flow' } })
    })).json();
    assert.equal(guardBlock.blocked, true);

    const deflateOk = await (await fetch(`${srv.origin}/api/v4/sandbox/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'demo:semantic-guard', args: { scenario: 'join-and-deflate' } })
    })).json();
    assert.equal(deflateOk.ok, true);
    assert.equal(deflateOk.result.priceBasis, 'real');

    // 3. Domain 2 — Concresco Self: AI MCP caller blocked from adopting open proposal (403)
    const mcpDecide = await mcpClient.callTool({
      name: 'v4_decide_proposal',
      arguments: { proposalId: '43fc9daf-c1fb-4f74-af1b-ab5993d9756f', decision: 'adopted' }
    });
    assert.equal(mcpDecide.isError, true);
    const decideErr = JSON.parse(mcpDecide.content[0].text);
    assert.equal(decideErr.error, ErrorCodes.AI_AUTO_ADOPT_FORBIDDEN);
    assert.equal(decideErr.status, 403);

    // 4. Domain 3 — Physical Process (Clinic Queue): Tier 2 counterfactual-override works & flags unverified
    const fxUs = srv.service.getFixture('us-economy');
    const tpl = fxUs.presences.find(p => p.id === 'fx-method-bottleneck-balance').versions[0].representation;
    const cfRes = await (await fetch(`${srv.origin}/api/v4/compute/method-template`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template: tpl,
        portBindings: { inflow: 27, capacity: 20 },
        premiseAssessments: {
          'flow-conservation': { status: 'satisfied' },
          'price-clearing': { status: 'violated', reason: '刚性公益分诊价格固定' }
        },
        mode: 'counterfactual-override',
        counterfactualOverrides: {
          'price-clearing': { assumeTrue: true, rationale: '反事实：若实行高峰动态分诊费' }
        }
      })
    })).json();
    assert.equal(cfRes.promotableAsFact, false);
    assert.equal(cfRes.outputs.price_clearing_signal.status, 'counterfactual-unverified');
    assert.equal(cfRes.outputs.net_backlog_delta.value, 7);

    // 5. Surfacing counts parity across HTTP, MCP, Space Agent
    const httpSurf = await (await fetch(`${srv.origin}/api/v4/surfacing?scope=cc-space-self`)).json();
    const mcpSurf = (await mcpClient.callTool({ name: 'v4_surfacing', arguments: { scopeId: 'cc-space-self' } })).structuredContent;
    const agentSurf = agent.getSurfacing({ scopeId: 'cc-space-self' });
    assert.deepEqual(httpSurf, mcpSurf);
    assert.deepEqual(mcpSurf, agentSurf);
    assert.ok(httpSurf.counts.workspaceTotal >= httpSurf.counts.scopeTotal);
  } finally {
    await mcpClient.close().catch(() => {});
    await transport.close().catch(() => {});
    await srv.close().catch(() => {});
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {}
  }
});
