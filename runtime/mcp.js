import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { pathToFileURL } from 'node:url';
import * as z from 'zod/v4';
import { allScopes } from './access.js';
import {
  id, revision, recordInput, revisionInput, proposalInput, spaceInput,
  referenceInput, unreferenceInput, relationInput, calculationInput, decisionInput
} from './workspace.js';
import { WorkspaceError } from './store.js';
import { connectWorkspace } from './client.js';

const json = 'application/json';

function decodeParam(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new WorkspaceError(400, 'invalid_path', 'Invalid artifact ID encoding.');
  }
}

export function createMcpServer(app) {
  const server = new McpServer({ name: 'Concresco', version: '0.4.0' });
  function resource(uri, data) {
    return { contents: [{ uri: uri.href, mimeType: json, text: JSON.stringify(data) }] };
  }
  function tool(name, description, inputSchema, readOnlyHint, action) {
    server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint, destructiveHint: false } },
      async input => {
        try {
          const data = await action(input);
          return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
        } catch (error) {
          const data = { code: error.code || 'workspace_error', message: error.message, details: error.details };
          return { isError: true, content: [{ type: 'text', text: JSON.stringify(data) }] };
        }
      });
  }
  async function readSpace(spaceId) {
    const { revision, state } = await app.snapshot();
    const space = state.spaces.find(space => space.id === spaceId);
    if (!space) throw new WorkspaceError(404, 'not_found', 'Space not found.');
    const shared = new Set(space.refs.map(r => r.itemId));
    const related = state.proposals.filter(p => p.status === 'open' && p.spaceId !== spaceId && shared.has(p.itemId));
    return { revision, space, contributions: state.proposals.filter(p => p.spaceId === spaceId),
      relatedCount: related.length, related: related.slice(0, 50).map(({id, spaceId, itemId, base, next}) => ({id, spaceId, itemId, base, next})) };
  }
  server.registerResource('workspace', 'concresco://workspace/overview',
    { title: 'Workspace overview', mimeType: json }, async uri => {
      const { revision, state } = await app.snapshot();
      return resource(uri, { revision, spaces: state.spaces.map(({ id, name }) => ({ id, name })), records: state.items.length });
    });
  server.registerResource('history', 'concresco://workspace/history',
    { title: 'Recent workspace events and last operation', mimeType: json }, async uri => {
      const { revision, operation, state } = await app.snapshot();
      return resource(uri, { revision, operation, totalEvents: state.events.length, events: state.events.slice(0, 100) });
    });
  server.registerResource('schemas', 'concresco://workspace/schemas',
    { title: 'Supported record kinds, table payload, calculations and scopes', mimeType: json }, async uri => {
      const { kinds } = globalThis.ConcrescoDomain;
      return resource(uri, {
        kinds: Object.entries(kinds).map(([key, [label, symbol]]) => ({ kind: key, label, symbol })),
        tablePayload: { type: 'table', columnTypes: ['text', 'number'], maxColumns: 30, maxRows: 2000 },
        calculations: { engine: 'concresco-table-v1', operations: ['summary', 'multiplier'] },
        scopes: allScopes
      });
    });
  server.registerResource('record', new ResourceTemplate('concresco://workspace/records/{id}', {
    list: async () => {
      const { state } = await app.snapshot();
      return {
        resources: state.items.slice(0, 50).map(item => ({
          uri: 'concresco://workspace/records/' + encodeURIComponent(item.id),
          name: item.versions.at(-1)?.title || item.id,
          mimeType: json
        }))
      };
    }
  }), { title: 'Record and version history', mimeType: json },
  async (uri, { id }) => resource(uri, await app.record(decodeParam(id))));
  server.registerResource('space', new ResourceTemplate('concresco://workspace/spaces/{id}', {
    list: async () => {
      const { state } = await app.snapshot();
      return {
        resources: state.spaces.slice(0, 50).map(space => ({
          uri: 'concresco://workspace/spaces/' + encodeURIComponent(space.id),
          name: space.name,
          mimeType: json
        }))
      };
    }
  }), { title: 'Space, references and structure history', mimeType: json },
  async (uri, { id }) => resource(uri, await readSpace(decodeParam(id))));
  server.registerPrompt('enter_workspace', { description: 'Orient yourself in a Concresco workspace.' },
    () => ({ messages: [{ role: 'user', content: {
      type: 'text', text: 'Read concresco://workspace/overview. Follow the relevant space and record resources, retaining exact version IDs for citations and contributions.'
    } }] }));
  server.registerPrompt('research_topic', {
    description: 'Optional research guide without imposing a fixed workflow.',
    argsSchema: { topic: id.optional(), recordId: id.optional() }
  }, ({ topic, recordId } = {}) => ({
    messages: [{
      role: 'user',
      content: {
        type: 'text',
        text: [
          'Concresco has no mandatory workflow; choose the starting points that fit.',
          topic ? `Focus topic: ${topic}.` : '',
          recordId ? `Starting record: ${recordId}.` : '',
          'Inspect workspace overview, relevant records/spaces, and explicit relations; create branch revisions or space-scoped proposals against the latest revision rather than overwriting adopted versions.'
        ].filter(Boolean).join(' ')
      }
    }]
  }));
  tool('concresco_workspace_overview', 'Read the current workspace revision, spaces summary, record count, and open proposal count.',
    {}, true, async () => {
      const { revision, state } = await app.snapshot();
      return {
        revision,
        spaces: state.spaces.map(({ id, name, refs }) => ({ id, name, recordCount: refs.length,
          openProposals: state.proposals.filter(p => p.spaceId === id && p.status === 'open').length })),
        pending: state.proposals.filter(p => p.status === 'open').reverse().slice(0, 25)
          .map(({id, spaceId, itemId, base, next, author}) => ({id, spaceId, itemId, base, next, author})),
        journeyCount: globalThis.ConcrescoDomain.journeys(state).length,
        records: state.items.length,
        openProposals: state.proposals.filter(p => p.status === 'open').length
      };
    });

  tool('concresco_list_journeys','Discover authored development accounts, including alternatives. Read the exact version via concresco_read_record. Use sourceItemId for backlinks.',
    { itemId:id.optional(),sourceItemId:id.optional(),offset:z.number().int().nonnegative().optional() },true,
    async ({itemId,sourceItemId,offset=0})=>{
      const {revision,state}=await app.snapshot();
      const rows=globalThis.ConcrescoDomain.journeys(state).filter(row=>{
        if(itemId&&row.itemId!==itemId)return false;
        if(!sourceItemId)return true;
        const record=state.items.find(i=>i.id===row.itemId);
        const {steps}=record.versions.find(v=>v.id===row.versionId).journey;
        return steps.some(step=>step.sources.some(s=>s.kind==='record'&&s.itemId===sourceItemId));
      });
      return {revision,total:rows.length,journeys:rows.slice(offset,offset+25)};
    });

  tool('concresco_workspace_history', 'Read recent workspace provenance events and the latest operation.',
    { limit: z.number().int().min(1).max(200).optional() }, true, async ({ limit }) => {
      const { revision, operation, state } = await app.snapshot();
      return { revision, operation, totalEvents: state.events.length, events: state.events.slice(0, limit ?? 50) };
    });
  tool('concresco_search', 'Search record titles, bodies and development accounts. Returns up to fifty matching records.',
    { query: id.optional() }, true, ({ query }) => app.search(query));
  tool('concresco_read_record', 'Read a record and its immutable versions.',
    { id }, true, ({ id }) => app.record(id));
  tool('concresco_read_space', 'Read a space, its references, structure history, and proposals.',
    { id }, true, ({ id }) => readSpace(id));
  tool('concresco_list_relations', 'List explicit relations in the workspace, optionally filtered by record ID.',
    { itemId: id.optional() }, true, async ({ itemId }) => {
      const { revision, state } = await app.snapshot();
      const relations = itemId ? state.relations.filter(r => r.from === itemId || r.to === itemId) : state.relations;
      return { revision, total: relations.length, relations: relations.slice(0, 200) };
    });
  tool('concresco_list_responses', 'Find replies to a record or exact version. Read a returned record to see its full text.',
    { itemId: id, versionId: id.optional(), offset: z.number().int().nonnegative().optional() }, true,
    async ({ itemId, versionId, offset = 0 }) => {
      const { revision, state } = await app.snapshot();
      const replies = state.items.filter(i => {
        const target = i.versions[0].replyTo;
        return target?.itemId === itemId && (!versionId || target.versionId === versionId);
      });
      return { revision, total: replies.length, replies: replies.slice(offset, offset + 50).map(i => {
        const { id: versionId, author, at, replyTo } = i.versions[0];
        return { itemId: i.id, versionId, author, at, stance: replyTo.stance, stepId:replyTo.stepId, targetVersionId: replyTo.versionId };
      }) };
    });
  tool('concresco_create_record', 'Create a record (write scope). Optional replyTo pins a response to an exact version. Supply both quote and start (UTF-16 offset in LF-normalized body), or stepId for a journey step, or omit all for a whole version.',
    recordInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.createRecord(revision, data));
  tool('concresco_revise_record', 'Append an immutable branch version to a record without changing adopted space pointers.',
    revisionInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.reviseRecord(revision, data));
  tool('concresco_propose', 'Propose a candidate without adopting it. Optional journey describes development with evidence for influence, separate from adoption. Supply a full account, keeping step IDs stable. Optional citations reference earlier versions of this record. Include versionId, stance and optionally a unique exact quote from the LF-normalized body.',
    proposalInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.propose(revision, data));
  tool('concresco_create_space', 'Create an independent space with initial structure.',
    spaceInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.createSpace(revision, data));
  tool('concresco_reference', 'Reference an exact record version from another space.',
    referenceInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.reference(revision, data));
  tool('concresco_unreference', 'Remove a record reference from a space after ensuring it is not in the adopted space structure.',
    unreferenceInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.unreference(revision, data));
  tool('concresco_create_relation', 'Create an explicit typed relation between two distinct records.',
    relationInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.createRelation(revision, data));
  tool('concresco_run_calculation', 'Run a bounded table calculation (summary or multiplier) on an exact input version.',
    calculationInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.runCalculation(revision, data));
  tool('concresco_compare_contribution', 'Read the base, candidate and current adoption pointer.',
    { id }, true, ({ id }) => app.comparison(id));
  tool('concresco_decide_contribution', 'Adopt a proposal or retain its branch with editor permission.',
    decisionInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.decide(revision, data));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const workspace = connectWorkspace(process.env);
  serveStdio(() => createMcpServer(workspace));
}
