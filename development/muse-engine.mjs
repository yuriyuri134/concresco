import {extend,labTools} from './labs.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync, closeSync, existsSync, fstatSync, lstatSync, openSync,
  readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync
} from 'node:fs';
import { resolve, join } from 'node:path';
import { Server } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const sha = value => createHash('sha256').update(value).digest('hex');
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const path = z.string().min(1).max(160);
const page = { offset: z.number().int().min(0).optional().default(0) };
const maxSize = 512 * 1024;
const editablePaths = new Set([
  'package.json','package-lock.json',
  'index.html','studio.html','scripts/build.mjs',
  'src/dialogue.js', 'src/app.js','src/browser-workspace.js','src/data-table.js','src/domain.js','src/models.js',
  'src/packs.js','src/studio.js','src/style.css','src/views-objects.js',
  'runtime/agent.js', 'runtime/access.js','runtime/cli.js','runtime/client.js','runtime/mcp.js','runtime/publication.js',
  'runtime/server.js','runtime/store.js','runtime/workspace.js',
  'tests/browser.test.mjs','tests/data-table.test.mjs','tests/git.test.mjs','tests/journey.mjs','tests/models.test.mjs','tests/workspace.test.mjs'
]);
const modulePath = n => /^(?:runtime\/[a-z][a-z0-9-]{0,70}\.m?js|src\/[a-z][a-z0-9-]{0,70}\.(?:m?js|css)|tests\/[a-z][a-z0-9-]{0,70}\.test\.mjs)$/.test(n) && !/\/(?:aux|con|prn|nul|com[0-9]|lpt[0-9])\./.test(n);
const metadata = ['runtime/SPACE-AGENT-NOTICES.md','AGENTS.md','development/development.mjs','development/development.test.mjs','development/labs.mjs','development/labs.test.mjs','development/muse-engine.mjs','development/muse-server.mjs','development/development-local.mjs'];
const prefix = 'concresco_dev_';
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

function check(ok, code) {
  if (!ok) throw new Rejection(code);
}
class Rejection extends Error {}
function readSource(root, name) {
  const file = join(root, name);
  check(realpathSync.native(file) === file && lstatSync(file).isFile(), 'unsafe_path');
  const fd = openSync(file, 'r');
  try {
    const stat = fstatSync(fd);
    check(stat.isFile() && stat.nlink === 1 && stat.size <= maxSize, 'unsafe_file');
    const data = readFileSync(fd);
    const text = data.toString('utf8');
    check(Buffer.from(text).equals(data) && !text.includes('\0'), 'invalid_utf8');
    return text;
  } finally { closeSync(fd); }
}

function replace(file, content) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  writeFileSync(temporary, content, {flag:'wx',mode:0o600});
  try { renameSync(temporary, file); }
  finally { if (existsSync(temporary)) unlinkSync(temporary); }
}

function chunk(text, offset) {
  const end = offset + 16000;
  return {text:text.slice(offset,end), next:end < text.length ? end : null};
}

function snapshot(root, names) {
  const files = names.map(name => [name, readSource(root,name)]);
  return {files};
}

const fileCache = new Map();
const headNamesCache = new Map();
let snapshotCache = null;
let statusCache = null;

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

function snapshotCached(root, head, names) {
  const sigs = new Array(names.length);
  let allFresh = snapshotCache && snapshotCache.root === root && snapshotCache.head === head && snapshotCache.namesKey === names.join('\n');
  const files = new Array(names.length);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const full = join(root, name);
    const sig = statSig(full);
    sigs[i] = sig;
    const cached = fileCache.get(full);
    if (cached && cached.sig === sig) {
      files[i] = [name, cached.text];
    } else {
      allFresh = false;
      const text = readSource(root, name);
      const afterSig = statSig(full);
      fileCache.set(full, { sig: afterSig, text, sha256: sha(text) });
      sigs[i] = afterSig;
      files[i] = [name, text];
    }
  }
  const sigKey = sigs.join('|');
  if (allFresh && snapshotCache.sigKey === sigKey) {
    return snapshotCache;
  }
  const version = sha(JSON.stringify([head, files]));
  snapshotCache = { root, head, namesKey: names.join('\n'), sigKey, files, version };
  return snapshotCache;
}

function trackedStatsKey(root, names) {
  const sigs = new Array(names.length);
  for (let i = 0; i < names.length; i++) {
    sigs[i] = statSig(join(root, names[i]));
  }
  return sigs.join('|');
}

export const developmentTools = [...originalTools,...labTools];
export function createDevelopment(config, credential) {
  return extend({...config,labImage:'sha256:483ee2a90d3ef1518cc55083ec39258d597aea955712b051877b6c8ecbc4b611'},createOriginal(config,credential));
}
function createOriginal(config, credential) {
  const root = realpathSync.native(config.root);
  const state = resolve(realpathSync.native(config.state));
  const audit = (operation, result, info={}) => appendFileSync(join(state,'operations.jsonl'),
    JSON.stringify({at:new Date().toISOString(),actor:config.actor,operation,result,...info})+'\n',{mode:0o600});
  // Inherited Git overrides can change repository, index, helpers or config.
  const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SystemRoot|ComSpec|Path|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|ProgramFiles|ProgramData)$/i.test(key)));
  const git = (...args) => execFileSync(config.git,['--no-optional-locks','-c','core.fsmonitor=false',
    '-c','color.ui=false',...args],{cwd:root,env:gitEnv,encoding:'utf8',windowsHide:true,
    timeout:10000,maxBuffer:2*1024*1024,stdio:['ignore','pipe','pipe']});
  const dev = join(process.env.USERPROFILE,'concresco-dev-unified');
  const admin = "C:\\concresco\\.git\\worktrees\\concresco-dev-unified";
  const expectedRef = 'refs/heads/feature/private-development-unified';
  check(process.platform==='win32' && root===dev && state===join(process.env.USERPROFILE,'.concresco','private','concresco-self','development'),
    'invalid_development_directory');
  check(config.actor==='Muse'||config.actor==='Gemini'||config.actor==='Google AI Studio','invalid_development_identity');
  const credentialHashFile = config.actor==='Gemini'?'gemini-dev.sha256':config.actor==='Google AI Studio'?'ai-studio-dev.sha256':'muse.sha256';
  const canWriteShared = config.actor==='Muse';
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
      const text = readSource(root,name);
      const sig = statSig(full);
      const digest = sha(text);
      fileCache.set(full, { sig, text, sha256: digest });
      return {sha256:digest,...chunk(text,args.offset)};
    }
    if (op==='write') {
      check(canWriteShared,'read_only');
      check(editable.includes(name),'read_only');
      check(!args.content.includes('\0') && Buffer.byteLength(args.content)<=maxSize &&
        Buffer.from(args.content).toString()===args.content,'invalid_content');
      const snap = snapshotCached(root, head, names);
      check(snap.version===args.version && resolveHeadAndNames().head===head,'stale_source');
      const before = readSource(root,name);
      check(sha(before)===args.expectedSha256,'stale_file');
      replace(join(root,name),args.content);
      fileCache.delete(join(root,name));
      snapshotCache = null;
      statusCache = null;
      return {path:name,sha256:sha(args.content)};
    }
    if (op==='diff') {
      readSource(root,name);
      return chunk(git('diff','--no-ext-diff','--no-textconv','--no-renames','HEAD','--',name),args.offset);
    }
    if (op==='status') {
      const statsKey = trackedStatsKey(root, names);
      const cacheKey = `${head}|${indexSig}|${statsKey}`;
      if (indexSig !== 'unknown' && statusCache && statusCache.key === cacheKey) {
        return { head, changes: statusCache.changes };
      }
      const changes = git('status','--porcelain=v1','--untracked-files=no','--',...names).trimEnd();
      if (indexSig !== 'unknown') statusCache = { key: cacheKey, changes };
      return { head, changes };
    }
    const { files, version } = snapshotCached(root, head, names);
    if (op==='capabilities') return {actor:config.actor,head,version,editable,readOnly:metadata,labTools:labTools.map(t=>t.name)};
    if (op==='search') {
      const matches=[];
      let count=0;
      for (const [file,text] of files) {
        for(const [i,line] of text.split('\n').entries()) {
          const column=line.indexOf(args.query);
          if(column<0 || count++<args.offset) continue;
          if(matches.length===50) return {matches,next:args.offset+50};
          matches.push({path:file,line:i+1,text:line.slice(Math.max(0,column-60),column+180)});
        }
      }
      return {matches,next:null};
    }
  }
  return (name,input={}) => {
    const key = developmentTools.find(tool=>tool.name===name)?.name.slice(prefix.length);
    const lock = join(state,'operation.lock');
    let fd;
    try {
      check(typeof credential==='string' && /^[A-Za-z0-9_-]{43}$/.test(credential) &&
        readFileSync(join(state,credentialHashFile),'utf8').trim()===sha(credential),'forbidden');
      check(key,'unknown_tool');
      const parsed = z.strictObject(specs[key][1]).safeParse(input);
      check(parsed.success,'invalid_arguments');
      const {path,version,expectedSha256} = parsed.data;
      audit(key,'requested',{path:editablePaths.has(path)?path:undefined,version,expectedSha256});
      try { fd=openSync(lock,'wx'); } catch { throw new Rejection('busy'); }
      const data=execute(key, parsed.data);
      audit(key,data.passed===false?'failed':'ok',{sha256:data.sha256,active:data.active});
      return {structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}],isError:data.passed===false};
    } catch (error) {
      const code = error instanceof Rejection ? error.message : 'operation_failed';
      audit(key || 'unknown',code);
      return {isError:true,content:[{type:'text',text:code}]};
    } finally {
      if(fd!==undefined) {closeSync(fd);unlinkSync(lock);}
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
