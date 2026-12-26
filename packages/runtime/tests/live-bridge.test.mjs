import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { allScopes, createCredential } from '../../../runtime/access.js';
import { connectWorkspace } from '../../../runtime/client.js';
import { startServer } from '../../../runtime/server.js';
import { initialRevision } from '../../../runtime/store.js';
import '../../../src/domain.js';

test('Live v3<->v4 bridge serves / as v4, /legacy as v3, enforces auth/CSRF, blocks AI adopt, and preserves v4-native state across sync', async t => {
  const root = mkdtempSync(join(tmpdir(), 'concresco-live-bridge-'));
  const dataDir = join(root, 'data');
  const accessDir = join(root, 'access');
  const ownerToken = await createCredential(accessDir, 'owner', allScopes);
  const aiToken = await createCredential(accessDir, 'ai-proposer', ['read', 'propose']);

  const running = await startServer({
    directory: dataDir,
    access: accessDir,
    port: 0,
    localActor: '本地研究人',
    defaultUi: 'v4'
  });

  t.after(async () => {
    await new Promise(resolve => {
      running.server.close(resolve);
      running.server.closeAllConnections();
    });
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });

  // 1) GET / serves Living Object Canvas + Path=/api cookie; GET /legacy serves classic v3 UI
  const homeRes = await fetch(`${running.origin}/`);
  assert.equal(homeRes.status, 200);
  const setCookie = homeRes.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('concresco_local_session='), 'Expected session cookie on /');
  assert.ok(setCookie.includes('Path=/api'), `Expected Path=/api cookie, got: ${setCookie}`);
  const cookie = setCookie.split(';')[0];
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes('Concresco · 对象活现场'), 'Expected v4 Living Object Canvas on /');

  const legacyRes = await fetch(`${running.origin}/legacy`);
  assert.equal(legacyRes.status, 200);
  const legacyHtml = await legacyRes.text();
  assert.ok(!legacyHtml.includes('对象活现场'), 'Expected classic v3 HTML on /legacy');

  // Seed v3 workspace using owner token
  const ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: ownerToken });
  await ownerApi.import(initialRevision, globalThis.ConcrescoDomain.seed());
  const seeded = await ownerApi.snapshot();
  const firstSpace = seeded.state.spaces[0];
  const firstRef = firstSpace.refs[0];
  const firstItem = seeded.state.items.find(it => it.id === firstRef.itemId);
  const firstVer = firstItem.versions.find(v => v.id === firstRef.versionId);

  // 2) Unauthenticated /api/v4/scopes fails 401; cookie-without-Origin POST fails 403
  const unauthRes = await fetch(`${running.origin}/api/v4/scopes`);
  assert.equal(unauthRes.status, 401);

  const csrfRes = await fetch(`${running.origin}/api/v4/sandbox/capture`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '', body: 'csrf-should-fail' })
  });
  assert.equal(csrfRes.status, 403);

  // 3) Check live health flags via authenticated browser session
  const healthRes = await fetch(`${running.origin}/api/v4/health`, { headers: { Cookie: cookie } });
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.isLiveWorkspace, true);
  assert.equal(health.allowReset, false);
  assert.equal(health.allowIsolatedWrites, true);

  // 4) AI Bearer token submits proposal via v3 API -> immediately visible in v4 surfacing after auto-sync
  const aiApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: aiToken });
  const propOut = await aiApi.propose(seeded.revision, {
    itemId: firstItem.id,
    spaceId: firstSpace.id,
    base: firstVer.id,
    title: 'AI 提议的新表述',
    body: '来自 AI 的候选内容',
    reason: '验证双向实时同步'
  });
  const propId = propOut.id || propOut.proposal?.id;
  assert.ok(propId, 'Expected proposal id from propose()');

  const surfRes = await fetch(`${running.origin}/api/v4/surfacing?scope=${encodeURIComponent(firstSpace.id)}`, {
    headers: { Cookie: cookie }
  });
  assert.equal(surfRes.status, 200);
  const surfData = await surfRes.json();
  assert.ok(surfData.items.some(s => s.proposalId === propId), 'v4 surfacing should show v3 proposal immediately after auto-sync');

  // 5) AI Bearer token attempting POST /api/v4/proposals/:id/decide is blocked 403 even with spoofed body.actor
  const aiDecideRes = await fetch(`${running.origin}/api/v4/proposals/${encodeURIComponent(propId)}/decide`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aiToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      decision: 'adopted',
      actor: { id: 'spoofed-human', role: 'human', scopes: ['read', 'write', 'adopt'] }
    })
  });
  assert.equal(aiDecideRes.status, 403);
  const aiDecideErr = await aiDecideRes.json();
  assert.equal(aiDecideErr.error, 'AI_AUTO_ADOPT_FORBIDDEN');

  // 6) Local browser saves zero-title spark + WorkingContext in v4, then adopts proposal -> writes through to v3!
  const sparkRes = await fetch(`${running.origin}/api/v4/sandbox/capture`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: running.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '', body: '一段在正式活现场随手留下的无标题念头' })
  });
  assert.equal(sparkRes.status, 201);
  const sparkId = (await sparkRes.json()).presence.id;

  const ctxRes = await fetch(`${running.origin}/api/v4/contexts`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: running.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '正式现场快照', scopeId: firstSpace.id, question: '跨端同步测试' })
  });
  assert.equal(ctxRes.status, 201);
  const ctxId = (await ctxRes.json()).context.id;

  const decideRes = await fetch(`${running.origin}/api/v4/proposals/${encodeURIComponent(propId)}/decide`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: running.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'adopted', reason: '人类在正式活现场采纳' })
  });
  assert.equal(decideRes.status, 200);

  // Confirm v3 canonical store updated
  const v3SnapAfter = await ownerApi.snapshot();
  assert.equal(v3SnapAfter.state.proposals.find(p => p.id === propId)?.status, 'adopted');

  // Subsequent v3 mutation triggers re-sync -> confirm v4-native spark + WorkingContext are 100% preserved!
  await ownerApi.createRecord(v3SnapAfter.revision, {
    kind: 'research',
    title: '同步后新增的 v3 记录',
    body: '触发 v3->v4 增量同步',
    spaceId: firstSpace.id
  });

  const sparkCheck = await fetch(`${running.origin}/api/v4/presences/${encodeURIComponent(sparkId)}`, {
    headers: { Cookie: cookie }
  });
  assert.equal(sparkCheck.status, 200, 'v4-native zero-title spark must survive v3 re-sync');

  const ctxCheck = await fetch(`${running.origin}/api/v4/contexts/${encodeURIComponent(ctxId)}`, {
    headers: { Cookie: cookie }
  });
  assert.equal(ctxCheck.status, 200, 'v4-native WorkingContext must survive v3 re-sync');
});
