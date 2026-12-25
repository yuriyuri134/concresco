import { AsyncLocalStorage } from 'node:async_hooks';
import { execFileSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { allScopes, authenticate, runtimePaths } from './access.js';
import { createMcpServer } from './mcp.js';
import { githubPublications } from './publication.js';
import { openStore, WorkspaceError } from './store.js';
import { researchHost } from './research-host.mjs';
import { createSpaceChat } from './space-chat.mjs';
import { createAgentBridge } from './agent.js';
import { createWorkspace } from './workspace.js';

const maxBody = 16 * 1024 * 1024;
const browserSessionCookie = 'concresco_local_session';
const assets = new Map([
  ['/src/space-panel.css', ['src/space-panel.css','text/css; charset=utf-8']],
  ['/src/space-panel.js', ['src/space-panel.js','text/javascript; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/studio.html', ['studio.html', 'text/html; charset=utf-8']],
  ['/src/style.css', ['src/style.css', 'text/css; charset=utf-8']],
  ...['data-table.js', 'models.js', 'packs.js', 'domain.js', 'browser-workspace.js', 'views-objects.js', 'studio.js', 'dialogue.js', 'app.js'].map(file =>
    ['/src/' + file, ['src/' + file, 'text/javascript; charset=utf-8']])
]);

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
    throw new WorkspaceError(415, 'invalid_content_type', 'Use application/json.');
  }
  if (Number(request.headers['content-length']) > maxBody) {
    throw new WorkspaceError(413, 'request_too_large', 'Workspace request exceeds 16 MiB.');
  }
  let length = 0;
  const buffers = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) throw new WorkspaceError(413, 'request_too_large', 'Workspace request exceeds 16 MiB.');
    buffers.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(buffers).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Expected a JSON object.');
    return data;
  } catch (error) {
    throw new WorkspaceError(400, 'invalid_json', 'Invalid JSON request: ' + error.message);
  }
}

function pathId(prefix, path) {
  if (!path.startsWith(prefix) || path.slice(prefix.length).includes('/')) return null;
  try {
    return decodeURIComponent(path.slice(prefix.length));
  } catch {
    throw new WorkspaceError(400, 'invalid_path', 'Invalid artifact ID encoding.');
  }
}

function accessFacade(workspace, actor) {
  return {
    snapshot: () => workspace.snapshot(actor),
    snapshotReadOnly: () => workspace.snapshotReadOnly(actor),
    record: id => workspace.record(actor, id),
    search: query => workspace.search(actor, query),
    comparison: id => workspace.comparison(actor, id),
    createRecord: (revision, data) => workspace.createRecord(actor, revision, data),
    reviseRecord: (revision, data) => workspace.reviseRecord(actor, revision, data),
    createSpace: (revision, data) => workspace.createSpace(actor, revision, data),
    reference: (revision, data) => workspace.reference(actor, revision, data),
    unreference: (revision, data) => workspace.unreference(actor, revision, data),
    createRelation: (revision, data) => workspace.createRelation(actor, revision, data),
    runCalculation: (revision, data) => workspace.runCalculation(actor, revision, data),
    propose: (revision, data) => workspace.propose(actor, revision, data),
    decide: (revision, data) => workspace.decide(actor, revision, data),
    evaluateModel: data => workspace.evaluateModel(actor, data),
    saveRun: (revision, data) => workspace.saveRun(actor, revision, data),
    impact: id => workspace.impact(actor, id),
    bridges: () => workspace.bridges(actor)
  };
}

function readRuntimeBuildInfo() {
  const worktreePath = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let gitHead = 'unknown';
  let branch = 'unknown';
  try {
    gitHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: worktreePath, encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim();
    branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: worktreePath, encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim();
  } catch {}
  return Object.freeze({ gitHead, branch, worktreePath });
}

const runtimeBuildInfo = readRuntimeBuildInfo();

async function api(workspace, actor, request, url, workspaceDir) {
  const path = url.pathname.slice('/api/v1'.length);
  if (request.method === 'GET') {
    if (path === '/health') {
      return {
        status: 'ok',
        format: 'concresco-local-v3',
        ...runtimeBuildInfo,
        workspaceDir: resolve(workspaceDir)
      };
    }
    if (path === '/revision') return workspace.head(actor);
    if (path === '/bridges') return workspace.bridges(actor);
    const impactId = pathId('/impact/', path);
    if (impactId) return workspace.impact(actor, impactId);
    if (path === '/records') return workspace.search(actor, url.searchParams.get('q') ?? '');
    const record = pathId('/records/', path);
    if (record) return workspace.record(actor, record);
    const checkpoint = pathId('/checkpoints/', path);
    if (checkpoint) return workspace.checkpoint(actor, checkpoint);
    const publication = pathId('/contributions/public/', path);
    if (publication) return workspace.publicArtifact(actor, publication);
    const remote = pathId('/contributions/remote/', path);
    if (remote) return workspace.reviewPublication(actor, remote);
    const contribution = pathId('/contributions/', path);
    if (contribution) return workspace.comparison(actor, contribution);
  }
  if (request.method === 'POST') {
    const { revision, data } = await readJson(request);
    if (path === '/workspace') return workspace.browserSave(actor, revision, data);
    if (path === '/records') return workspace.createRecord(actor, revision, data);
    if (path === '/records/revisions') return workspace.reviseRecord(actor, revision, data);
    if (path === '/spaces') return workspace.createSpace(actor, revision, data);
    if (path === '/spaces/references') return workspace.reference(actor, revision, data);
    if (path === '/spaces/unreference') return workspace.unreference(actor, revision, data);
    if (path === '/relations') return workspace.createRelation(actor, revision, data);
    if (path === '/calculations') return workspace.runCalculation(actor, revision, data);
    if (path === '/models/evaluate') return workspace.evaluateModel(actor, data);
    if (path === '/models/runs') return workspace.saveRun(actor, revision, data);
    if (path === '/contributions') return workspace.propose(actor, revision, data);
    if (path === '/contributions/decision') return workspace.decide(actor, revision, data);
    if (path === '/contributions/publish') return workspace.publishContribution(actor, data);
    if (path === '/contributions/import') return workspace.importPublication(actor, revision, data);
    if (path === '/migration/preview') return workspace.migration(actor, data);
    if (path === '/migration/import') return workspace.import(actor, revision, data);
  }
  throw new WorkspaceError(404, 'not_found', 'Unknown application endpoint.');
}

async function enforceMaxBody(request, limit) {
  let seen = 0;
  const onData = chunk => {
    seen += chunk.length;
    if (seen > limit) {
      request.off('data', onData);
      request.destroy(new WorkspaceError(413, 'request_too_large', 'MCP request exceeds 16 MiB.'));
    }
  };
  request.on('data', onData);
  return () => request.off('data', onData);
}

function parsePort(raw) {
  const value = Number(raw ?? 8000);
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    throw Error('Invalid CONCRESCO_PORT: ' + raw);
  }
  return value;
}
function parseCookie(header, name) {
  if (typeof header !== 'string') return '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

export async function startServer({
  directory, access, port = 8000, publicRepo, publications, agent,
  localBrowser = process.env.CONCRESCO_REQUIRE_BROWSER_TOKEN !== '1',
  localActor = process.env.CONCRESCO_LOCAL_ACTOR || '本地参与者'
} = {}) {
  const browserActor = typeof localActor === 'string' && localActor.trim() && localActor.length <= 80
    ? localActor.trim()
    : '本地参与者';
  const browserSession = localBrowser ? randomBytes(32).toString('base64url') : null;
  function hasValidBrowserSession(request) {
    if (!browserSession) return false;
    const value = parseCookie(request.headers.cookie, browserSessionCookie);
    if (value.length !== browserSession.length) return false;
    return timingSafeEqual(Buffer.from(value), Buffer.from(browserSession));
  }
  const publicationBridge = publications ?? githubPublications(publicRepo ?? process.env.CONCRESCO_PUBLIC_REPO);
  const workspace = createWorkspace(await openStore(directory), { publications: publicationBridge });
  const routeAgent = createAgentBridge(directory, agent);
  const chat = createSpaceChat(directory+'.space-dialogues','Concresco',undefined,undefined,researchHost(workspace));
  const identity = new AsyncLocalStorage();
  const assetCache = new Map();
  const mcp = toNodeHandler(createMcpHandler(() => createMcpServer(accessFacade(workspace, identity.getStore()))));
  const server = createServer(async (request, response) => {
    try {
      const port = server.address().port;
      const address = (request.headers.host || '').toLowerCase();
      if (!['127.0.0.1:' + port, 'localhost:' + port].includes(address) ||
          request.headers.origin && request.headers.origin.toLowerCase() !== 'http://' + address) {
        throw new WorkspaceError(403, 'invalid_origin', 'Use the service’s loopback address.');
      }
      let url;
      try {
        url = new URL(request.url, 'http://' + address);
      } catch {
        throw new WorkspaceError(400, 'invalid_url', 'Invalid request URL.');
      }
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'");
      if (url.pathname.startsWith('/api/v1/') || url.pathname === '/mcp') {
        let actor;
        if (url.pathname === '/mcp' || request.headers.authorization) {
          actor = await authenticate(access, request.headers.authorization);
        } else if (hasValidBrowserSession(request)) {
          const fetchSite = request.headers['sec-fetch-site'];
          if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
            throw new WorkspaceError(403, 'invalid_origin', 'Cross-site requests are not allowed.');
          }
          if (request.method !== 'GET' && request.method !== 'HEAD' &&
              request.headers.origin?.toLowerCase() !== 'http://' + address &&
              fetchSite !== 'same-origin') {
            throw new WorkspaceError(403, 'invalid_origin', 'Same-origin verification is required for state-changing requests.');
          }
          actor = { id: browserActor, scopes: allScopes };
        } else {
          actor = await authenticate(access, undefined);
        }
        if (url.pathname === '/mcp') {
          if (Number(request.headers['content-length']) > maxBody) {
            throw new WorkspaceError(413, 'request_too_large', 'MCP request exceeds 16 MiB.');
          }
          const detachLimit = await enforceMaxBody(request, maxBody);
          try {
            await identity.run(actor, () => mcp(request, response));
          } finally {
            detachLimit();
          }
        } else {
          const path = url.pathname.slice('/api/v1'.length);
          if (path === '/agent' || path.startsWith('/agent/')) {
            // Triggering a metered external service is reserved to the local browser.
            if (request.headers.authorization || !hasValidBrowserSession(request) ||
                (request.method === 'POST' && request.headers.origin?.toLowerCase() !== 'http://' + address)) {
              throw new WorkspaceError(403, 'local_only', '仅本机浏览器会话可以使用此通道。');
            }
            const body = request.method === 'POST' ? await readJson(request) : undefined;
            if (path === '/agent/space-chat' && request.method === 'POST') {
              const out = await chat(body);
              if (chat.flush) await chat.flush();
              const status = out?.error ? (/仍在回答|冲突/.test(out.error) ? 409 : 400) : 200;
              json(response, status, out);
            } else {
              json(response, 200, await routeAgent(workspace, actor, path, request.method, body));
            }
          } else if (request.method === 'GET' && path === '/workspace') {
            const { buffer } = await workspace.snapshotBuffer(actor);
            response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            response.end(buffer);
          } else {
            json(response, 200, await api(workspace, actor, request, url, directory));
          }
        }
        return;
      }
      const asset = assets.get(url.pathname);
      if (request.method !== 'GET' || !asset) throw new WorkspaceError(404, 'not_found', 'No such page.');
      const [file, type] = asset;
      if (url.pathname === '/' && browserSession) {
        response.setHeader('Set-Cookie',
          browserSessionCookie + '=' + browserSession + '; HttpOnly; SameSite=Strict; Path=/api/v1');
      }
      response.setHeader('Content-Type', type);
      const assetUrl = new URL('../' + file, import.meta.url);
      const info = await stat(assetUrl);
      const cached = assetCache.get(url.pathname);
      if (cached && cached.mtimeMs === info.mtimeMs && cached.ctimeMs === info.ctimeMs &&
          cached.size === info.size && cached.ino === info.ino) {
        response.end(cached.buffer);
      } else {
        const buffer = await readFile(assetUrl);
        assetCache.set(url.pathname, { mtimeMs: info.mtimeMs, ctimeMs: info.ctimeMs, size: info.size, ino: info.ino, buffer });
        response.end(buffer);
      }
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const failure = error instanceof WorkspaceError ? error : null;
      if (!failure) console.error(error);
      if (failure?.status === 401) response.setHeader('WWW-Authenticate', 'Bearer realm="Concresco"');
      json(response, failure?.status ?? 500, {
        error: failure?.code ?? 'internal_error',
        message: failure?.message ?? 'The workspace could not complete the request.',
        details: failure?.details
      });
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { server, origin: 'http://127.0.0.1:' + server.address().port };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { server, origin } = await startServer({ ...runtimePaths(), port: parsePort(process.env.CONCRESCO_PORT) });
  server.on('error', err => console.error('Server error:', err));
  const shutdown = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  console.log('Concresco: ' + origin);
}
