import { strict as assert } from 'node:assert';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { allScopes, createCredential } from '../runtime/access.js';
import { connectWorkspace } from '../runtime/client.js';
import { startServer } from '../runtime/server.js';
import { initialRevision } from '../runtime/store.js';

test('browser creates a research record, reloads after restart, and reviews an MCP proposal',
  { timeout: 40_000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'concresco-browser-'));
    const paths = { directory: join(root, 'data'), access: join(root, 'access') };
    let running = await startServer({ ...paths, port: 0, localActor: 'browser-owner' });
    const stop = async () => new Promise(resolve => {
      running.server.close(resolve);
      running.server.closeAllConnections();
    });
    t.after(async () => { await stop(); await rm(root, { recursive: true, force: true }); });
    const owner = await createCredential(paths.access, 'browser-owner', allScopes);
    const agent = await createCredential(paths.access, 'browser-review-agent', ['read', 'propose']);
    let api = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });
    await api.import(initialRevision, globalThis.ConcrescoDomain.seed());
    const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
    t.after(() => browser.close());
    const errors = [];
    async function open() {
      const page = await browser.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(running.origin);
      await page.getByText('文件工作区', { exact: false }).first().waitFor({ state: 'visible' });
      return page;
    }
    let page = await open();
    await page.getByRole('button', { name: '＋ 新起点' }).click();
    await page.getByLabel('性质').selectOption('research');
    await page.getByLabel('标题', { exact: true }).fill('浏览器持久化研究记录');
    await page.getByLabel('内容', { exact: true }).fill('用于验证真实浏览器、服务重启与审查。');
    await page.getByLabel('初始所在空间').selectOption('concresco');
    await page.getByRole('button', { name: '创建记录', exact: true }).click();
    await page.getByRole('status').getByText('新起点已创建。').waitFor();
    const { records, revision } = await api.search('浏览器持久化研究记录');
    assert.equal(records.length, 1);
    const [record] = records;
    assert.equal((await api.record(record.id)).record.versions[0].author, 'browser-owner');
    await page.close();
    await stop();
    running = await startServer({ ...paths, port: 0, localActor: 'browser-owner' });
    api = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });
    page = await open();

    const client = new Client({ name: 'browser-e2e', version: '1' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', running.origin), {
      requestInit: { headers: { Authorization: 'Bearer ' + agent } }
    }));
    const read = await client.callTool({ name: 'concresco_read_record', arguments: { id: record.id } });
    assert.equal(read.structuredContent.record.versions[0].title, record.title);
    await client.callTool({ name: 'concresco_propose', arguments: {
      revision, itemId: record.id, spaceId: 'concresco', base: record.versionId,
      title: '浏览器贡献候选', body: '服务端候选正文', reason: '端到端审查'
    } });
    await page.getByRole('button', { name: '重新读取' }).click();
    await page.getByRole('button', { name: /^贡献/ }).click();
    await page.getByText('端到端审查', { exact: true }).first().waitFor();
    await page.locator('.proposal-row').filter({ hasText: '浏览器贡献候选' })
      .getByRole('button', { name: '查看差异' }).click();
    await page.getByRole('button', { name: '在本空间采用' }).click();
    await page.getByRole('status').getByText('已采用新版本，其他空间不受影响。').waitFor();
    const adopted = await api.snapshot();
    assert.equal(adopted.state.proposals.find(entry => entry.itemId === record.id).status, 'adopted');
    assert.deepEqual(errors, []);
  });

test('browser rejects stale concurrent writes without data loss and previews JSON imports',
  { timeout: 40_000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'concresco-browser-conflict-'));
    const paths = { directory: join(root, 'data'), access: join(root, 'access') };
    const running = await startServer({ ...paths, port: 0, localActor: 'browser-owner' });
    t.after(async () => {
      await new Promise(resolve => {
        running.server.close(resolve);
        running.server.closeAllConnections();
      });
      await rm(root, { recursive: true, force: true });
    });
    const owner = await createCredential(paths.access, 'browser-owner', allScopes);
    const agent = await createCredential(paths.access, 'concurrent-agent', ['read', 'write']);
    const ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });
    const agentApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: agent });
    const seeded = await ownerApi.import(initialRevision, globalThis.ConcrescoDomain.seed());

    const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
    t.after(() => browser.close());
    const errors = [];
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(running.origin);
    await page.getByText('文件工作区', { exact: false }).first().waitFor({ state: 'visible' });

    await agentApi.createRecord(seeded.revision, {
      kind: 'research', title: '后台并发记录', body: 'Should not be overwritten by stale browser save.', spaceId: 'concresco'
    });

    await page.getByRole('button', { name: '＋ 新起点' }).click();
    await page.getByLabel('标题', { exact: true }).fill('浏览器并发草稿');
    await page.getByLabel('内容', { exact: true }).fill('Expected to hit 409 conflict.');
    await page.getByRole('button', { name: '创建记录', exact: true }).click();
    await page.getByRole('status').getByText('工作区已有更新。草稿仍在本页，可先导出再重新读取。').waitFor();
    await page.locator('#localStatus').getByText('草稿未保存', { exact: false }).waitFor();

    const afterConflict = await ownerApi.snapshot();
    assert.equal(afterConflict.state.items.some(i => i.versions.some(v => v.title === '浏览器并发草稿')), false);
    assert.equal(afterConflict.state.items.some(i => i.versions.some(v => v.title === '后台并发记录')), true);

    await page.getByRole('button', { name: '重新读取' }).click();
    await page.getByRole('button', { name: '确认重新读取' }).click();
    await page.getByRole('status').getByText('已读取工作区最新版本。').waitFor();
    await page.getByRole('button', { name: /全部记录/ }).click();
    await page.getByText('后台并发记录', { exact: true }).first().waitFor();

    const importFile = join(root, 'additive-import.json');
    await writeFile(importFile, JSON.stringify({
      format: 'concresco-local-v3',
      items: [{
        id: 'browser-import-probe', kind: 'observation',
        versions: [{
          id: 'browser-import-probe-v1', parent: null, title: '浏览器导入预览记录',
          body: 'Imported cleanly via preview modal.', author: 'exporter', at: '2026-12-12T00:00:00.000Z'
        }]
      }],
      spaces: [], relations: [], proposals: [], events: [], sim: { mpc: 0.65, spend: 10 }, author: 'exporter'
    }));
    await page.locator('#importFile').setInputFiles(importFile);
    await page.getByRole('heading', { name: '工作区导入预览' }).waitFor();
    await page.getByText('新增 items 1', { exact: false }).waitFor();
    await page.getByRole('button', { name: '导入新增数据' }).click();
    await page.getByRole('status').getByText('导入已完成。').waitFor();
    const afterImport = await ownerApi.search('浏览器导入预览记录');
    assert.equal(afterImport.records.length, 1);

    await page.getByRole('button', { name: /Concresco 自身/ }).click();
    await page.getByRole('button', { name: '＋ 编辑结构草案' }).click();
    await page.getByRole('button', { name: '＋ 新部分' }).click();
    await page.locator('#f-partEntry').selectOption('product');
    await page.getByLabel('为什么改变这一结构？').fill('验证结构提案与采用历史保护');
    await page.getByRole('button', { name: '提交结构提议' }).click();
    await page.getByRole('status').getByText('结构提议已提交，当前结构未改变。').waitFor();
    await page.locator('.proposal-row').filter({ hasText: '验证结构提案与采用历史保护' })
      .getByRole('button', { name: '比较结构' }).click();
    await page.getByRole('button', { name: '采用结构' }).click();
    await page.getByRole('status').getByText('新结构已采用，记录内容与其他空间不变。').waitFor();
    const afterStruct = await ownerApi.snapshot();
    const concrescoSpace = afterStruct.state.spaces.find(s => s.id === 'concresco');
    const lastStructProposal = concrescoSpace.structure.proposals.at(-1);
    assert.equal(lastStructProposal.status, 'adopted');
    assert.equal(lastStructProposal.decidedBy, 'browser-owner');
    assert.equal(concrescoSpace.structure.head, lastStructProposal.revisionId);

    await page.getByRole('button', { name: '引用记录' }).click();
    await page.getByLabel('记录及版本').selectOption(JSON.stringify(['transfer', 'transfer-v1']));
    await page.getByRole('button', { name: '引用', exact: true }).click();
    await page.getByRole('status').getByText('已引用原记录。').waitFor();
    const afterLink = await ownerApi.snapshot();
    assert.equal(afterLink.state.spaces.find(s => s.id === 'concresco').refs.some(r => r.itemId === 'transfer'), true);

    await page.getByRole('button', { name: '移出当前空间（不删除记录）' }).click();
    await page.getByRole('button', { name: '移出引用' }).click();
    await page.getByRole('status').getByText('已移出引用。').waitFor();
    const afterUnlink = await ownerApi.snapshot();
    assert.equal(afterUnlink.state.spaces.find(s => s.id === 'concresco').refs.some(r => r.itemId === 'transfer'), false);
    assert.equal(afterUnlink.state.items.some(i => i.id === 'transfer'), true);
    // Create a reading path through the structure editor on the product workspace.
    await page.locator('.sidebar [data-act="home"]').click();
    await page.locator('.read-shelf h2 a').first().click();
    await page.locator('.reader').waitFor();
    const pinned = concrescoSpace.refs.find(r => r.itemId === 'product').versionId;
    const title = afterUnlink.state.items.find(i => i.id === 'product').versions.find(v => v.id === pinned).title;
    assert.equal(await page.locator('.reader h1').textContent(), title);
    await page.locator('.reader .read-choices a').first().click();
    await page.waitForURL(/focus=product/);
    await page.reload();
    await page.locator('.reader h1').waitFor();
    assert.equal(await page.locator('.reader h1').textContent(), title);
    await page.locator('.read-actions [data-act="vx-open-inquiry"]').click();
    await page.locator('.read-back').click();
    await page.locator('.reader h1').waitFor();
    assert.equal(await page.locator('.reader h1').textContent(), title);
    assert.deepEqual(errors, []);
  });

test('home surfaces sibling proposals, pinned replies and independent synthesis across reload and adoption',
  {timeout: 45000}, async t => {
    const root = await mkdtemp(join(tmpdir(), 'concresco-discussion-'));
    const access = join(root, 'access');
    const running = await startServer({directory: join(root, 'data'), access, port: 0, localActor: 'test-editor'});
    t.after(async () => {
      await new Promise(resolve => {running.server.close(resolve); running.server.closeAllConnections();});
      await rm(root, {recursive: true, force: true});
    });
    const token = await createCredential(access, 'test-editor', allScopes);
    const api = connectWorkspace({CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: token});
    const seed = globalThis.ConcrescoDomain.seed();
    seed.spaces.reverse();
    seed.spaces[0].refs.push({itemId:'architecture',versionId:'architecture-v1'});
    const {revision} = await api.import(initialRevision,seed);
    const candidate = await api.propose(revision,{
      itemId:'architecture', spaceId:'concresco', base:'architecture-v1',
      title:'第二个候选',body:'同一证据有不同边界。\n同一证据未必支持另一项判断。',reason:'未采纳的对照材料'
    });
    const browser = await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
    t.after(()=>browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    const button = name=>page.getByRole('button',{name,exact:true});
    const noOverflow = async()=>assert.equal(await page.evaluate(()=>
      document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('dialog[open],main')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)),true);
    await page.goto(running.origin);
    await button('并排对照 · 2').click();
    await page.locator('.candidate').filter({hasText:'第二个候选'}).getByText('写回应').click();
    await button('引用选中文字').click();
    await page.getByLabel('你的回应').fill('需要进一步复核。');
    await button('保存回应').click();
    await page.getByRole('alert').getByText(/请重新选中原文/).waitFor();
    await page.locator('#original').evaluate(el=>el.setSelectionRange(el.value.lastIndexOf('同一证据'),el.value.lastIndexOf('同一证据')+4));
    await button('引用选中文字').click();
    await page.getByLabel('回应方式').selectOption('质疑');
    await api.createRecord(candidate.revision,{kind:'question',title:'同时出现的新问题',body:'保留并发工作'});
    await button('保存回应').click();
    await page.getByText(/草稿已保留/).waitFor();
    assert.equal(await page.getByLabel('你的回应').inputValue(),'需要进一步复核。');
    await button('保存回应').click();
    await page.locator('.candidate .reply').waitFor();
    const after = await api.snapshot();
    const record = after.state.items.at(-1).versions[0];
    assert.equal(record.author,'test-editor');
    assert.deepEqual(record.replyTo,{itemId:'architecture',versionId:candidate.versionId,
      stance:'质疑',quote:'同一证据',start:'同一证据有不同边界。\n'.length});
    assert.deepEqual(after.state.spaces.map(s=>s.refs),seed.spaces.map(s=>s.refs));
    await page.reload();
    await page.getByRole('button',{name:/继续对照/}).click();
    await page.locator('dialog .reply').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('main [data-act="citation"]').click();
    assert.equal(await page.locator('mark').textContent(),'同一证据');
    await button('搜索全部版本').click();
    await page.getByLabel('搜索记录').fill('未采纳的对照材料');
    await page.locator('.record').getByText('第二个候选').click();
    assert.equal(await page.locator('.detail .title').innerText(),'第二个候选');
    await button('关闭详情').click();
    await button('返回总览').click();
    await page.setViewportSize({width:390,height:844});
    await noOverflow();
    await button('并排对照 · 2').click();
    await noOverflow();
    await button('提出另一份方案').click();
    await page.getByLabel('标题',{exact:true}).fill('综合两项设想');
    await page.getByLabel('新内容').fill('先验证两种解释的适用条件。');
    page.once('dialog',dialog=>dialog.dismiss());
    await page.keyboard.press('Escape');
    assert.equal(await page.getByLabel('新内容').inputValue(),'先验证两种解释的适用条件。');
    await button('提交提议').click();
    await page.getByText('贡献比较',{exact:true}).waitFor();
    await noOverflow();
    assert.equal(await page.locator('dialog .discussion-links .notice').count(),2);
    const proposed = await api.snapshot();
    assert.equal(proposed.state.proposals.filter(p=>p.status==='open').length,3);
    assert.deepEqual(proposed.state.spaces.map(s=>s.refs),seed.spaces.map(s=>s.refs));
    await button('在本空间采用').click();
    await page.getByText('已采用新版本，其他空间不受影响。').waitFor();
    const final = await api.snapshot();
    assert.equal(final.state.spaces[0].refs.at(-1).versionId,'architecture-v1');
    assert.equal(final.state.spaces[1].refs.find(r=>r.itemId==='architecture').versionId,final.state.proposals.at(-1).next);
    await page.getByText('基线已变').waitFor();
    await page.locator('.proposal-row').filter({hasText:'第二个候选'}).getByText('查看差异').click();
    assert.ok(await button('在本空间采用').isDisabled());
    await page.locator('dialog .reply').getByText('需要进一步复核。').waitFor();
    await page.locator('dialog .discussion-links').getByText(/后续提议/).click();
    await page.locator('dialog .diff-line').filter({hasText:'综合两项设想'}).first().waitFor();
    assert.deepEqual(errors,[]);
  });

import {accountInput} from './journey.mjs';

test('read an account, follow an exact source, challenge a step and revisit it', {timeout:40000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'concresco-journey-'));
  const access=join(root,'access');
  const running=await startServer({directory:join(root,'data'),access,port:0});
  t.after(async()=>{
    await new Promise(resolve=>{running.server.close(resolve);running.server.closeAllConnections()});
    await rm(root,{recursive:true,force:true});
  });
  const token=await createCredential(access,'reader',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const {revision}=await api.import(initialRevision,globalThis.ConcrescoDomain.seed());
  const result=await api.propose(revision,accountInput);
  await api.propose(result.revision,{...accountInput,title:'另一份解释'});
  const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.goto(running.origin);
  await click('阅读 2 个转折 →');
  await page.getByLabel('切换叙述').selectOption('1');
  await click('乙');
  assert.equal(await page.locator('.turn').count(),1);
  await page.locator('.turn-links button').first().click();
  await click('查看依据 · 2');
  assert.equal(await page.locator('.sources img').count(),0);
  await page.locator('.sources button').first().click();
  assert.match(await page.locator('#detail .title').textContent(),/候选变体/);
  await page.locator('.trail-links button').filter({hasText:'从研究到实践'}).click();
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('跳到转折').selectOption('trial');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'turn-trial');
  await click('返回工作区');
  await page.getByRole('button',{name:/继续阅读转折/}).click();
  await click('影响待验证');
  await click('回应这个转折');
  await page.getByLabel('你的回应').fill('抽样有偏差');
  await click('保存回应');
  await page.locator('.turn .reply').waitFor();
  const snap=await api.snapshot();
  assert.deepEqual(snap.state.items.at(-1).versions[0].replyTo,{
    itemId:'product',versionId:result.versionId,stepId:'trial',stance:'回应'
  });
  await click('返回工作区');
  await page.locator('main .reply [data-act="citation"]').first().click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'turn-trial');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1),true);
  await click('审阅这份提议');
  await page.locator('dialog .diff-line').filter({hasText:'提出分层抽样'}).waitFor();
  await click('阅读发展脉络 →');
  assert.equal(await page.locator('h1').textContent(),'从研究到实践');
  assert.deepEqual(errors,[]);
});

test('browser prompts for bearer credential when localBrowser is disabled', { timeout: 30_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'concresco-browser-token-'));
  const access = join(root, 'access');
  const running = await startServer({ directory: join(root, 'data'), access, port: 0, localBrowser: false });
  t.after(async () => {
    await new Promise(resolve => { running.server.close(resolve); running.server.closeAllConnections(); });
    await rm(root, { recursive: true, force: true });
  });
  const owner = await createCredential(access, 'strict-browser-owner', allScopes);
  const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(running.origin);
  await page.getByLabel('工作区凭据').waitFor({ state: 'visible' });
  await page.getByLabel('工作区凭据').fill(owner);
  await page.getByRole('button', { name: '连接', exact: true }).click();
  await page.getByText('文件工作区', { exact: false }).first().waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
});

test('unified 6-part workspace fuses US economy, inquiry desk, custom models, staleness, bridges and MCP',
  { timeout: 60_000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'concresco-unified-'));
    const paths = { directory: join(root, 'data'), access: join(root, 'access') };
    const running = await startServer({ ...paths, port: 0, localActor: 'fusion-owner' });
    t.after(async () => {
      await new Promise(resolve => { running.server.close(resolve); running.server.closeAllConnections(); });
      await rm(root, { recursive: true, force: true });
    });
    const owner = await createCredential(paths.access, 'fusion-owner', allScopes);
    const api = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });
    const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const noOverflow = async () => assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth + 1), true);

    await page.goto(running.origin);
    await page.getByText('文件工作区', { exact: false }).first().waitFor({ state: 'visible' });

    // Load both pure-data world packs from the unified overview banner
    await page.locator('[data-act="vx-load-pack"][data-id="us-economy"]').click();
    await page.getByRole('status').getByText(/美国经济世界包/).waitFor();
    await page.locator('.sidebar [data-act="home"]').click();
    await page.locator('[data-act="vx-load-pack"][data-id="inquiry-lab"]').click();
    await page.getByRole('status').getByText(/状态实验与查询包/).waitFor();

    // 1. Objects & dynamic boundary: flip by adding finance, apply predicate, save run snapshot
    await page.locator('.sidebar [data-act="vx-go"][data-id="objects"]').click();
    await page.locator('#vx-obj-select').selectOption('us-econ-sectors');
    await page.locator('[data-act="vx-obj-lens"][data-id="boundary"]').click();
    await page.getByRole('button', { name: /纳入金融机构 · 2 项翻转/ }).click();
    await page.locator('.atlas-card tr.selected').first().getByText('294.5').waitFor();
    await page.locator('#vx-b-pred-input').fill('capital * financial < 0');
    await page.getByRole('button', { name: '应用条件' }).click();
    await page.locator('.ax-pred').getByText(/命中\s*1\s*项.*非金融公司/).waitFor();
    await page.getByRole('button', { name: '＋ 保存本次边界运行快照' }).click();
    await page.getByRole('status').getByText(/运行快照已保存.*美国经济七部门账户/).waitFor();

    // 4. Models & simulation: trade credit presets, state model edit -> stale run, custom non-US flow
    await page.locator('.sidebar [data-act="vx-go"][data-id="models"]').click();
    await page.locator('.model-chip').filter({ hasText: '商业信用约束流' }).click();
    await page.getByRole('button', { name: /收缩世界 B/ }).click();
    await page.getByRole('button', { name: '＋ 保存运行快照' }).click();
    await page.getByRole('status').getByText(/运行快照已保存.*商业信用约束流/).waitFor();

    await page.locator('.model-chip').filter({ hasText: '两盏灯的可区分性实验' }).click();
    await page.getByRole('button', { name: '引用这次结果' }).click();
    await page.getByRole('status').getByText(/运行快照已保存.*两盏灯/).waitFor();
    await page.getByRole('button', { name: '编辑规则' }).click();
    await page.locator('#f-caption').fill('两盏灯的状态 · 已修订');
    await page.getByRole('button', { name: '保存为新版本' }).click();
    await page.getByRole('status').getByText(/旧运行已待复核/).waitFor();
    await page.getByRole('button', { name: 'v2', exact: true }).waitFor();
    await page.locator('[data-act="vx-model-filter"][data-id="runs"]').click();
    await page.locator('.run-card.stale').getByText('条件已变化 · 待复核').first().waitFor();

    // Create a brand new non-US constraint-flow model in browser and edit it to v2
    await page.getByRole('button', { name: '＋ 新建约束流模型' }).click();
    await page.getByRole('button', { name: '创建约束流模型' }).click();
    await page.getByRole('status').getByText('已创建约束流模型。').waitFor();
    await page.getByText('仓库到商店物流约束流').first().waitFor();
    await page.getByRole('button', { name: '编辑约束数据' }).click();
    await page.locator('#f-title').fill('仓库到商店物流约束流 · v2');
    await page.getByRole('button', { name: '保存为新版本' }).click();
    await page.getByRole('status').getByText(/约束流新版本/).waitFor();

    // Create a custom formula model, run snapshot, edit formula -> old snapshot becomes stale
    await page.getByRole('button', { name: '＋ 新建公式模型' }).click();
    await page.locator('#f-title').fill('自定义弹性公式');
    await page.getByRole('button', { name: '创建公式模型' }).click();
    await page.getByRole('status').getByText('已创建公式模型。').waitFor();
    const amount = page.locator('[data-vx-fm-input="dG"]');
    await amount.press('ArrowRight');
    assert.match(await page.locator('.fm-change').last().innerText(), /初始.*\+/);
    await page.getByRole('button', { name: '恢复初始参数' }).click();
    assert.equal(await amount.inputValue(), '10');
    assert.equal(await page.locator('.fm-change').last().innerText(), '与初始值相同');
    await page.locator('.fm-card').getByRole('button', { name: '＋ 保存运行快照' }).click();
    await page.getByRole('status').getByText(/运行快照已保存.*自定义弹性公式/).waitFor();
    await page.getByRole('button', { name: '编辑公式规则' }).click();
    await page.locator('#f-title').fill('自定义弹性公式 · 修订版');
    await page.getByRole('button', { name: '保存为新版本' }).click();
    await page.getByRole('status').getByText(/公式模型新版本/).waitFor();
    await page.locator('[data-act="vx-model-filter"][data-id="runs"]').click();
    await page.locator('.run-card.stale').filter({ hasText: '自定义弹性公式' }).waitFor();

    // 3. Inquiry desk: graph view toggle, fork a question (with XSS string escaped) & pin side-by-side
    await page.locator('.sidebar [data-act="vx-go"][data-id="inquiry"]').click();
    await page.getByRole('button', { name: '展开与引用图' }).click();
    await page.locator('.inq-graph-svg').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '研究页' }).click();
    await page.locator('#vx-inq-select').selectOption('inq-ignore-diff');
    await page.getByRole('button', { name: '从选文展开' }).click();
    await page.locator('#f-title').fill('如果允许第三种操作呢？');
    await page.locator('#f-body').fill('测试转义 <img src=x onerror=alert(1)>');
    await page.getByRole('button', { name: '保存为独立记录' }).click();
    await page.getByRole('status').getByText(/已从选文展开/).waitFor();
    await page.locator('.inq-pin').getByText('如果允许第三种操作呢？').waitFor();
    assert.equal(await page.locator('.inq-pin img').count(), 0);

    // 5. Bridges: inspect mapping, create custom mapping, edit to v2, instantiate borrowed model
    await page.locator('.sidebar [data-act="vx-go"][data-id="bridges"]').click();
    await page.getByText('物流运输网络流').first().waitFor();
    await page.getByRole('button', { name: '＋ 新建跨世界映射' }).click();
    await page.locator('#f-title').fill('电力调度 → 金融流动性');
    await page.locator('#f-sourceWorld').fill('电力网络');
    await page.locator('#f-targetWorld').fill('金融流动性');
    await page.getByRole('button', { name: '保存跨世界映射' }).click();
    await page.getByRole('status').getByText('跨世界映射已保存。').waitFor();
    await page.getByText('电力调度 → 金融流动性').first().waitFor();
    await page.getByRole('button', { name: '编辑映射（新版本）' }).click();
    await page.locator('#f-limits').fill('电力无银行存款创造机制');
    await page.getByRole('button', { name: '保存为新版本' }).click();
    await page.getByRole('status').getByText('已保存跨世界映射新版本。').waitFor();
    await page.locator('.model-chip').filter({ hasText: '物流运输网络流' }).click();
    await page.getByRole('button', { name: '按此映射借用生成新模型' }).click();
    await page.getByRole('status').getByText(/已按映射借用生成新模型|已记录借用关系/).waitFor();
    await page.locator('main h1').filter({ hasText: '模型与推演' }).waitFor();

    // Legacy /studio.html redirects cleanly into unified workspace
    await page.goto(running.origin + '/studio.html#record=us-econ-overview&version=us-econ-overview-v1');
    await page.locator('#vx-inq-select').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#vx-inq-select').inputValue(), 'us-econ-overview');

    // Mobile responsive check (no horizontal overflow + hash navigation actually switches view)
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [tabId, heading] of [
      ['objects', '事物与构造'],
      ['inquiry', '认识与论证'],
      ['models', '模型与推演'],
      ['bridges', '世界之间']
    ]) {
      await page.goto(running.origin + '/#' + tabId);
      await page.locator('main h1').filter({ hasText: heading }).waitFor({ state: 'visible' });
      await noOverflow();
    }

    // Verify human-AI parity via MCP
    const client = new Client({ name: 'unified-browser-e2e', version: '1' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', running.origin), {
      requestInit: { headers: { Authorization: 'Bearer ' + owner } }
    }));
    const bridges = (await client.callTool({ name: 'concresco_list_bridges', arguments: {} })).structuredContent;
    assert.ok(bridges.models.some(m => m.title.includes('仓库到商店物流约束流')));
    assert.ok(bridges.mappings.some(m => m.title.includes('电力调度 → 金融流动性')));
    assert.ok(bridges.staleRuns.length >= 1);

    assert.equal((await api.snapshot()).state.items.some(i => i.versions[0].title === '如果允许第三种操作呢？'), true);
    assert.deepEqual(errors, []);
  });

test('adopted data refreshes live charts, flags claims transitively and returns an approved correction to the entry', {timeout:30000}, async t=>{
  const root=await mkdtemp(join(tmpdir(),'concresco-evidence-'));
  const paths={directory:join(root,'data'),access:join(root,'access')};
  const running=await startServer({...paths,port:0,localActor:'chart-reader'});
  t.after(async()=>{
    await new Promise(resolve=>{running.server.close(resolve);running.server.closeAllConnections()});
    await rm(root,{recursive:true,force:true});
  });
  const token=await createCredential(paths.access,'chart-reader',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const D=globalThis.ConcrescoDomain,seed=D.seed(),space=seed.spaces[0];
  const item=(id,title,kind,extra={})=>{
    const v={id:id+'1',title,body:title,parent:null,at:space.createdAt,author:'reader',...extra};
    seed.items.push({id,kind,versions:[v]});
    space.refs.push({itemId:id,versionId:v.id});
    return v;
  };
  const cite=id=>({itemId:id,versionId:id+'1'});
  const table=item('river','水位','dataset',{payload:{type:'table',columns:[{name:'年',type:'text'},{name:'水位 m',type:'number'}],rows:[['2024',2],['2025',3]]}});
  const chart=item('basin','河流观测','object',{composition:{views:[{itemId:'river',mode:'trend'}],basis:[],featured:false}});
  item('claim','水位上升','research',{composition:{views:[],basis:[cite('river')],featured:true}});
  item('second','下游判断','research',{composition:{views:[],basis:[cite('claim')],featured:false}});
  item('inflow','供水与分配','dataset',{payload:{type:'table',columns:['节点','河流','水库'].map((name,i)=>({name,type:i?'number':'text'})),rows:[['河流',0,8],['水库',5,0]]}});
  item('route','水流经过哪里？','question',{composition:{views:[{itemId:'river',mode:'compare'},{itemId:'inflow',mode:'exchange'},{itemId:'inflowRank',mode:'rank'}],basis:[],featured:false}});
  item('inflowRank','库存','dataset',{payload:{type:'table',columns:[{name:'节点',type:'text'},{name:'数量',type:'number'}],rows:[['河流',8],['水库',5]]}});
  chart.composition.views.unshift({itemId:'route',mode:'path'});
  const part=space.structure.revisions[0].parts[0];
  part.members.push('inflow','route','inflowRank');
  part.entryId='basin';part.members.push('basin','river','claim','second');
  const broken=structuredClone(seed);
  broken.items.find(i=>i.id==='second').versions[0].composition.basis[0].versionId='missing';
  assert.throws(()=>D.validate(broken),/依据/);
  const {revision}=await api.import(initialRevision,seed);
  const prop=await api.propose(revision,{spaceId:space.id,itemId:'river',base:table.id,title:table.title,body:table.body,reason:'更正读数',payload:{...table.payload,rows:[['2024',2],['2025',1]]}});
  const draft=(await api.snapshot()).state;
  assert.equal(D.reviewIndex(draft,draft.spaces[0]).affected.has('claim'),false);
  await api.decide(prop.revision,{proposalId:prop.id,status:'adopted'});
  const changed=(await api.snapshot()).state;
  const flags=D.reviewIndex(changed,changed.spaces[0]).affected;
  assert.ok(flags.has('claim')&&flags.has('second'));
  assert.equal(D.reviewIndex(changed,space).affected.has('claim'),false);
  const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4500);
  await page.goto(running.origin+'/#read='+space.id);
  await page.locator('.depth-chart').waitFor();
  assert.equal(await page.locator('.depth-row strong').innerText(),'1');
  assert.equal(await page.locator('.lens-row:not(.legend) span:last-child').innerText(),'-1');
  await page.locator('[data-look=swap]').click();
  assert.equal(await page.locator('.lens-row:not(.legend) span:last-child').innerText(),'+1');
  await page.getByRole('button',{name:'供水与分配'}).click();
  await page.locator('.lens-exchange button').first().click();
  assert.equal(await page.locator('[data-look=node]').first().inputValue(),'水库');
  await page.reload();
  await page.locator('.lens-exchange').waitFor();
  assert.equal(await page.locator('[data-look=node]').first().inputValue(),'水库');
  await page.getByRole('button',{name:'库存',exact:true}).click();
  assert.equal(await page.locator('.lens-rank button').first().locator('b').last().innerText(),'8');
  await page.locator('#inside-object').fill('水位');
  assert.ok(await page.locator('#object-matches a').count()>=2);
  await page.locator('#inside-object').fill('');
  await page.locator('.depth-digest a').filter({hasText:'水位上升'}).click();
  await page.locator('.depth-evidence.pending').waitFor();
  await page.locator('.depth-evidence [data-act="compose-view"]').click();
  await page.locator('#f-title').fill('水位下降');
  await page.locator('#f-body').fill('末次水位为 1 米。');
  await page.locator('#f-reason').fill('采用更正读数');
  await page.locator('input[name="checked"]').check();
  await page.getByRole('button',{name:'提交并比较'}).click();
  await page.locator('[data-act="decide"][data-value="adopted"]').click();
  await page.getByRole('status').getByText(/已采用新版本/).waitFor();
  await page.locator('.read-top a').first().click();
  await page.locator('.depth-digest').getByText('水位下降',{exact:true}).waitFor();
  const after=(await api.snapshot()).state;
  assert.equal(D.reviewIndex(after,after.spaces[0]).affected.has('claim'),false);
  assert.equal(D.reviewIndex(after,after.spaces[0]).affected.has('second'),true);
  assert.equal(after.items.find(i=>i.id==='claim').versions[0].body,'水位上升');
  assert.deepEqual(errors,[]);
});
test('linked models propagate signed changes, conserve versioned inputs and replay the same scenario', {timeout:30000}, async t=>{
  const root=await mkdtemp(join(tmpdir(),'concresco-evidence-'));
  const paths={directory:join(root,'data'),access:join(root,'access')};
  const running=await startServer({...paths,port:0,localActor:'chart-reader'});
  t.after(async()=>{
    await new Promise(resolve=>{running.server.close(resolve);running.server.closeAllConnections()});
    await rm(root,{recursive:true,force:true});
  });
  const token=await createCredential(paths.access,'chart-reader',allScopes);
  const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const D=globalThis.ConcrescoDomain,seed=D.seed(),space=seed.spaces[0];
  const item=(id,title,kind,extra={})=>{
    const v={id:id+'1',title,body:title,parent:null,at:space.createdAt,author:'reader',...extra};
    seed.items.push({id,kind,versions:[v]});
    space.refs.push({itemId:id,versionId:v.id});
    return v;
  };
  const cite=id=>({itemId:id,versionId:id+'1'});
  const M=globalThis.ConcrescoModels;
  const input=(id,value,min,max)=>({id,value,min,max,label:id,step:1,unit:'件'});
  const formula=(id,expr)=>({id,label:id,expr,unit:'件'});
  const source=item('w','订单','tool',{payload:{type:'formula-model',title:'订单',inputs:[input('orders',10,0,20)],formulas:[formula('qty','orders')]}});
  const matrix=item('coef','需求','dataset',{payload:{type:'table',columns:['名称','用量','仓库','包装'].map((name,i)=>({name,type:i?'number':'text'})),rows:[['仓库',1,0,0.2],['包装',0.5,0.5,0]]}});
  const model=item('pass','传递','tool',{payload:{type:'formula-model',title:'传递',inputs:[input('diff',0,-10,10),input('factor',1,0,2)],
    formulas:[formula('net','diff*factor')],chain:{source:cite('w'),table:cite('coef'),entry:'仓库',output:'qty',target:'diff',driver:'net',presets:[{label:'九件增量',source:{orders:19},values:{}}]}}});
  const part=space.structure.revisions[0].parts[0];
  part.entryId='w';part.members.push('w','coef','pass');
  const compute=(orders,factor=1)=>M.evaluateModelPayload(seed,model,{params:{source:{orders},values:{factor}}}).result.chain;
  assert.equal(compute(19).gross,15);
  assert.equal(compute(19).metrics[0].total,12.5);
  assert.equal(compute(1).gross,-15);
  assert.equal(compute(19,0).gross,0);
  matrix.payload.rows[1][2]=1;
  assert.throws(()=>D.validate(seed),/收敛/);
  matrix.payload.rows[1][2]=0.5;
  source.payload.formulas[0].unit='m';
  assert.throws(()=>D.validate(seed),/单位/);
  source.payload.formulas[0].unit='件';
  await api.import(initialRevision,seed);
  const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
  await page.goto(running.origin+'/#read='+space.id);
  await page.locator('.relay-link').click();
  await page.getByRole('button',{name:'九件增量'}).click();
  assert.equal(await page.locator('.relay-sums strong').first().innerText(),'12.5');
  await page.locator('.relay [data-act="vx-save-run"]').click();
  await page.getByRole('status').getByText(/运行快照已保存/).waitFor();
  const saved=(await api.snapshot()).state;
  const run=saved.items.find(i=>i.versions[0].payload?.modelRef?.itemId==='pass');
  const payload=run.versions[0].payload;
  assert.deepEqual(payload.inputRefs,[cite('w'),cite('coef')]);
  assert.equal(payload.result.chain.gross,15);
  await page.goto(running.origin+'/#read='+space.id+'&focus='+run.id);
  await page.reload();
  await page.locator('[data-act="vx-restore-chain"]').first().click();
  assert.equal(await page.locator('.relay-sums strong').first().innerText(),'12.5');
  await page.locator('[data-chain-var="factor"]').press('ArrowLeft');
  assert.equal(await page.locator('.relay-sums strong').first().innerText(),'0');
  await page.locator('.relay [data-act="vx-fm-edit"]').click();
  assert.equal(await page.locator('#f-entryKey').inputValue(),'仓库');
  const sp=saved.spaces.find(s=>s.id===space.id);
  sp.refs.find(r=>r.itemId==='coef').versionId='newer';
  assert.ok(D.reviewIndex(saved,sp).affected.has(run.id));
  assert.deepEqual(errors,[]);
});

test('browser reviews and adopts an MCP atomic bundle with null-safe tables, relations and reading view', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'concresco-bundle-'));
  const paths = { directory: join(root, 'data'), access: join(root, 'access') };
  const running = await startServer({ ...paths, port: 0, localBrowser: true, localActor: 'bundle-owner' });
  t.after(async () => {
    await new Promise(resolve => { running.server.close(resolve); running.server.closeAllConnections(); });
    await rm(root, { recursive: true, force: true });
  });
  const ownerToken = await createCredential(paths.access, 'bundle-owner', allScopes);
  const museToken = await createCredential(paths.access, 'muse-bundle', ['read', 'propose']);
  const ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: ownerToken });
  const seed = globalThis.ConcrescoDomain.seed();
  const { revision } = await ownerApi.import(initialRevision, seed);

  const muse = new Client({ name: 'muse-bundle', version: '1' });
  t.after(() => muse.close());
  await muse.connect(new StreamableHTTPClientTransport(new URL('/mcp', running.origin), {
    requestInit: { headers: { Authorization: 'Bearer ' + museToken } }
  }));

  const proposed = await muse.callTool({
    name: 'concresco_propose',
    arguments: {
      revision,
      spaceId: 'economics',
      title: '行业与缺值对照复合提案',
      reason: '验证复合提案包在浏览器内的审查、采用与只读阅读视图呈现',
      bundle: {
        records: [
          {
            ref: 'overview',
            kind: 'object',
            title: '行业真实分布总览',
            body: '按增加值与非农就业对照观察各行业分量。',
            composition: { featured: true, views: [{ itemId: 'sector-tbl', mode: 'rank' }], basis: [] }
          },
          {
            ref: 'sector-tbl',
            kind: 'dataset',
            title: '行业增加值与就业',
            body: '缺失值用 null 表示，不冒充 0。',
            payload: {
              type: 'table',
              columns: [
                { name: '行业', type: 'text' },
                { name: '增加值', type: 'number' },
                { name: '就业', type: 'number' }
              ],
              rows: [
                ['房地产', 4230, 2450],
                ['采矿', 398.7, null]
              ],
              meta: {
                source: 'BEA/BLS',
                edition: '2025',
                coverage: '试点 2 行',
                missingNotes: '采矿未拆出伐木，故标记为缺失',
                nonAdditive: true
              }
            }
          }
        ],
        relations: [{ from: 'overview', to: 'sector-tbl', type: '依据数据' }],
        placements: [
          { partId: 'pilot-part', partName: '行业试点', partNote: '由复合提案新建的入口部分', member: 'overview', entry: true },
          { partId: 'pilot-part', member: 'sector-tbl' }
        ],
        checks: ['为什么采矿就业显示缺失而非 0？']
      }
    }
  });
  assert.equal(proposed.isError, undefined);

  const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);

  await page.goto(running.origin);
  await page.getByText('行业与缺值对照复合提案').first().waitFor();
  await page.getByRole('button', { name: '查看提案包' }).first().click();

  await page.getByRole('heading', { name: '复合提案包' }).waitFor();
  await page.getByText('行业真实分布总览').first().waitFor();
  await page.getByText('采矿未拆出伐木，故标记为缺失').first().waitFor();
  await page.getByText('为什么采矿就业显示缺失而非 0？').waitFor();
  await page.getByRole('cell', { name: '—' }).first().waitFor();

  await page.getByRole('button', { name: '在本空间采用整个提案包' }).click();
  await page.getByRole('status').getByText(/已采用整个提案包/).waitFor();

  await page.goto(running.origin + '/#read=economics');
  await page.locator('.lens-rank').waitFor();
  await page.locator('[data-look="axis"]').selectOption('就业');
  await page.locator('.lens-rank .cell-missing').filter({ hasText: '缺失' }).waitFor();
  assert.deepEqual(errors, []);
});

test('question pins visible evidence, starts once locally and receives an MCP answer without adopting it', {timeout:35000}, async t=>{
  const root=await mkdtemp(join(tmpdir(),'concresco-dialogue-'));
  const paths={directory:join(root,'data'),access:join(root,'access')};
  const calls=[];
  const agent={channel:'agtch_demo',token:'fixture-only',request:async(url,opts)=>{
    calls.push({url,opts});
    if(opts.method==='POST')return Response.json({agent_trigger_run_id:'apirun_example',conversation_url:'https://chatgpt.com/c/example'},{status:202});
    return Response.json({id:'apirun_example',status:'completed',conversation_url:'https://example.org/c/wrong'});
  }};
  const running=await startServer({...paths,port:0,localBrowser:true,agent});
  t.after(async()=>{
    await new Promise(resolve=>{ running.server.close(resolve);running.server.closeAllConnections() });
    await rm(root,{recursive:true,force:true});
  });
  const token=await createCredential(paths.access,'owner',allScopes);
  const client=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
  const seed=globalThis.ConcrescoDomain.seed();
  const space=seed.spaces.find(s=>s.id==='economics');
  space.structure.revisions[0].parts[0].entryId='economy';
  seed.items.find(i=>i.id==='economy').versions[0].composition={views:[{mode:'compare',itemId:'econ-data'}],basis:[],featured:false};
  await client.import(initialRevision,seed);
  const ai=await createCredential(paths.access,'researcher',['read','propose']);
  const mcp=new Client({name:'chat',version:'1'});
  t.after(()=>mcp.close());
  await mcp.connect(new StreamableHTTPClientTransport(new URL('/mcp',running.origin),{
    requestInit:{headers:{Authorization:'Bearer '+ai}}
  }));
  const tool=async(name,args={})=>{
    const r=await mcp.callTool({name:'concresco_'+name,arguments:args});
    if(r.isError)throw Error(r.content[0].text);
    return r.structuredContent;
  };
  const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
  t.after(()=>browser.close());
  const p=await browser.newPage(),errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.setDefaultTimeout(5000);
  const btn=name=>p.getByRole('button',{name,exact:true});
  await p.goto(running.origin+'/#read=economics');
  await btn('问 Agent').click();
  await p.locator('#f-question').fill('不同假设如何改变结论？');
  await btn('保存问题并继续').click();
  await p.locator('#agent-send').waitFor({state:'visible'});
  const inbox=await tool('workspace_overview');
  const {id,base}=inbox.researchQuestions[0];
  const r=await tool('read_record',{id});
  assert.deepEqual(r.continuation.researchSources.map(s=>s.itemId),['economy','econ-data']);
  const trigger=running.origin+'/api/v1/agent/trigger';
  const data={revision:inbox.revision,data:{spaceId:space.id,itemId:id,base}};
  const denied=await p.request.post(trigger,{headers:{authorization:'Bearer '+ai,origin:running.origin},data});
  assert.equal(denied.status(),403);
  assert.equal(calls.length,0);
  await btn('发给工作区 Agent').click();
  await p.getByText('已排队',{exact:true}).waitFor();
  const retry=await p.request.post(trigger,{headers:{origin:running.origin},data});
  assert.equal(retry.status(),200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].opts.headers['OpenAI-Beta'],'workspace_agent_runs=v1');
  assert.match(calls[0].opts.body,/econ-data-v1/);
  assert.ok(!calls[0].opts.body.includes('fixture-only'));
  await btn('检查回答').click();
  await p.getByText('运行已结束',{exact:true}).waitFor();
  await p.getByText(/还没有回答写回/).waitFor();
  assert.equal(await p.locator('#agent-url').getAttribute('href'),'https://chatgpt.com/c/example');
  await tool('propose',{...data.data,revision:inbox.revision,title:'比较条件',body:'先核对消费倾向。',reason:'对照两种情景'});
  await btn('检查回答').click();
  await p.locator('.agent-answer').getByText('先核对消费倾向。').waitFor();
  const after=await tool('read_record',{id});
  assert.equal(after.continuation.adoptedIn[0].versionId,base);
  assert.equal(after.continuation.openProposals.length,1);
  await p.locator('.modal-foot [data-act=close-modal]').click();
  await p.reload();
  await btn('问 Agent · 1').click();
  await p.locator('.agent-row').click();
  await p.locator('.agent-answer').waitFor();
  await p.locator('.modal-foot [data-act=close-modal]').click();
  const input=p.locator('#importFile');
  assert.match(await input.getAttribute('accept'),/\.md,/);
  await input.setInputFiles({name:'新下载.MD',mimeType:'text/markdown',buffer:Buffer.from('# 本地材料\r\n<img src=x>\\n'.repeat(3100))});
  await btn('导入材料').click();
  await p.locator('.detail.open').waitFor();
  const items=(await client.snapshot()).state.items.filter(i=>i.kind==='artifact');
  assert.equal(items.length,2);
  assert.equal(items.map(i=>i.versions[0].body).join(''),'# 本地材料\n<img src=x>\\n'.repeat(3100));
  assert.equal(await p.locator('.detail .bodytext img').count(),0);
  assert.deepEqual(errors,[]);
});

test('import accepts .txt, auto-syncs stale tabs and refreshes local session after server restart',
  { timeout: 45_000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'concresco-import-resilience-'));
    const paths = { directory: join(root, 'data'), access: join(root, 'access') };
    let running = await startServer({ ...paths, port: 0, localBrowser: true, localActor: 'local-user' });
    const stop = async () => new Promise(resolve => {
      running.server.close(resolve);
      running.server.closeAllConnections();
    });
    t.after(async () => { await stop(); await rm(root, { recursive: true, force: true }); });
    const owner = await createCredential(paths.access, 'owner', allScopes);
    const agent = await createCredential(paths.access, 'bg-agent', ['read', 'write']);
    let ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });
    const seeded = await ownerApi.import(initialRevision, globalThis.ConcrescoDomain.seed());
    const agentApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: agent });

    const browser = await chromium.launch({ channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(6000);

    await page.goto(running.origin);
    await page.getByText('文件工作区', { exact: false }).first().waitFor({ state: 'visible' });

    const input = page.locator('#importFile');
    const accept = await input.getAttribute('accept');
    assert.match(accept, /\.md,/);
    assert.match(accept, /\.txt\b/);
    assert.match(accept, /\.json\b/);
    assert.ok(!accept.includes('text/markdown'), 'Should not include unregistered text/markdown MIME');

    // 1. Import a .txt file as plain-text artifact
    await input.setInputFiles({
      name: 'note-sample.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('纯文本导入测试内容\n第二行记录。')
    });
    await page.getByRole('heading', { name: '导入 Markdown' }).waitFor();
    assert.equal(await page.locator('#f-title').inputValue(), 'note-sample');
    await page.getByRole('button', { name: '导入材料', exact: true }).click();
    await page.locator('#detail .title').filter({ hasText: 'note-sample' }).waitFor();
    await page.getByRole('status').getByText('已导入 1 条材料。').waitFor();
    const afterTxt = await ownerApi.search('note-sample');
    assert.equal(afterTxt.records.length, 1);
    assert.equal(afterTxt.records[0].kind, 'artifact');

    // 2. Concurrent write makes the open tab stale; Markdown import should auto-sync and succeed
    await agentApi.createRecord(afterTxt.revision, {
      kind: 'research',
      title: '并发写入的后台研究',
      body: 'Must survive stale tab Markdown import.',
      spaceId: 'concresco'
    });
    await input.setInputFiles({
      name: 'stale-tab-import.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 陈旧标签页导入\n\n应该自动同步并保留并发记录。')
    });
    await page.getByRole('heading', { name: '导入 Markdown' }).waitFor();
    await page.getByRole('button', { name: '导入材料', exact: true }).click();
    await page.locator('#detail .title').filter({ hasText: '陈旧标签页导入' }).waitFor();
    assert.equal((await ownerApi.search('陈旧标签页导入')).records.length, 1);
    assert.equal((await ownerApi.search('并发写入的后台研究')).records.length, 1);

    // 3. Restart server on the same port (rotates browserSession cookie); open tab auto-refreshes session
    const port = running.server.address().port;
    await stop();
    running = await startServer({ ...paths, port, localBrowser: true, localActor: 'local-user' });
    ownerApi = connectWorkspace({ CONCRESCO_URL: running.origin, CONCRESCO_TOKEN: owner });

    await input.setInputFiles({
      name: 'after-restart.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 重启后自动重连导入\n\n不应弹出密码凭据框。')
    });
    await page.getByRole('heading', { name: '导入 Markdown' }).waitFor();
    await page.getByRole('button', { name: '导入材料', exact: true }).click();
    await page.locator('#detail .title').filter({ hasText: '重启后自动重连导入' }).waitFor();
    assert.equal(await page.getByLabel('工作区凭据').count(), 0);
    assert.equal((await ownerApi.search('重启后自动重连导入')).records.length, 1);

    // Also verify refresh button works cleanly on rotated session
    await stop();
    running = await startServer({ ...paths, port, localBrowser: true, localActor: 'local-user' });
    await page.getByRole('button', { name: '重新读取' }).click();
    await page.getByRole('status').getByText('已读取工作区最新版本。').waitFor();
    assert.equal(await page.getByLabel('工作区凭据').count(), 0);

    assert.ok(seeded.revision);
    assert.deepEqual(errors, []);
  });
