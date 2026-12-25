/**
 * Concresco v4 Real Stdio MCP Server (M1 Constraint #7 — Zero Warning Pollution)
 *
 * Installs the SQLite ExperimentalWarning filter BEFORE dynamically importing store/sqlite
 * so stdout (JSON-RPC) and stderr stay 100% clean even when launched without Node flags!
 */

const origEmitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning, ...args) => {
  const msg = typeof warning === 'string' ? warning : (warning?.message || '');
  const type = typeof args[0] === 'string' ? args[0] : (args[0]?.type || warning?.name || '');
  if (type === 'ExperimentalWarning' && /SQLite/i.test(msg)) return;
  return origEmitWarning(warning, ...args);
};

import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { pathToFileURL } from 'node:url';
import * as z from 'zod/v4';
import { createV4McpAdapter } from './v4-mcp.mjs';

export function createV4McpServer(service) {
  const adapter = createV4McpAdapter(service);
  const server = new McpServer({ name: 'Concresco-v4', version: '0.1.0' });

  const registerJsonTool = (name, description, inputSchema, readOnlyHint) => {
    const shape = inputSchema?.shape ?? inputSchema;
    server.registerTool(name, {
      description,
      inputSchema: shape,
      annotations: { readOnlyHint, destructiveHint: false }
    }, async args => {
      try {
        const data = await adapter.call(name, args);
        return {
          structuredContent: data,
          content: [{ type: 'text', text: JSON.stringify(data) }]
        };
      } catch (err) {
        return {
          isError: true,
          content: [{
            type: 'text',
            text: JSON.stringify({
              error: err?.code || 'mcp_error',
              status: err?.status || 500,
              message: err?.message || 'Error executing tool'
            })
          }]
        };
      }
    });
  };

  registerJsonTool('v4_search', 'Scope-aware CJK/FTS5 search returning adopted-here/adopted-other/historical/candidate and humanLabel', z.object({
    q: z.string().default(''),
    scopeId: z.string().optional(),
    includeCells: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional()
  }), true);

  registerJsonTool('v4_get_presence', 'Fetch a Presence, its version chain, surfacing items, and identity lineage', z.object({
    presenceId: z.string().min(1),
    scopeId: z.string().optional(),
    versionId: z.string().optional()
  }), true);

  registerJsonTool('v4_surfacing', 'Fetch Correction-First surfacing queue with explicit workspace/scope/focus counts', z.object({
    scopeId: z.string().optional(),
    focusPresenceId: z.string().optional(),
    status: z.string().optional()
  }), true);

  registerJsonTool('v4_impact', 'Compute 4-tier impact (recalculate/review/unaffected/unknown)', z.object({
    presenceId: z.string().min(1),
    changeType: z.enum(['numeric-data-change', 'caliber-prose-only-change', 'structure-change']).optional()
  }), true);

  registerJsonTool('v4_lineage', 'Resolve symmetric bidirectional identity lineage', z.object({
    presenceId: z.string().min(1)
  }), true);

  registerJsonTool('v4_propose', 'Submit a candidate proposal (AI cannot auto-adopt)', z.object({
    scopeId: z.string().min(1),
    itemId: z.string().optional(),
    title: z.string().optional(),
    reason: z.string().default(''),
    base: z.string().optional(),
    next: z.string().optional(),
    bundle: z.record(z.string(), z.unknown()).optional()
  }), false);

  registerJsonTool('v4_decide_proposal', 'Attempt to decide a proposal (blocked with 403 AI_AUTO_ADOPT_FORBIDDEN for AI callers)', z.object({
    proposalId: z.string().min(1),
    decision: z.enum(['adopted', 'kept', 'superseded']).optional()
  }), false);

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { openV4Store } = await import('../store/store.mjs');
  const { createV4Service } = await import('./v4-service.mjs');
  const v4Dir = process.env.CONCRESCO_V4_DIR || 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev';
  const store = await openV4Store(v4Dir, { autoRebuild: true });
  const service = createV4Service(store, { allowIsolatedWrites: true });
  const closeStore = () => { try { store.close(); } catch {} };
  process.once('SIGTERM', () => { closeStore(); process.exit(0); });
  process.once('SIGINT', () => { closeStore(); process.exit(0); });
  process.stdin.once('end', () => { closeStore(); });
  serveStdio(() => createV4McpServer(service));
}
