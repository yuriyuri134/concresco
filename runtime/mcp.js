import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { pathToFileURL } from 'node:url';
import { id, revision, recordInput, proposalInput, spaceInput, referenceInput, decisionInput } from './workspace.js';
import { connectWorkspace } from './client.js';

const json = 'application/json';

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
  server.registerResource('workspace', 'concresco://workspace/overview',
    { title: 'Workspace overview', mimeType: json }, async uri => {
      const { revision, state } = await app.snapshot();
      return resource(uri, { revision, spaces: state.spaces.map(({ id, name }) => ({ id, name })), records: state.items.length });
    });
  server.registerResource('record', new ResourceTemplate('concresco://workspace/records/{id}', { list: undefined }),
    { title: 'Record and version history', mimeType: json }, async (uri, { id }) => resource(uri, await app.record(id)));
  server.registerResource('space', new ResourceTemplate('concresco://workspace/spaces/{id}', { list: undefined }),
    { title: 'Space, references and structure history', mimeType: json }, async (uri, { id }) => {
      const { revision, state } = await app.snapshot();
      const space = state.spaces.find(space => space.id === id);
      if (!space) throw Error('Space not found.');
      return resource(uri, { revision, space, contributions: state.proposals.filter(p => p.spaceId === id) });
    });
  server.registerPrompt('enter_workspace', { description: 'Orient yourself in a Concresco workspace.' },
    () => ({ messages: [{ role: 'user', content: {
      type: 'text', text: 'Read concresco://workspace/overview. Follow the relevant space and record resources, retaining exact version IDs for citations and contributions.'
    } }] }));
  tool('concresco_search', 'Search record titles and bodies. Returns up to fifty matching records.',
    { query: id.optional() }, true, ({ query }) => app.search(query));
  tool('concresco_read_record', 'Read a record and its immutable versions.',
    { id }, true, ({ id }) => app.record(id));
  tool('concresco_create_record', 'Create a record against the revision returned by a workspace read.',
    recordInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.createRecord(revision, data));
  tool('concresco_propose', 'Propose a new record version in a space for human review.',
    proposalInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.propose(revision, data));
  tool('concresco_create_space', 'Create an independent space with initial structure.',
    spaceInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.createSpace(revision, data));
  tool('concresco_reference', 'Reference an exact record version from another space.',
    referenceInput.extend({ revision }).shape, false, ({ revision, ...data }) => app.reference(revision, data));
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
