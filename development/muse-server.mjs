import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { Server, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { createDevelopment, developmentTools } from './muse-engine.mjs';
import { geminiDevRpc } from './gemini-dev-profile.mjs';

const MAX_BODY_BYTES = 3_400_000;
const aiStudioTools = developmentTools.filter(t => t.name !== 'concresco_dev_write');

const readBody = req => new Promise((resolve, reject) => {
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
    reject(Object.assign(new Error('too_large'), { status: 413 }));
    return;
  }
  const chunks = [];
  let size = 0;
  let failed = false;
  req.on('data', c => {
    if (failed) return;
    size += c.length;
    if (size > MAX_BODY_BYTES) {
      failed = true;
      reject(Object.assign(new Error('too_large'), { status: 413 }));
      return;
    }
    chunks.push(c);
  });
  req.on('end', () => {
    if (failed) return;
    try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
    catch { reject(Object.assign(new Error('bad_json'), { status: 400 })); }
  });
  req.on('error', err => { if (!failed) reject(err); });
});

export function createMuseServer({ state, baseConfig, host, port = 8013, createEngine = createDevelopment }) {
  const read = name => readFileSync(join(state, name), 'utf8').trim();
  const tokenMatches = (token, hashFile) => {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token) || !existsSync(join(state, hashFile))) return false;
    const expected = Buffer.from(read(hashFile), 'hex');
    if (expected.length !== 32) return false;
    return timingSafeEqual(createHash('sha256').update(token).digest(), expected);
  };
  const engines = new Map();
  const getEngine = (actor, key) => {
    const cacheKey = `${actor}\0${key}`;
    if (engines.has(cacheKey)) return engines.get(cacheKey);
    const engine = createEngine({ ...baseConfig, actor }, key);
    if (engines.size >= 16) engines.delete(engines.keys().next().value);
    engines.set(cacheKey, engine);
    return engine;
  };
  const secHeaders = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
  const server = createServer({ requestTimeout: 25000, headersTimeout: 10000 }, async (req, res) => {
    const end = (code, body = '', extra = {}) => { res.writeHead(code, { ...secHeaders, ...extra }); res.end(body); };
    const reqHost = (req.headers.host || '').toLowerCase();
    const allowedHosts = new Set([host.toLowerCase(), host.toLowerCase() + ':443', `127.0.0.1:${port}`]);
    const boundPort = server.address()?.port;
    if (boundPort) allowedHosts.add(`127.0.0.1:${boundPort}`);
    let url;
    try { url = new URL(req.url || '/', 'https://' + host); } catch { return end(400); }
    const pathname = url.pathname;
    let mcpServer;
    try {
      if (!allowedHosts.has(reqHost) || req.headers.origin) return end(403);
      if (pathname === '/concresco-dev/gemini' || pathname === '/concresco-dev/gemini/' ||
          pathname === '/gemini' || pathname === '/gemini/') {
        if (req.method !== 'POST') return end(405, '', { Allow: 'POST' });
        const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1] || '';
        if (!tokenMatches(key, 'gemini-dev.sha256')) return end(401, JSON.stringify({ error: 'Unauthorized' }), { 'Content-Type': 'application/json' });
        const msg = await readBody(req);
        const call = getEngine('Gemini', key);
        const reply = await geminiDevRpc(msg, { tools: developmentTools, callTool: call });
        if (reply === null) return end(202);
        return end(200, JSON.stringify(reply), { 'Content-Type': 'application/json; charset=utf-8' });
      }
      if (pathname === '/concresco-dev/aistudio' || pathname === '/aistudio') {
        if (req.method !== 'POST') return end(405, '', { Allow: 'POST' });
        const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
        if (!tokenMatches(key, 'ai-studio-dev.sha256')) return end(401, JSON.stringify({ error: 'Unauthorized' }), { 'Content-Type': 'application/json' });
        const msg = await readBody(req);
        if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
          return end(400, JSON.stringify({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } }), { 'Content-Type': 'application/json' });
        }
        if (msg.id === undefined || msg.id === null) return end(202);
        if (msg.method === 'ping') return end(200, JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} }), { 'Content-Type': 'application/json' });
        if (msg.method === 'tools/list') return end(200, JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: aiStudioTools } }), { 'Content-Type': 'application/json' });
        if (msg.method === 'tools/call') {
          const name = String(msg.params?.name || '');
          if (!aiStudioTools.some(t => t.name === name)) {
            return end(200, JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { isError: true, content: [{ type: 'text', text: `Tool "${name}" is not permitted for Google AI Studio.` }] } }), { 'Content-Type': 'application/json' });
          }
          const call = getEngine('Google AI Studio', key);
          const out = await call(name, msg.params?.arguments || {});
          return end(200, JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: out }), { 'Content-Type': 'application/json' });
        }
        return end(200, JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } }), { 'Content-Type': 'application/json' });
      }
      if (!['/mcp', '/concresco-dev/mcp'].includes(pathname)) return end(403);
      if (req.method !== 'POST') return end(405, '', { Allow: 'POST' });
      const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
      if (!tokenMatches(key, 'muse.sha256')) return end(401);
      if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return end(413);
      const call = getEngine('Muse', key);
      mcpServer = new Server({ name: 'Concresco Development Muse', version: '1.0.0' }, { capabilities: { tools: {} } });
      mcpServer.setRequestHandler('tools/list', () => ({ tools: developmentTools }));
      mcpServer.setRequestHandler('tools/call', r => call(r.params.name, r.params.arguments));
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, sessionIdGenerator: undefined, maxRequestBodySize: MAX_BODY_BYTES });
      await mcpServer.connect(transport);
      const headers = new Headers({ accept: 'application/json, text/event-stream', 'content-type': 'application/json' });
      if (req.headers['mcp-protocol-version']) headers.set('mcp-protocol-version', req.headers['mcp-protocol-version']);
      const result = await transport.handleRequest(new Request('https://' + host + '/concresco-dev/mcp', { method: 'POST', headers, body: req, duplex: 'half' }));
      const data = Buffer.from(await result.arrayBuffer());
      res.writeHead(result.status, { ...secHeaders, ...Object.fromEntries(result.headers) });
      res.end(data);
    } catch (e) {
      if (!res.headersSent) end(e?.status || 500);
      else res.destroy();
    } finally {
      await mcpServer?.close();
    }
  });
  server.maxConnections = 24;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = fileURLToPath(new URL('.', import.meta.url));
  const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').trim();
  const baseConfig = { ...JSON.parse(read('config.json')), state, root: process.env.CONCRESCO_DEV_ROOT || (process.env.USERPROFILE + '/concresco-dev-unified') };
  const host = read('muse-host.txt');
  const port = Number(process.env.CONCRESCO_DEV_PORT ?? 8013);
  const server = createMuseServer({ state, baseConfig, host, port });
  server.listen(port, '127.0.0.1');
}
