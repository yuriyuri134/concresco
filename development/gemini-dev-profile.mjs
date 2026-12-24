// Gemini Apps Developer Mode strict profile for Concresco Development & Isolated Git Labs (127.0.0.1:8013).
// Excludes concresco_dev_write (no direct edits to shared live worktree); exposes read/search/diff
// plus Gemini's own isolated private Git lab (fork/inspect/edit via changesJson/restore/run/job/share/apply/review).

const STRIPPED_KEYS = new Set([
  'pattern', '$schema', 'additionalProperties', 'propertyNames', 'required',
  'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'default', 'format', 'title', 'examples', 'deprecated'
]);

const FORBIDDEN_KEYS = ['anyOf', 'oneOf', 'allOf', '$ref', 'not', '$schema', 'pattern', 'additionalProperties', 'propertyNames', 'const'];

export function geminiDevSchemaProblem(node, path = '$') {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const r = geminiDevSchemaProblem(node[i], `${path}[${i}]`);
      if (r) return r;
    }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  for (const key of FORBIDDEN_KEYS) {
    if (key in node) return `${path}.${key}`;
  }
  if (Array.isArray(node.type)) return `${path}.type[]`;
  if (!node.type) return `${path}.missing_type`;
  if (node.type === 'object' && (!node.properties || typeof node.properties !== 'object')) {
    return `${path} free-form object`;
  }
  if (node.properties && typeof node.properties === 'object') {
    for (const [k, v] of Object.entries(node.properties)) {
      const r = geminiDevSchemaProblem(v, `${path}.properties.${k}`);
      if (r) return r;
    }
  }
  if (node.items !== undefined) {
    const r = geminiDevSchemaProblem(node.items, `${path}.items`);
    if (r) return r;
  }
  return null;
}

export function geminiDevSanitizeSchema(node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  for (const key of ['anyOf', 'oneOf', 'allOf', '$ref', 'not']) {
    if (key in node) return null;
  }
  if (Array.isArray(node.type)) return null;
  if ('const' in node) {
    const out = { type: typeof node.const, enum: [node.const] };
    if (typeof node.description === 'string') out.description = node.description;
    return out;
  }
  if (!node.type) return null;
  const required = Array.isArray(node.required) ? node.required : [];
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (STRIPPED_KEYS.has(key)) continue;
    if (key === 'properties') {
      const props = {};
      for (const [k, v] of Object.entries(value || {})) {
        const cleaned = geminiDevSanitizeSchema(v);
        if (cleaned === null) {
          if (required.includes(k)) return null;
          continue;
        }
        props[k] = cleaned;
      }
      out.properties = props;
      continue;
    }
    if (key === 'items') {
      const cleaned = geminiDevSanitizeSchema(value);
      if (cleaned === null) return null;
      out.items = cleaned;
      continue;
    }
    out[key] = value;
  }
  if (out.type === 'object' && !out.properties) return null;
  if (out.properties) {
    const kept = required.filter(n => Object.hasOwn(out.properties, n));
    if (kept.length) out.required = kept;
  }
  return out;
}

export const GEMINI_DEV_IDENTITY_TOOL = {
  name: 'concresco_gemini_dev_identity',
  description: 'Verify Gemini isolated development/lab MCP connection and permitted tools. No live workspace writes.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
};

// Direct writes to the shared live worktree are excluded; Gemini edits inside its own isolated Git lab.
const EXCLUDED_TOOLS = new Set(['concresco_dev_write']);

const textResult = (value, isError = false) => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
  isError
});

export function buildGeminiDevTools(rawTools) {
  const out = [GEMINI_DEV_IDENTITY_TOOL];
  for (const tool of rawTools) {
    if (!tool?.name || EXCLUDED_TOOLS.has(tool.name)) continue;
    if (tool.name === 'concresco_dev_lab_edit') {
      const schema = {
        type: 'object',
        properties: {
          lab: { type: 'string', description: 'Private lab name (lowercase, digits, hyphen, up to 32 chars).' },
          expected: { type: 'string', description: 'Expected 40-char hex HEAD commit SHA of the lab.' },
          message: { type: 'string', description: 'Commit message (1..160 chars).' },
          changesJson: {
            type: 'string',
            description: 'JSON-encoded array of 1..32 atomic edits. Each item is one of: {"op":"put","path":"...","content":"..."}, {"op":"replace","path":"...","find":"...","content":"..."}, {"op":"move","path":"...","to":"..."}, {"op":"delete","path":"..."}.'
          }
        },
        required: ['lab', 'expected', 'message', 'changesJson']
      };
      out.push({ ...tool, inputSchema: schema });
      continue;
    }
    const schema = geminiDevSanitizeSchema(tool.inputSchema || { type: 'object', properties: {} });
    const problem = schema ? geminiDevSchemaProblem(schema) : 'unsanitizable';
    if (problem) {
      console.warn(`[gemini-dev-profile] dropped tool ${tool.name}: ${problem}`);
      continue;
    }
    out.push({ ...tool, inputSchema: schema });
  }
  return out;
}

const toolListCache = new WeakMap();
function getExposedTools(tools) {
  if (toolListCache.has(tools)) return toolListCache.get(tools);
  const built = buildGeminiDevTools(tools);
  toolListCache.set(tools, built);
  return built;
}

export async function geminiDevRpc(msg, { tools, callTool }) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (msg.id === undefined || msg.id === null) return null;
  const { id, method, params = {} } = msg;
  const response = result => ({ jsonrpc: '2.0', id, result });
  const exposed = getExposedTools(tools);

  if (method === 'initialize') {
    return response({
      protocolVersion: '2025-03-26',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'concresco-gemini-dev', title: 'Concresco Dev Lab (Gemini)', version: '1.0.0' },
      instructions: 'Isolated engineering & Docker test lab for Concresco source code. Shared live writes are disabled: fork your own lab via concresco_dev_lab_fork, edit via concresco_dev_lab_edit (using changesJson), test/build offline via concresco_dev_lab_run, and share a review patch via concresco_dev_lab_share.'
    });
  }
  if (method === 'ping') return response({});
  if (method === 'tools/list') return response({ tools: exposed });
  if (method !== 'tools/call') return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };

  const name = String(params.name || '');
  const args = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? { ...params.arguments } : {};
  if (name === GEMINI_DEV_IDENTITY_TOOL.name) {
    return response(textResult({
      ok: true,
      subject: 'Gemini',
      channel: 'concresco_gemini_dev_mcp',
      isolation: 'private_git_lab_no_shared_write',
      availableTools: exposed.map(t => t.name)
    }));
  }
  if (EXCLUDED_TOOLS.has(name) || !exposed.some(t => t.name === name)) {
    return response(textResult(`Error: Tool "${name}" is not permitted on this Gemini Dev endpoint.`, true));
  }
  if (name === 'concresco_dev_lab_edit') {
    if (args.changesJson === undefined) return response(textResult('Error: changesJson is required.', true));
    let parsed;
    try {
      parsed = JSON.parse(String(args.changesJson));
    } catch (err) {
      return response(textResult(`Error: Invalid JSON in changesJson: ${err.message}`, true));
    }
    if (!Array.isArray(parsed) || !parsed.length) {
      return response(textResult('Error: changesJson must decode to a non-empty JSON array of edit objects.', true));
    }
    delete args.changesJson;
    args.changes = parsed;
  }
  const result = await callTool(name, args);
  const textContent = (result?.content || []).filter(item => item?.type === 'text');
  return response({ content: textContent, isError: Boolean(result?.isError) });
}
