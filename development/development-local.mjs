import { extend, labTools } from './labs.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Server } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import {
  acquireLock, check, checkSyntax, chunkUtf16, cleanEnv, DEFAULT_LAB_IMAGE,
  editablePaths, localMetadata as metadata, maxSize, modulePath, page,
  pathSchema as path, prefix, readSource, Rejection, releaseLock,
  replaceFile as replace, revision, safeAudit, searchSnapshots, sha,
  verifyCredentialFile
} from './core.mjs';

const specs = {
  capabilities: ['Show development identity, editable files, source version and HEAD.', {}],
  search: ['Literal source search with line numbers. Pages of 50 matches.', {query:z.string().min(1).max(200), ...page}],
  read: ['Read source with SHA-256. Offset counts UTF-16 units.', {path, ...page}],
  create: ['Create a new source module exclusively in runtime, src or tests at a fresh version.',{path,version:revision,content:z.string().max(maxSize)}],
  batch: ['Validate and replace up to 12 source files with version and per-file SHA checks. Rolls back on write failure.',{version:revision,edits:z.array(z.strictObject({path,expectedSha256:revision,content:z.string().max(maxSize)})).min(1).max(12)}],
  start_docker: ['Start local Docker Desktop for offline lab tests. Does not start any project task.',{}],
  check: ['Check one JS module syntax without executing it. Returns checked SHA.',{path}],
  write: ['Replace one editable UTF-8 source file if source version and SHA-256 match.', {path, version:revision, expectedSha256:revision, content:z.string().max(maxSize)}],
  status: ['Git HEAD and scoped working tree status.', {}],
  diff: ['Diff one source file against HEAD. Offset counts UTF-16 units.', {path, ...page}],
};
const readOnly = new Set(['capabilities','search','read','status','diff','check']);
const originalTools = Object.entries(specs).map(([key,[description,shape]]) => ({
  name:prefix+key, description, inputSchema:z.toJSONSchema(z.strictObject(shape), {io:'input'}),
  annotations:{readOnlyHint:readOnly.has(key), destructiveHint:['write','batch'].includes(key), openWorldHint:false}
}));

function snapshot(root, names) {
  return { files: names.map(name => [name, readSource(root, name)]) };
}

export const developmentTools = [...originalTools, ...labTools];
export function createDevelopment(config, credential) {
  return extend({ labImage: DEFAULT_LAB_IMAGE, ...config }, createOriginal(config, credential));
}
function createOriginal(config, credential) {
  const root = realpathSync.native(config.root);
  const state = resolve(realpathSync.native(config.state));
  const audit = (operation, result, info={}) => safeAudit(state, {actor:config.actor,operation,result,...info});
  const gitEnv = cleanEnv();
  const git = (...args) => execFileSync(config.git,['--no-optional-locks','-c','core.fsmonitor=false',
    '-c','core.hooksPath=disabled','-c','color.ui=false',...args],{cwd:root,env:gitEnv,encoding:'utf8',windowsHide:true,
    timeout:10000,maxBuffer:2*1024*1024,stdio:['ignore','pipe','pipe']});
  const dev = config.devWorktree || join(process.env.USERPROFILE || '','concresco-dev-unified');
  const admin = config.gitAdmin || 'C:\\concresco\\.git\\worktrees\\concresco-dev-unified';
  const expectedRef = config.expectedRef || 'refs/heads/feature/private-development-unified';
  const liveRef = config.liveRef || 'refs/heads/feature/unified-concresco';
  const expectedState = config.expectedState || join(process.env.USERPROFILE || '','.concresco','private','concresco-self','development');
  if (!config.devWorktree) {
    check(process.platform==='win32' && root===dev && state===expectedState, 'invalid_development_directory');
  }
  check(config.actor==='Concresco Self Developer','invalid_development_identity');
  function execute(op, args) {
    check(realpathSync.native(root)===dev && realpathSync.native(admin)===admin &&
      resolve(git('rev-parse','--show-toplevel').trim())===dev &&
      resolve(git('rev-parse','--absolute-git-dir').trim())===admin &&
      git('symbolic-ref','HEAD').trim()===expectedRef,'wrong_worktree');
    if (op==='read' && (editablePaths.has(args.path)||metadata.includes(args.path)||modulePath(args.path))) {
      const relative = args.path;
      check(realpathSync.native(join(root,relative))===join(root,relative),'unsafe_path');
      const known = git('ls-files','--cached','--others','--exclude-standard','-z','--',relative).split('\0');
      check(known.includes(relative),'path_denied');
      const text = readSource(root,relative);
      return {sha256:sha(text),...chunkUtf16(text,args.offset)};
    }
    const head = git('rev-parse','HEAD').trim();
    const dockerArgs = {env:gitEnv,windowsHide:true,timeout:5000,encoding:'utf8',stdio:['ignore','pipe','ignore']};
    function engine() {
      try { return {ready:true,version:execFileSync(config.docker,['version','--format','{{.Server.Version}}'],dockerArgs).trim()}; }
      catch { return {ready:false,hint:'Docker Desktop unavailable. Check the local engine before running lab jobs.'}; }
    }
    if (op==='start_docker') {
      if (engine().ready) return {started:false,ready:true};
      execFileSync(config.docker,['desktop','start','--detach'],{...dockerArgs,timeout:15000});
      return {started:true,check:'concresco_dev_status'};
    }

    const tracked = git('ls-tree','-r','--name-only',head).trim().split(/\r?\n/);
    check([...editablePaths,...metadata].every(n=>tracked.includes(n)),'source_set_changed');
    const added = git('ls-files','--others','--exclude-standard','-z','--','runtime','src','tests').split('\0').filter(modulePath);
    const names = [...new Set([...tracked,...added,...git('diff','--cached','--name-only','--diff-filter=A','-z').split('\0').filter(modulePath)])]
      .filter(n=>editablePaths.has(n)||modulePath(n)||metadata.includes(n)).sort();
    const editable = names.filter(n=>!metadata.includes(n));
    const name = args.path;
    const current = () => sha(JSON.stringify([head,snapshot(root,names).files]));
    const validateContent = a => {
      check(!a.content.includes('\0') && Buffer.byteLength(a.content)<=maxSize && Buffer.from(a.content).toString()===a.content,'invalid_content');
    };
    if (op==='create') {
      check(modulePath(name)&&!names.includes(name),'path_denied');
      const parent = join(root,name.split('/')[0]);
      check(realpathSync.native(parent)===parent && lstatSync(parent).isDirectory(),'unsafe_path');
      validateContent(args);
      if (/\.m?js$/.test(name)) checkSyntax(root,gitEnv,name,args.content);
      check(current()===args.version&&git('rev-parse','HEAD').trim()===head,'stale_source');
      const target = join(root,name);
      check(!existsSync(target),'already_exists');
      writeFileSync(target,args.content,{flag:'wx'});
      names.push(name); names.sort();
      return {path:name,sha256:sha(args.content),version:current()};
    }
    if (op==='batch') {
      check(new Set(args.edits.map(a=>a.path)).size===args.edits.length,'duplicate_path');
      const saved = args.edits.map(a => {
        check(editable.includes(a.path),'path_denied');
        validateContent(a);
        if (/\.m?js$/.test(a.path)) checkSyntax(root,gitEnv,a.path,a.content);
        const before = readSource(root,a.path);
        check(sha(before)===a.expectedSha256,'stale_file');
        return before;
      });
      check(current()===args.version&&git('rev-parse','HEAD').trim()===head,'stale_source');
      let i = 0;
      try {
        for (const a of args.edits) {
          check(readSource(root,a.path)===saved[i],'stale_file');
          replace(join(root,a.path),a.content);
          i++;
        }
      } catch (e) {
        let rollbackFailed = false;
        while (i > 0) {
          const a = args.edits[--i];
          try {
            if (readSource(root,a.path)===a.content) replace(join(root,a.path),saved[i]);
          } catch { rollbackFailed = true; }
        }
        if (rollbackFailed) throw new Rejection('batch_rollback_incomplete');
        throw e;
      }
      return {files:args.edits.map(a=>({path:a.path,sha256:sha(a.content)})),version:current()};
    }
    if (name) check(names.includes(name),'path_denied');
    if (op==='check') {
      const content = readSource(root,name);
      checkSyntax(root,gitEnv,name,content);
      return {path:name,sha256:sha(content),passed:true};
    }
    if (op==='write') {
      check(editable.includes(name),'read_only');
      validateContent(args);
      if (/\.m?js$/.test(name)) checkSyntax(root,gitEnv,name,args.content);
      check(sha(JSON.stringify([head,snapshot(root,names).files]))===args.version &&
        git('rev-parse','HEAD').trim()===head,'stale_source');
      const before = readSource(root,name);
      check(sha(before)===args.expectedSha256,'stale_file');
      replace(join(root,name),args.content);
      return {path:name,sha256:sha(args.content),version:sha(JSON.stringify([head,snapshot(root,names).files]))};
    }
    if (op==='diff') {
      const body = readSource(root,name);
      if (!tracked.includes(name)) return {...chunkUtf16(body,args.offset),created:true};
      return chunkUtf16(git('diff','--no-ext-diff','--no-textconv','--no-renames','HEAD','--',name),args.offset);
    }
    if (op==='status') {
      const liveHead = git('rev-parse',liveRef).trim();
      return {head,liveBranchHead:liveHead,docker:engine(),sameCommit:head===liveHead,version:current(),serverToolCount:developmentTools.length,
        changes:git('status','--porcelain=v1','--untracked-files=all','--',...names).trimEnd()};
    }
    const {files} = snapshot(root,names);
    const version = sha(JSON.stringify([head,files]));
    if (op==='capabilities') return {actor:config.actor,head,version,editable,readOnly:metadata,bridge:'2.2.0',tools:developmentTools.map(t=>t.name),createPattern:'runtime/*.js|mjs, src/*.js|mjs|css, tests/*.test.mjs. Lowercase letters, numbers and hyphens.',labTools:labTools.map(t=>t.name)};
    if (op==='search') return searchSnapshots(files, args.query, args.offset);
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
      audit(key,'requested',{path:(modulePath(path)||editablePaths.has(path))?path:undefined,paths:parsed.data.edits?.map(a=>a.path).filter(modulePath),version,expectedSha256});
      if (!readOnly.has(key)) fd = acquireLock(lock);
      const data = execute(key, parsed.data);
      audit(key,data.passed===false?'failed':'ok',{sha256:data.sha256,active:data.active});
      return {...(key==='read'||key==='diff'?{}:{structuredContent:data}),content:[{type:'text',text:JSON.stringify(data)}],isError:data.passed===false};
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
  const server=new Server({name:'Concresco Development',version:'2.2.0'},{capabilities:{tools:{}}});
  server.setRequestHandler('tools/list',()=>({tools:developmentTools}));
  server.setRequestHandler('tools/call',request=>call(request.params.name,request.params.arguments));
  await server.connect(new StdioServerTransport());
}
