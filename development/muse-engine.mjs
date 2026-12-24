import { extend, labTools } from './labs.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Server } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import {
  acquireLock, check, chunkUtf16, cleanEnv, DEFAULT_LAB_IMAGE, editablePaths,
  localMetadata as metadata, maxSize, modulePath, page, pathSchema as path,
  prefix, readSource, readSourceWithSig, Rejection, releaseLock,
  replaceFile as replace, revision, safeAudit, searchSnapshots, sha,
  verifyCredentialFile
} from './core.mjs';

const MAX_FILE_CACHE = 256;
const specs = {
  capabilities: ['Show development identity, editable files, source version and HEAD.', {}],
  search: ['Literal source search with line numbers. Pages of 50 matches.', {query:z.string().min(1).max(200), ...page}],
  read: ['Read source with SHA-256. Offset counts UTF-16 units.', {path, ...page}],
  write: ['Replace one tracked UTF-8 source file if source version and SHA-256 match.', {path, version:revision, expectedSha256:revision, content:z.string().max(maxSize)}],
  status: ['Git HEAD and scoped working tree status.', {}],
  diff: ['Diff one source file against HEAD. Offset counts UTF-16 units.', {path, ...page}],
};
const readOnly = new Set(['capabilities','search','read','status','diff']);
const originalTools = Object.entries(specs).map(([key,[description,shape]]) => ({
  name:prefix+key, description, inputSchema:z.toJSONSchema(z.strictObject(shape), {io:'input'}),
  annotations:{readOnlyHint:readOnly.has(key), destructiveHint:key==='write', openWorldHint:false}
}));

function readGitHeadFast(root, admin, expectedRef, git) {
  const dotGit = readFileSync(join(root, '.git'), 'utf8').trim();
  const match = /^gitdir:\s*(.+)$/i.exec(dotGit);
  if (!match || resolve(root, match[1].trim()) !== admin) return null;
  const headText = readFileSync(join(admin, 'HEAD'), 'utf8').trim();
  if (headText !== `ref: ${expectedRef}`) throw new Rejection('wrong_worktree');
  const commonDirRaw = readFileSync(join(admin, 'commondir'), 'utf8').trim();
  const commonDir = resolve(admin, commonDirRaw);
  const looseRef = join(commonDir, expectedRef);
  let head = '';
  if (existsSync(looseRef)) {
    head = readFileSync(looseRef, 'utf8').trim();
  } else {
    const packedPath = join(commonDir, 'packed-refs');
    if (existsSync(packedPath)) {
      const lines = readFileSync(packedPath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        if (!line || line.startsWith('#') || line.startsWith('^')) continue;
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2 && parts[1] === expectedRef) { head = parts[0]; break; }
      }
    }
  }
  if (!/^[a-f0-9]{40}$/.test(head)) head = git('rev-parse', 'HEAD').trim();
  const indexPath = join(admin, 'index');
  let indexSig = 'missing';
  try {
    const st = lstatSync(indexPath);
    indexSig = `${st.mtimeMs}:${st.ctimeMs}:${st.size}:${st.ino}`;
  } catch {}
  return { head, indexSig };
}

function statSig(file) {
  const st = lstatSync(file);
  check(st.isFile() && st.nlink === 1 && st.size <= maxSize, 'unsafe_file');
  return `${st.mtimeMs}:${st.ctimeMs}:${st.size}:${st.ino}`;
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
  const expectedState = config.expectedState || join(process.env.USERPROFILE || '','.concresco','private','concresco-self','development');
  if (!config.devWorktree) {
    check(process.platform==='win32' && root===dev && state===expectedState, 'invalid_development_directory');
  }
  check(config.actor==='Muse'||config.actor==='Gemini'||config.actor==='Google AI Studio','invalid_development_identity');
  const credentialHashFile = config.credentialHashFile ||
    (config.actor==='Gemini'?'gemini-dev.sha256':config.actor==='Google AI Studio'?'ai-studio-dev.sha256':'muse.sha256');
  const canWriteShared = config.actor==='Muse';

  // Instance-scoped caches with bounded LRU size and fd-matched fstat signatures (no TOCTOU).
  const fileCache = new Map();
  const headNamesCache = new Map();
  let snapshotCache = null;
  let statusCache = null;

  function cacheFile(full, entry) {
    if (fileCache.has(full)) fileCache.delete(full);
    fileCache.set(full, entry);
    while (fileCache.size > MAX_FILE_CACHE) {
      fileCache.delete(fileCache.keys().next().value);
    }
  }

  function snapshotCached(head, names) {
    const namesKey = names.join('\n');
    const sigs = new Array(names.length);
    let allFresh = snapshotCache && snapshotCache.root === root && snapshotCache.head === head && snapshotCache.namesKey === namesKey;
    const files = new Array(names.length);
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      const full = join(root, name);
      const sig = statSig(full);
      const cached = fileCache.get(full);
      if (cached && cached.sig === sig) {
        cacheFile(full, cached);
        sigs[i] = sig;
        files[i] = [name, cached.text];
      } else {
        allFresh = false;
        const fresh = readSourceWithSig(root, name);
        cacheFile(full, { sig: fresh.sig, text: fresh.text, sha256: sha(fresh.text) });
        sigs[i] = fresh.sig;
        files[i] = [name, fresh.text];
      }
    }
    const sigKey = sigs.join('|');
    if (allFresh && snapshotCache.sigKey === sigKey) return snapshotCache;
    const version = sha(JSON.stringify([head, files]));
    snapshotCache = { root, head, namesKey, sigKey, files, version };
    return snapshotCache;
  }

  function trackedStatsKey(names) {
    const sigs = new Array(names.length);
    for (let i = 0; i < names.length; i++) sigs[i] = statSig(join(root, names[i]));
    return sigs.join('|');
  }

  function resolveHeadAndNames() {
    check(realpathSync.native(root)===dev && realpathSync.native(admin)===admin, 'wrong_worktree');
    let fast = null;
    try { fast = readGitHeadFast(root, admin, expectedRef, git); } catch (e) {
      if (e instanceof Rejection) throw e;
      fast = null;
    }
    let head;
    let indexSig = 'unknown';
    if (fast) {
      head = fast.head;
      indexSig = fast.indexSig;
    } else {
      check(resolve(git('rev-parse','--show-toplevel').trim())===dev &&
        resolve(git('rev-parse','--absolute-git-dir').trim())===admin &&
        git('symbolic-ref','HEAD').trim()===expectedRef,'wrong_worktree');
      head = git('rev-parse','HEAD').trim();
    }
    let names = headNamesCache.get(head);
    if (!names) {
      names = git('ls-tree','-r','--name-only',head).trim().split(/\r?\n/)
        .filter(name => editablePaths.has(name) || modulePath(name) || metadata.includes(name)).sort();
      check([...editablePaths,...metadata].every(n=>names.includes(n)),'source_set_changed');
      if (headNamesCache.size >= 16) headNamesCache.delete(headNamesCache.keys().next().value);
      headNamesCache.set(head, names);
    }
    return { head, indexSig, names };
  }
  function execute(op, args) {
    const { head, indexSig, names } = resolveHeadAndNames();
    const editable = names.filter(name => !metadata.includes(name));
    if (args.path) check(names.includes(args.path),'path_denied');
    const name = args.path;
    if (op==='read') {
      const full = join(root, name);
      const { text, sig } = readSourceWithSig(root, name);
      const digest = sha(text);
      cacheFile(full, { sig, text, sha256: digest });
      return {sha256:digest,...chunkUtf16(text,args.offset)};
    }
    if (op==='write') {
      check(canWriteShared,'read_only');
      check(editable.includes(name),'read_only');
      check(!args.content.includes('\0') && Buffer.byteLength(args.content)<=maxSize &&
        Buffer.from(args.content).toString()===args.content,'invalid_content');
      const snap = snapshotCached(head, names);
      check(snap.version===args.version && resolveHeadAndNames().head===head,'stale_source');
      const before = readSource(root,name);
      check(sha(before)===args.expectedSha256,'stale_file');
      replace(join(root,name),args.content);
      fileCache.delete(join(root,name));
      snapshotCache = null;
      statusCache = null;
      const nextSnap = snapshotCached(head, names);
      return {path:name,sha256:sha(args.content),version:nextSnap.version};
    }
    if (op==='diff') {
      readSource(root,name);
      return chunkUtf16(git('diff','--no-ext-diff','--no-textconv','--no-renames','HEAD','--',name),args.offset);
    }
    if (op==='status') {
      const statsKey = trackedStatsKey(names);
      const cacheKey = `${root}|${head}|${indexSig}|${names.join('\n')}|${statsKey}`;
      if (indexSig !== 'unknown' && statusCache && statusCache.key === cacheKey) {
        return { head, changes: statusCache.changes };
      }
      const changes = git('status','--porcelain=v1','--untracked-files=no','--',...names).trimEnd();
      if (indexSig !== 'unknown') statusCache = { key: cacheKey, changes };
      return { head, changes };
    }
    const { files, version } = snapshotCached(head, names);
    if (op==='capabilities') return {actor:config.actor,head,version,editable,readOnly:metadata,labTools:labTools.map(t=>t.name)};
    if (op==='search') return searchSnapshots(files, args.query, args.offset);
  }
  return (name,input={}) => {
    const key = developmentTools.find(tool=>tool.name===name)?.name.slice(prefix.length);
    const lock = join(state,'operation.lock');
    let fd;
    try {
      check(verifyCredentialFile(join(state,credentialHashFile), credential),'forbidden');
      check(key,'unknown_tool');
      const parsed = z.strictObject(specs[key][1]).safeParse(input);
      check(parsed.success,'invalid_arguments');
      const {path,version,expectedSha256} = parsed.data;
      audit(key,'requested',{path:(modulePath(path)||editablePaths.has(path))?path:undefined,version,expectedSha256});
      if (!readOnly.has(key)) fd = acquireLock(lock);
      const data = execute(key, parsed.data);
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
