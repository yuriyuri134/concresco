import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { Server } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import {
  acquireLock, baseMetadata as metadata, check, chunkUtf16, cleanEnv, editablePaths,
  maxSize, page, pathSchema as path, prefix, readSource, Rejection, releaseLock,
  replaceFile as replace, revision, safeAudit, safeDockerMountSource, searchSnapshots,
  sha, snapshot, suiteFiles, verifyCredentialFile
} from './core.mjs';

const specs = {
  capabilities: ['Show development identity, editable files, source and release versions.', {}],
  search: ['Literal source search with line numbers. Pages of 50 matches.', {query:z.string().min(1).max(200), ...page}],
  read: ['Read source with SHA-256. Offset counts UTF-16 units.', {path, ...page}],
  write: ['Replace one tracked UTF-8 source file if source version and SHA-256 match.', {version:revision, path, expectedSha256:revision, content:z.string().max(maxSize)}],
  status: ['Git HEAD and scoped working tree status.', {}],
  diff: ['Diff one source file against HEAD. Offset counts UTF-16 units.', {path, ...page}],
  test: ['Run the fixed offline project tests for this source version.', {version:revision}],
  build: ['Build this tested version in an isolated container.', {version:revision}],
  deploy: ['Activate a tested and built snapshot. Server code requires separate local release approval.', {version:revision, expectedActive:revision}],
  rollback: ['Restore the preceding release while keeping workspace data.', {expectedActive:revision}]
};
const readOnly = new Set(['capabilities','search','read','status','diff']);
export const developmentTools = Object.entries(specs).map(([key,[description,shape]]) => ({
  name:prefix+key, description, inputSchema:z.toJSONSchema(z.strictObject(shape), {io:'input'}),
  annotations:{readOnlyHint:readOnly.has(key), destructiveHint:['write','deploy','rollback'].includes(key), openWorldHint:false}
}));

function stage(folder, files) {
  mkdirSync(folder);
  for (const [name, text] of files) {
    const file = join(folder,name);
    mkdirSync(dirname(file), {recursive:true});
    writeFileSync(file,text,{flag:'wx'});
  }
}

function runIsolated(config, operation, files) {
  const folder = join(config.state, 'scratch-' + randomUUID());
  const container = 'concresco-' + randomUUID();
  check(/^sha256:[a-f0-9]{64}$/.test(config.image), 'image_required');
  const mountSrc = safeDockerMountSource(folder);
  const mountModules = safeDockerMountSource(join(config.studio, 'node_modules'));
  const env = cleanEnv();
  const args = ['run','--rm','--pull=never','--name',container,'--network=none',
    '--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
    '--pids-limit=128','--memory=768m','--cpus=2','--user=node','--workdir=/project',
    '--tmpfs=/tmp:rw,nosuid,nodev,size=192m,mode=1777',
    '--mount','type=bind,source='+mountSrc+',target=/project,readonly',
    '--mount','type=bind,source='+mountModules+',target=/project/node_modules,readonly',
    '--tmpfs=/project/dist:rw,nosuid,nodev,size=16m,mode=1777',
    '--env','HOME=/tmp',config.image,'npm','--ignore-scripts','--offline',
    ...(operation==='test'?['test']:['run','build'])];
  try {
    stage(folder, files);
    mkdirSync(join(folder,'node_modules'));
    mkdirSync(join(folder,'dist'));
    const output = execFileSync(config.docker,args,{env,encoding:'utf8',windowsHide:true,
      stdio:['ignore','pipe','pipe'],timeout:90000,maxBuffer:512*1024});
    return {passed:true, tests:Number(output.match(/(?:pass|passed) (\d+)/)?.[1]) || undefined};
  } catch (error) {
    if (error.signal || error.code) {
      try { execFileSync(config.docker,['rm','-f',container],{env,windowsHide:true,stdio:'ignore',timeout:10000}); }
      catch { /* The container may already have exited. */ }
    }
    const output = String(error.stdout || '');
    return {passed:false, exitCode:error.status, failedTests:[...new Set(output.match(/tests\/[\w.-]+\.mjs:\d+/g) || [])].slice(0,12)};
  } finally { rmSync(folder,{recursive:true,force:true,maxRetries:3}); }
}

export function createDevelopment(config, credential) {
  const root = realpathSync.native(config.root);
  const state = realpathSync.native(config.state);
  const gitEnv = cleanEnv();
  const audit = (operation, result, info={}) => safeAudit(state, {actor:config.actor,operation,result,...info});
  const git = (...args) => execFileSync(config.git,['--no-optional-locks','-c','core.fsmonitor=false',
    '-c','core.hooksPath=disabled','-c','color.ui=false',...args],{cwd:root,env:gitEnv,encoding:'utf8',windowsHide:true,
    timeout:10000,maxBuffer:2*1024*1024,stdio:['ignore','pipe','pipe']});
  const pointer = join(state,'active.json');
  const readActive = () => JSON.parse(readFileSync(pointer,'utf8'));
  function activate(current, target, rollback) {
    const next = {active:target, previous:current.active};
    const pending = join(state,'pending.json');
    check(!existsSync(pending),'recovery_required');
    replace(pending,JSON.stringify(current));
    try {
      replace(pointer,JSON.stringify(next));
      config.restart(target);
      unlinkSync(pending);
      return {...next,rollback};
    } catch {
      try {
        replace(pointer,JSON.stringify(current));
        config.restart(current.active);
        unlinkSync(pending);
      } catch {
        throw new Rejection('recovery_required');
      }
      throw new Rejection('activation_failed_restored');
    }
  }
  function execute(op, args) {
    const names = git('ls-tree','-r','--name-only','HEAD').trim().split(/\r?\n/)
      .filter(name => editablePaths.has(name) || metadata.includes(name)).sort();
    check(names.length===editablePaths.size+metadata.length,'source_set_changed');
    const editable = names.filter(name => editablePaths.has(name));
    if (args.path) check(names.includes(args.path),'path_denied');
    const name = args.path;
    const active = readActive();
    if (op==='read') {
      const text = readSource(root,name);
      return {sha256:sha(text),...chunkUtf16(text,args.offset)};
    }
    if (op==='write') {
      check(editable.includes(name),'read_only');
      check(!args.content.includes('\0') && Buffer.byteLength(args.content)<=maxSize &&
        Buffer.from(args.content).toString()===args.content,'invalid_content');
      const head = git('rev-parse','HEAD').trim();
      check(snapshot(root,names).version===args.version,'stale_source');
      const before = readSource(root,name);
      check(sha(before)===args.expectedSha256,'stale_file');
      check(git('rev-parse','HEAD').trim()===head,'stale_source');
      replace(join(root,name),args.content);
      return {path:name,sha256:sha(args.content),version:snapshot(root,names).version};
    }
    if (op==='diff') {
      readSource(root,name);
      return chunkUtf16(git('diff','--no-ext-diff','--no-textconv','--no-renames','HEAD','--',name),args.offset);
    }
    if (op==='status') return {head:git('rev-parse','HEAD').trim(),
      changes:git('status','--porcelain=v1','--untracked-files=no','--',...names).trimEnd()};
    if (op==='rollback') {
      check(active.active===args.expectedActive,'stale_release');
      check(active.previous && revision.safeParse(active.previous).success,'no_previous_release');
      if(active.previous!==config.base) {
        check(snapshot(join(state,'releases',active.previous),names).version===active.previous,'release_changed');
      }
      return activate(active,active.previous,true);
    }
    const {files, version} = snapshot(root,names);
    const receipt = join(state, version+'.json');
    const suite = snapshot(root,suiteFiles);
    const saved = existsSync(receipt) ? JSON.parse(readFileSync(receipt,'utf8')) : {};
    const gates = saved.suite===suite.version ? saved : {};
    if (op==='capabilities') return {actor:config.actor,version,editable,readOnly:metadata,...active,gates};
    if (op==='search') return searchSnapshots(files, args.query, args.offset);
    check(version===args.version,'stale_source');
    check(readSource(root,'package.json')===readSource(config.studio,'package.json'),'manifest_changed');
    if (op==='test' || op==='build') {
      if(op==='build') check(gates.test,'test_required');
      // Invalidate previous success even if staging or process startup fails.
      replace(receipt,JSON.stringify({suite:suite.version,test:op==='build'}));
      const result = runIsolated(config,op,op==='test' ? [...files,...suite.files] : files);
      const updated = op==='test'?{test:result.passed}:{test:true,build:result.passed};
      replace(receipt,JSON.stringify({suite:suite.version,...updated}));
      return {version,...result};
    }
    check(op==='deploy' && gates.test && gates.build,'checks_required');
    check(active.active===args.expectedActive,'stale_release');
    if(active.active===version) return {...active,alreadyActive:true};
    const hostChanged=files.some(([file,text]) =>
      (file.startsWith('runtime/') || ['src/domain.js','src/data-table.js','src/models.js','scripts/build.mjs'].includes(file)) &&
      (!existsSync(join(config.studio,file)) || readSource(config.studio,file)!==text));
    if(hostChanged) check(existsSync(join(state,'approved-'+version)),'local_server_review_required');
    const destination = join(state,'releases',version);
    if (!existsSync(destination)) {
      const temporary = join(state,'release-'+randomUUID());
      stage(temporary,files);
      renameSync(temporary,destination);
    }
    check(snapshot(destination,names).version===version,'release_changed');
    return activate(active,version,false);
  }
  return (name,input={}) => {
    const key = developmentTools.find(tool=>tool.name===name)?.name.slice(prefix.length);
    const lock = join(state,'operation.lock');
    let fd;
    try {
      check(verifyCredentialFile(join(state,'developer.sha256'), credential),'forbidden');
      check(key,'unknown_tool');
      const parsed = z.strictObject(specs[key][1]).safeParse(input);
      check(parsed.success,'invalid_arguments');
      const {path,version,expectedSha256} = parsed.data;
      audit(key,'requested',{path:editablePaths.has(path)?path:undefined,version,expectedSha256});
      if (!readOnly.has(key)) fd = acquireLock(lock);
      const data=execute(key, parsed.data);
      audit(key,data.passed===false?'failed':'ok',{sha256:data.sha256,active:data.active});
      return {structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}],isError:data.passed===false};
    } catch (error) {
      const code = error instanceof Rejection ? error.message : 'operation_failed';
      audit(key || 'unknown',code);
      return {isError:true,content:[{type:'text',text:code}]};
    } finally {
      releaseLock(fd, lock);
    }
  };
}

export async function serveDevelopment(config, credential) {
  const call=createDevelopment(config,credential);
  const server=new Server({name:'Concresco Development',version:'1.0.0'},{capabilities:{tools:{}}});
  server.setRequestHandler('tools/list',()=>({tools:developmentTools}));
  server.setRequestHandler('tools/call',request=>call(request.params.name,request.params.arguments));
  await server.connect(new StdioServerTransport());
}
