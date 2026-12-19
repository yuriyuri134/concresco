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
    await page.getByLabel('记录及版本').selectOption('transfer|transfer-v1');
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

test('research studio shares a model and preserves the active workspace on resumption',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'concresco-study-'));
 const access=join(directory,'access');
 const running=await startServer({directory:join(directory,'data'),access,port:0,localActor:'editor'});
 t.after(async()=>{running.server.closeAllConnections();running.server.close();await rm(directory,{recursive:true,force:true})});
 const token=await createCredential(access,'editor',allScopes);
 const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:token});
 const {revision}=await api.import(initialRevision,globalThis.ConcrescoDomain.seed());
 const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
 t.after(()=>browser.close());
 const page=await browser.newPage();page.setDefaultTimeout(3500);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const click=async name=>page.getByRole('button',{name,exact:true}).click();
 await page.goto(running.origin);
 await page.locator('.sidebar [data-act="nav"][data-id="concresco"]').click();
 await page.locator('[data-act="tab"][data-id="overview"]').click();
 await page.locator('.record[data-id="architecture"]').click();
 await api.decide(revision,{proposalId:'p-example',status:'adopted'});
 await page.reload();
 await page.getByRole('button',{name:/继续阅读.*Concresco 自身/}).click();
 await click('查看本空间采用版');
 assert.match(await page.locator('.detail .title').innerText(),/候选变体/);
 await click('在研究台展开');
 await page.locator('#body').fill('独立测试记录');
 await click('写入工作区…');await click('确认写入');
 await page.getByText('已添加独立研究记录。').waitFor();
 assert.equal((await api.snapshot()).state.items.at(-1).versions[0].replyTo.versionId,'architecture-v2');
 await page.locator('.left [data-a=pan]').click();
 await click('工具');await click('判断的依据受到了哪些质疑？');
 assert.match(await page.locator('.trail').first().innerText(),/反例/);
 await page.locator('.left [data-id=info]').click();
 await click('提取模型');await click('新建研究页');await click('引用模型');
 await page.locator('dialog [data-a=bind]').last().click();
 await click('关掉 A');await page.locator('.ok').first().waitFor();
 await page.locator('.left [data-id=info]').click();
 assert.equal(await page.locator('.experiment .ok').count(),1);
 assert.deepEqual(errors,[]);
});

test('research desk follows a candidate into a durable, reopenable MCP response', {timeout:45000}, async t=>{
 const directory=await mkdtemp(join(tmpdir(),'concresco-desk-'));
 const access=join(directory,'access');
 const running=await startServer({directory:join(directory,'data'),access,port:0,localActor:'editor'});
 t.after(async()=>{running.server.closeAllConnections();running.server.close();await rm(directory,{recursive:true,force:true})});
 const owner=await createCredential(access,'editor',allScopes);
 const reader=await createCredential(access,'reader',['read']);
 const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:owner});
 const seed=globalThis.ConcrescoDomain.seed();
 const {revision}=await api.import(initialRevision,seed);
 const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await page.goto(running.origin);
 await page.locator('#research-record').selectOption('architecture');
 await page.locator('.study-candidate[data-ver="architecture-v2"]').first().click();
 await page.locator('.chosen .diff-col').first().waitFor();
 await click('完整工作区 ↗');
 await click('原文与提案');
 await click('继续研究 v2 →');
 await page.locator('#body').fill('研究结果 <img src=x onerror=alert(1)>');
 await click('插入实验');await click('两盏灯');await click('应用并计算');
 await page.reload();
 await page.locator('.experiment').waitFor();
 assert.equal((await api.snapshot()).revision,revision);
 await click('写入工作区…');
 assert.equal(await page.locator('dialog img').count(),0);
 await click('确认写入');
 await page.locator('article a').filter({hasText:'打开上次写入'}).waitFor();
 const after=await api.snapshot(), reply=after.state.items.at(-1);
 assert.equal(after.state.items.length,seed.items.length+1);
 assert.deepEqual(after.state.spaces.map(s=>s.refs),seed.spaces.map(s=>s.refs));
 const client=new Client({name:'desk-reader',version:'1'});
 t.after(()=>client.close());
 await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',running.origin),{
   requestInit:{headers:{Authorization:'Bearer '+reader}}
 }));
 const read=async id=>(await client.callTool({name:'concresco_read_record',arguments:{id}})).structuredContent.record;
 const v=(await read(reply.id)).versions[0];
 assert.match(v.body,/研究结果/);
 assert.equal(v.replyTo.itemId,'architecture');
 assert.equal(v.replyTo.versionId,'architecture-v2');
 assert.ok((await read(v.replyTo.itemId)).versions.some(a=>a.id===v.replyTo.versionId));
 const fresh=await browser.newPage();
 fresh.setDefaultTimeout(5000);
 await fresh.goto(running.origin+'/#'+new URLSearchParams({record:reply.id,version:v.id}));
 await fresh.locator('.research-paper').waitFor();
 assert.equal(await fresh.locator('.research-paper img').count(),0);
 await fresh.locator('.research-paper [data-act="studio"]').click();
 await fresh.locator('.experiment').waitFor();
 assert.equal(await fresh.locator('.experiment [data-a="toggle"]').count(),2);
 assert.deepEqual(errors,[]);
});

test('account boundaries, constrained trade allocations and record resumption', async t=>{
 const root=await mkdtemp(join(tmpdir(),'concresco-objects-'));
 const paths={directory:join(root,'data'),access:join(root,'access')};
 const running=await startServer({...paths,port:0,localActor:'researcher'});
 t.after(async()=>{running.server.closeAllConnections();running.server.close();await rm(root,{recursive:true,force:true})});
 const owner=await createCredential(paths.access,'researcher',allScopes);
 const api=connectWorkspace({CONCRESCO_URL:running.origin,CONCRESCO_TOKEN:owner});
 await api.import(initialRevision,globalThis.ConcrescoDomain.seed());
 const browser=await chromium.launch({channel:process.env.CONCRESCO_BROWSER_CHANNEL||undefined});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1430,height:975}});
 page.setDefaultTimeout(4200);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(running.origin);
 await page.locator('#localStatus').getByText('重新读取').waitFor();
 const atlas=page.locator('.atlas');
 await atlas.getByText('非金融公司',{exact:true}).first().click();
 await atlas.getByText('部门对照',{exact:true}).click();
 assert.match(await atlas.locator('tr.selected').first().innerText(),/33\.2\s+-99\.0/);
 assert.match(await atlas.locator('.ax-inspector').innerText(),/-76\.0.*-196\.5/);
 await atlas.getByText('商业信用',{exact:true}).click();
 await atlas.getByText(/B　减少/).click();
 const slider=atlas.locator('input[data-year="25"]');
 await slider.fill('4200');
 assert.match(await atlas.locator('#ax-detail').innerText(),/2,000.0 亿/);
 await atlas.getByText('＋ 保留为对象').click();
 await page.locator('#f-question').fill('两种测量的边界能否共用？');
 await page.getByRole('button',{name:'保存到工作区'}).click();
 await page.locator('.ax-saved .ax-return').first().waitFor();
 await page.reload();await page.locator('.ax-saved .ax-return').first().click();
 assert.equal(await slider.inputValue(),'4200');
 await atlas.getByText('自由边界',{exact:true}).click();
 await atlas.getByText('纳入金融机构 · 2 项翻转 ↗',{exact:true}).click();
 assert.match(await atlas.locator('tr.selected').innerText(),/-76.0\s+-196.5\s+256.3\s+294.5/);
 await page.reload();
 assert.match(await atlas.locator('tr.selected').innerText(),/294.5/);
 const result=(await api.snapshot()).state.items.at(-1).versions[0];
 assert.match(result.body,/x25=4200/);
 assert.deepEqual(errors,[]);
});
