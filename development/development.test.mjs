import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createDevelopment } from './development.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const trackedSourceFiles = [
  'index.html', 'studio.html', 'scripts/build.mjs',
  'src/dialogue.js', 'src/app.js', 'src/browser-workspace.js', 'src/data-table.js', 'src/domain.js', 'src/models.js',
  'src/packs.js', 'src/studio.js', 'src/style.css', 'src/views-objects.js',
  'runtime/agent.js', 'runtime/access.js', 'runtime/cli.js', 'runtime/client.js', 'runtime/mcp.js', 'runtime/publication.js',
  'runtime/server.js', 'runtime/store.js', 'runtime/workspace.js',
  'tests/browser.test.mjs', 'tests/data-table.test.mjs', 'tests/git.test.mjs', 'tests/journey.mjs', 'tests/models.test.mjs', 'tests/workspace.test.mjs'
];
const metadataFiles = ['AGENTS.md', 'package.json'];

test('development editablePaths all exist in the workspace', () => {
  const devSrc = readFileSync(join(repoRoot, 'development/development.mjs'), 'utf8');
  for (const rel of [...trackedSourceFiles, ...metadataFiles, 'development/development.mjs', 'development/development.test.mjs']) {
    assert.ok(existsSync(join(repoRoot, rel)), `Missing file on disk: ${rel}`);
    if (trackedSourceFiles.includes(rel)) {
      assert.ok(devSrc.includes(`'${rel}'`), `development.mjs missing editablePath: ${rel}`);
    }
  }
});

test('the independent development boundary rejects business credentials, extra parameters and unsafe paths', async t => {
  const work = mkdtempSync(join(tmpdir(), 'concresco-dev-repo-'));
  const state = mkdtempSync(join(tmpdir(), 'concresco-dev-state-'));
  t.after(() => {
    rmSync(work, { recursive: true, force: true });
    rmSync(state, { recursive: true, force: true });
  });

  for (const rel of [...trackedSourceFiles, ...metadataFiles, 'development/development.mjs', 'development/development.test.mjs']) {
    const dest = join(work, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, `// placeholder ${rel}\n`);
  }
  execFileSync('git', ['init'], { cwd: work, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: work, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: work, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: work, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: work, stdio: 'ignore' });

  const secret = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(secret).digest('hex');
  writeFileSync(join(state, 'developer.sha256'), digest);
  writeFileSync(join(state, 'active.json'), JSON.stringify({ active: '0'.repeat(64) }));
  const config = { state, root: work, git: 'git', actor: 'test' };
  const call = createDevelopment(config, secret);
  const denied = createDevelopment(config, randomBytes(32).toString('base64url'));

  assert.equal(denied('concresco_dev_capabilities').content[0].text, 'forbidden');
  assert.equal(call('concresco_dev_test', { version: '0'.repeat(64), command: 'echo' }).content[0].text, 'invalid_arguments');
  for (const path of ['../package.json', '.git/config', 'development/windows.mjs', 'src/app.js:stream', 'src/../index.html', 'C:/Windows/win.ini']) {
    assert.equal(call('concresco_dev_read', { path }).content[0].text, 'path_denied');
  }
  const path = 'src/studio.js';
  const before = call('concresco_dev_read', { path }).structuredContent;
  assert.ok(before.sha256);
  const { version } = call('concresco_dev_capabilities').structuredContent;
  const write = call('concresco_dev_write', { version, path, expectedSha256: '0'.repeat(64), content: 'discard' });
  assert.equal(write.content[0].text, 'stale_file');
  assert.equal(call('concresco_dev_read', { path }).structuredContent.sha256, before.sha256);
  assert.equal(call('concresco_dev_rollback', { expectedActive: '1'.repeat(64) }).content[0].text, 'stale_release');
  const client = new Client({name:'test-dev',version:'1'});
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command:process.execPath, cwd:repoRoot,
    args:['--input-type=module','-e',`
      import { serveDevelopment } from './development/development.mjs';
      await serveDevelopment(JSON.parse(process.env.TEST_DEV_CONFIG),process.env.TEST_DEV_KEY);
    `],
    env:{ TEST_DEV_CONFIG:JSON.stringify({...config,studio:work}), TEST_DEV_KEY:secret }
  }));
  const invoke=(op,args={})=>client.callTool({name:'concresco_dev_'+op,arguments:args});
  const listed=(await client.listTools()).tools;
  assert.equal(listed.length,10);
  assert.ok(listed.find(t=>t.name==='concresco_dev_write').inputSchema.required.includes('version'));
  assert.equal((await invoke('capabilities')).structuredContent.version,version);
  const edit={path, version, expectedSha256:before.sha256, content:'// changed via stdio\n'};
  const changed=(await invoke('write',edit)).structuredContent;
  assert.notEqual(changed.version,version);
  assert.match((await invoke('diff',{path})).structuredContent.text,/changed via stdio/);
  assert.equal((await invoke('write',{...edit,expectedSha256:changed.sha256})).content[0].text,'stale_source');
  assert.equal((await invoke('build',{version:changed.version})).content[0].text,'test_required');
  assert.equal((await invoke('read',{path:'development/development.mjs'})).content[0].text,'path_denied');
  writeFileSync(join(state, 'developer.sha256'), 'revoked');
  assert.equal((await invoke('status')).content[0].text,'forbidden');
  assert.equal(call('concresco_dev_status').content[0].text, 'forbidden');
  const audit = readFileSync(join(state, 'operations.jsonl'), 'utf8');
  assert.ok(!audit.includes(secret) && !audit.includes('discard'));
});
