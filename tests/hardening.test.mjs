import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../runtime/store.js';
import { createWorkspace } from '../runtime/workspace.js';
import { startServer } from '../runtime/server.js';
import { createCredential } from '../runtime/access.js';
import { connectWorkspace } from '../runtime/client.js';
import { geminiDevRpc, buildGeminiDevTools } from '../development/gemini-dev-profile.mjs';
import { createMuseServer } from '../development/muse-server.mjs';
import {
  acquireLock, chunkUtf16, redactOutput, releaseLock,
  safeDockerMountSource, timingSafeEqualHex
} from '../development/core.mjs';
import '../src/data-table.js';
import '../src/models.js';

test('store cache shape matches JSON disk representation (no undefined own-key browserSave failure)', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cc-store-shape-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const store = await openStore(dir);
  const ws = createWorkspace(store);
  const actor = { id: 'owner', scopes: ['read', 'write', 'propose', 'edit-workspace'] };
  const init = await ws.snapshot(actor);
  const sp = await ws.createSpace(actor, init.revision, { name: 'Shape Test', description: '' });
  const rec = await ws.createRecord(actor, sp.revision, { kind: 'research', title: 'No payload', body: 'text', spaceId: sp.id });
  const rev = await ws.reviseRecord(actor, rec.revision, { itemId: rec.id, parent: rec.versionId, title: 'Branch', body: 'v2' });
  const prop = await ws.propose(actor, rev.revision, { spaceId: sp.id, itemId: rec.id, base: rec.versionId, title: 'Prop', body: 'v3', reason: 'test' });
  const fetched = JSON.parse(JSON.stringify(await ws.snapshot(actor)));
  const saved = await ws.browserSave(actor, prop.revision, fetched.state);
  assert.equal(saved.revision, prop.revision);
});

test('workspace enforces params size/depth limits and client snapshotReadOnly caches unchanged revision', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cc-params-'));
  const access = mkdtempSync(join(tmpdir(), 'cc-params-acc-'));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    rmSync(access, { recursive: true, force: true, maxRetries: 3 });
  });
  const token = await createCredential(access, 'owner', ['read', 'write']);
  const running = await startServer({ directory: dir, access, port: 0 });
  t.after(() => new Promise(res => running.server.close(res)));
  const api = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: token });
  const first = await api.snapshotReadOnly();
  const second = await api.snapshotReadOnly();
  assert.equal(first, second);
  assert.equal(Object.isFrozen(first), true);

  const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
  await assert.rejects(api.evaluateModel({ itemId: 'x', versionId: 'y', params: deep }), err =>
    err.status === 422 && JSON.stringify(err.details).includes('params'));
  const big = { text: 'x'.repeat(34_000) };
  await assert.rejects(api.saveRun(first.revision, { modelItemId: 'x', modelVersionId: 'y', params: big }), err =>
    err.status === 422 && JSON.stringify(err.details).includes('params'));

  // Cookie POST without Origin or Sec-Fetch-Site: same-origin must be rejected
  const idx = await fetch(running.origin + '/');
  const cookie = (idx.headers.get('set-cookie') || '').split(';')[0];
  const csrfRes = await fetch(running.origin + '/api/v1/spaces', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: first.revision, data: { name: 'Bad', description: '' } })
  });
  assert.equal(csrfRes.status, 403);

  // Space-chat validation errors return HTTP 400 rather than HTTP 200
  const badChat = await fetch(running.origin + '/api/v1/agent/space-chat', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: running.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: first.revision, data: {} })
  });
  assert.equal(badChat.status, 400);
});

test('muse-server rejects URL-path tokens, Origin headers, and CORS preflight while enforcing Bearer auth', async t => {
  const state = mkdtempSync(join(tmpdir(), 'cc-muse-srv-'));
  t.after(() => rmSync(state, { recursive: true, force: true, maxRetries: 3 }));
  const gemTok = randomBytes(32).toString('base64url');
  const aiTok = randomBytes(32).toString('base64url');
  const museTok = randomBytes(32).toString('base64url');
  const digest = s => createHash('sha256').update(s).digest('hex');
  writeFileSync(join(state, 'gemini-dev.sha256'), digest(gemTok));
  writeFileSync(join(state, 'ai-studio-dev.sha256'), digest(aiTok));
  writeFileSync(join(state, 'muse.sha256'), digest(museTok));
  const server = createMuseServer({
    state,
    baseConfig: { state, root: state, git: 'git' },
    host: 'dev.example',
    port: 0,
    createEngine: cfg => async (name, args) => ({ content: [{ type: 'text', text: JSON.stringify({ actor: cfg.actor, name, args }) }] })
  });
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  t.after(() => new Promise(res => server.close(res)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // URL-path token is no longer accepted
  const pathTokRes = await fetch(`${origin}/concresco-dev/gemini/${gemTok}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
  });
  assert.equal(pathTokRes.status, 403);

  // OPTIONS CORS preflight rejected
  const optRes = await fetch(`${origin}/concresco-dev/gemini`, { method: 'OPTIONS' });
  assert.equal(optRes.status, 405);
  assert.equal(optRes.headers.get('access-control-allow-origin'), null);

  // Origin header rejected on Gemini route
  const origRes = await fetch(`${origin}/concresco-dev/gemini`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${gemTok}`, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
  });
  assert.equal(origRes.status, 403);

  // Valid Bearer works
  const okRes = await fetch(`${origin}/concresco-dev/gemini`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${gemTok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'concresco_gemini_dev_identity', arguments: {} } })
  });
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.match(okBody.result.content[0].text, /"channel": "concresco_gemini_dev_mcp"/);

  // AI Studio cannot call concresco_dev_write
  const aiRes = await fetch(`${origin}/concresco-dev/aistudio`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aiTok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'concresco_dev_write', arguments: {} } })
  });
  assert.equal(aiRes.status, 200);
  assert.equal((await aiRes.json()).result.isError, true);
});

test('geminiDevRpc excludes write, sanitizes schemas, and parses changesJson', async () => {
  const rawTools = [
    { name: 'concresco_dev_write', description: 'write', inputSchema: { type: 'object', properties: {} } },
    { name: 'concresco_dev_lab_edit', description: 'edit', inputSchema: { type: 'object', properties: {} } },
    { name: 'concresco_dev_read', description: 'read', inputSchema: { type: 'object', properties: { path: { type: 'string', pattern: '.*' } }, required: ['path'] } }
  ];
  const exposed = buildGeminiDevTools(rawTools);
  assert.ok(!exposed.some(t => t.name === 'concresco_dev_write'));
  assert.ok(exposed.some(t => t.name === 'concresco_gemini_dev_identity'));
  let captured = null;
  const callTool = async (name, args) => { captured = { name, args }; return { content: [{ type: 'text', text: 'ok' }] }; };
  const bad = await geminiDevRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'concresco_dev_lab_edit', arguments: { lab: 'a', expected: 'b'.repeat(40), message: 'm', changesJson: '{bad' } } }, { tools: rawTools, callTool });
  assert.equal(bad.result.isError, true);
  const good = await geminiDevRpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'concresco_dev_lab_edit', arguments: { lab: 'a', expected: 'b'.repeat(40), message: 'm', changesJson: JSON.stringify([{ op: 'put', path: 'a.js', content: '1' }]) } } }, { tools: rawTools, callTool });
  assert.equal(good.result.isError, false);
  assert.deepEqual(captured.args.changes, [{ op: 'put', path: 'a.js', content: '1' }]);
});

test('development core helpers enforce constant-time compare, mount safety, UTF-16 chunks, redaction and stale lock recovery', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cc-dev-core-'));
  try {
    const h = createHash('sha256').update('abc').digest('hex');
    assert.equal(timingSafeEqualHex(h, h), true);
    assert.equal(timingSafeEqualHex(h, '0'.repeat(64)), false);
    assert.equal(timingSafeEqualHex('short', h), false);
    assert.throws(() => safeDockerMountSource('C:\\a,b'), /unsafe_mount_path/);
    assert.equal(safeDockerMountSource('C:\\safe\\dir'), 'C:\\safe\\dir');

    const emojiText = 'a'.repeat(11999) + '🌏' + 'end';
    const p1 = chunkUtf16(emojiText, 0);
    assert.ok(!/[\uD800-\uDBFF]$/.test(p1.text));
    assert.equal(p1.pageSha256, createHash('sha256').update(p1.text).digest('hex'));
    assert.throws(() => chunkUtf16(emojiText, p1.next + 1), /invalid_offset/);

    assert.ok(!redactOutput('token sk-1234567890abcdef123456').includes('sk-1234567890'));
    assert.ok(!redactOutput('Bearer secret_tok_abc').includes('secret_tok_abc'));

    const lockPath = join(dir, 'op.lock');
    writeFileSync(lockPath, JSON.stringify({ pid: 999999999, startedAt: Date.now() - 200_000 }));
    const oldTime = new Date(Date.now() - 200_000);
    utimesSync(lockPath, oldTime, oldTime);
    const fd = acquireLock(lockPath, 1000);
    assert.ok(readFileSync(lockPath, 'utf8').includes(String(process.pid)));
    releaseLock(fd, lockPath);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('evaluateExpression rejects Object.prototype method names cleanly', () => {
  assert.throws(() => globalThis.ConcrescoModels.evaluateExpression('toString(1)'), /不支持的函数/);
  assert.throws(() => globalThis.ConcrescoModels.evaluateExpression('constructor(1)'), /不支持的函数/);
});
