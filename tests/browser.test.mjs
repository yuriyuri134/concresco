import { strict as assert } from 'node:assert';
import { mkdtemp, rm } from 'node:fs/promises';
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
    let running = await startServer({ ...paths, port: 0 });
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
      await page.getByLabel('工作区凭据').fill(owner);
      await page.getByRole('button', { name: '连接', exact: true }).click();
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
    running = await startServer({ ...paths, port: 0 });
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
