import * as fs from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {execFileSync,execFile} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import * as z from 'zod/v4'
import {acquireLock,cleanEnv,redactOutput,releaseLock,safeAudit,safeDockerMountSource} from './core.mjs'

const prefix='concresco_dev_lab_'
const lab=z.string().regex(/^[a-z][a-z0-9-]{0,31}$/)
const rev=z.string().regex(/^[0-9a-f]{40}$/)
const file=z.string().max(130)
const text=z.string().max(524288)
const offset=z.number().int().min(0).default(0)
const change=z.discriminatedUnion('op',[
  z.strictObject({op:z.literal('put'),path:file,content:text}),
  z.strictObject({op:z.literal('replace'),path:file,find:text.min(1),content:text}),
  z.strictObject({op:z.literal('move'),path:file,to:file}),
  z.strictObject({op:z.literal('delete'),path:file})
])
const specs={
 list:['List your persistent private Git experiments and shared review patches.',{}],
 fork:['Create from current shared files including uncommitted edits, or fork your own lab with independent Git history.',{lab,from:lab.optional()}],
 inspect:['Read tree, history, file, literal search, changes, patch or dependencies.',{lab,view:z.enum(['tree','history','file','search','changes','patch','imports']).default('tree'),path:file.optional(),query:z.string().min(1).max(200).optional(),offset}],
 edit:['Commit a batch atomically to a private lab. replace requires one unique match.',{lab,expected:rev,message:z.string().trim().min(1).max(160),changes:z.array(change).min(1).max(32)}],
 restore:['Restore an earlier lab tree as a new commit. Keeps history.',{lab,expected:rev,target:rev}],
 run:['Start a bounded offline Docker job for this exact lab commit. Poll job for output.',{lab,expected:rev,task:z.enum(['test','build','browser','check','script']),path:file.optional()}],
 job:['Read latest job status and paginated output. Check head before using results.',{lab,offset}],
 share:['Share a named review patch locally with the other developer. No source or remote changes.',{lab,expected:rev}],
 apply:['Apply a shared review to your own lab if affected files still match. No shared writes.',{lab,expected:rev,id:z.string().regex(/^[a-f0-9]{64}$/)}],
 review:['Read a shared patch by ID.',{id:z.string().regex(/^[a-f0-9]{64}$/),offset}]
}
const readOnly=new Set(['list','inspect','job','review'])
export const labTools=Object.entries(specs).map(([key,[description,shape]])=>({
 name:prefix+key,description,inputSchema:z.toJSONSchema(z.strictObject(shape),{io:'input'}),
 annotations:{readOnlyHint:readOnly.has(key),destructiveHint:false,openWorldHint:false}
}))
class Reject extends Error{}
function check(ok,code){if(!ok)throw new Reject(code)}
const read=p=>fs.readFileSync(p,'utf8')
const json=p=>JSON.parse(read(p))
function save(p,value){
 const tmp=p+'.'+randomUUID()
 fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600})
 try{fs.renameSync(tmp,p)}finally{try{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}catch{}}
}
function safe(p){
 check(typeof p==='string'&&p.length<=130&&/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(p)
 &&!/(^|\/)(con|aux|nul|prn|com[0-9]|lpt[0-9]|node_modules|dist)(\.|\/|$)/i.test(p),'invalid_path')
 return p
}
function page(s,n){return {text:s.slice(n,n+16000),next:n+16000<s.length?n+16000:null}}
function mutate(files,changes){
 const out=new Map(files)
 for(const c of changes){
  const p=safe(c.path)
  check(p!=='AGENTS.md','read_only')
  if(c.op!=='put')check(out.has(p),'missing_file')
  if(c.op==='move'){
   check(!out.has(safe(c.to))&&c.to!=='AGENTS.md','destination_exists')
   out.set(c.to,out.get(p));out.delete(p)
  }else if(c.op==='delete')out.delete(p)
  else if(c.op==='put')out.set(p,c.content)
  else{
   const before=out.get(p), i=before.indexOf(c.find)
   check(i>=0&&i===before.lastIndexOf(c.find),'match_not_unique')
   out.set(p,before.slice(0,i)+c.content+before.slice(i+c.find.length))
  }
 }
 let size=0
 const seen=new Set()
 for(const [p,s] of out){
  safe(p)
  check(!seen.has(p.toLowerCase()),'case_collision')
  seen.add(p.toLowerCase())
  check(Buffer.byteLength(s)<=524288&&!s.includes('\0')&&Buffer.from(s).toString()===s,'invalid_content')
  size+=Buffer.byteLength(s)
 }
 check(out.size<=180&&size<=6*1024*1024,'lab_limit')
 return out
}
function materialize(dir,files){
 for(const [p,s] of files){
  const dest=join(dir,safe(p))
  fs.mkdirSync(dirname(dest),{recursive:true})
  fs.writeFileSync(dest,s,{flag:'wx'})
 }
}
function gitRepo(config,dir){
 const env=cleanEnv()
 const git=(...args)=>execFileSync(config.git,['-c','core.autocrlf=false','-c','core.hooksPath=disabled','-c','user.name='+config.actor,'-c','user.email=lab@localhost','--git-dir='+join(dir,'repo'),...args],{cwd:dir,windowsHide:true,timeout:15000,maxBuffer:16*1024*1024,encoding:'utf8',env,stdio:['ignore','pipe','pipe']})
 function work(fn){
  const tmp=fs.mkdtempSync(join(dir,'tree-'))
  try{return fn((...args)=>git('--work-tree='+tmp,...args),tmp)}
  finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
 }
 function files(ref="HEAD"){
  return work((g,tmp)=>{
   g('read-tree',ref)
   g('checkout-index','--all','--prefix='+tmp.replaceAll('\\','/')+'/')
   return new Map(g('ls-files').trim().split('\n').filter(Boolean).map(p=>[p,read(join(tmp,safe(p)))]))
  })
 }
 function commit(data,message,parent){
  return work((g,tmp)=>{
   materialize(tmp,mutate(data,[]))
   g('read-tree','--empty')
   g('add','--force','--all','--',tmp)
   const tree=g('write-tree').trim()
   return record(tree,message,parent)
  })
 }
 function record(tree,message,parent){
  const head=git('commit-tree',tree,...(parent?['-p',parent]:[]),'-m',message).trim()
  git('update-ref','HEAD',head,parent||'0'.repeat(40))
  return head
 }
 return {git,files,commit,record}
}

function run(config,root,dir,files,head,a){
 const image=config.labImage
 check(/^sha256:[\da-f]{64}$/.test(image),'image_missing')
 const job=join(dir,'job.json')
 const now=Date.now()
 const jobs=fs.readdirSync(root).map(p=>join(root,p,'job.json')).filter(p=>fs.existsSync(p)).map(json)
 check(!jobs.some(j=>j.state==='running'&&now-j.start<150000),'actor_busy')
 const name='concresco-lab-'+randomUUID()
 const src=join(dir,name)
 const cmd={test:'npm test',build:'npm run build',browser:'npm run test:browser',check:'npm test && npm run build',script:'node "$1"'}[a.task]
 if(a.task==='script'){
  check(typeof a.path==='string'&&a.path.length>0,'missing_script')
  check(files.has(safe(a.path))&&/\.[cm]?js$/.test(a.path),'missing_script')
 }
 const mountSrc=safeDockerMountSource(src)
 const env=cleanEnv()
 const record={name,start:now,head,task:a.task,state:'running'}
 fs.mkdirSync(src)
 try{
  materialize(src,files)
  save(job,record)
  const args=['run','--pull=never','--rm','--name',name,'--network=none','--read-only',
   '--cap-drop=ALL','--security-opt=no-new-privileges','--user=1000:1000','--init','--memory=1536m',
   '--cpus=2','--pids-limit=192','--shm-size=192m','--tmpfs','/tmp:rw,nosuid,nodev,size=384m,mode=1777',
   '--mount','type=bind,source='+mountSrc+',target=/input,readonly','-e','HOME=/tmp','-e','npm_config_offline=true',
   image,'sh','-ec','mkdir /tmp/work && cp -r /input/. /tmp/work/ && cd /tmp/work && ln -s /opt/node_modules node_modules && '+cmd,'lab',a.task==='script'?a.path:'']
  execFile(config.docker,args,{env,windowsHide:true,timeout:120000,maxBuffer:2097152,encoding:'utf8'},(err,stdout,stderr)=>{
   if(err&&(err.killed||err.signal||typeof err.code!=='number'))
    try{execFileSync(config.docker,['rm','-f',name],{env,windowsHide:true,timeout:12000,stdio:'ignore'})}catch{}
   try{
    if(fs.existsSync(job)&&json(job).name===name)
     save(job,{...record,state:err?'failed':'passed',exit:err?.code??0,end:Date.now(),output:redactOutput((stdout||'')+'\n'+(stderr||'')).slice(-65536)})
   }catch{}finally{fs.rmSync(src,{force:true,recursive:true,maxRetries:3})}
  })
  return record
 }catch(e){fs.rmSync(src,{recursive:true,force:true,maxRetries:3});throw e}
}
function execute(config,cap,key,a){
 const base=join(resolve(config.state),'labs-v1')
 const actor=config.actor==='Muse'?'muse':config.actor==='Gemini'?'gemini':config.actor==='Google AI Studio'?'aistudio':'chatgpt'
 check(actor==='muse'||actor==='gemini'||actor==='aistudio'||config.actor==='Concresco Self Developer','identity')
 const root=join(base,actor),reviews=join(base,'reviews')
 for(const p of [root,reviews])fs.mkdirSync(p,{recursive:true,mode:0o700})
 const list=()=>fs.readdirSync(root).filter(p=>fs.existsSync(join(root,p,'base.json')))
 const reviewList=()=>fs.readdirSync(reviews).filter(p=>p.endsWith('.json'))
 if(key==='list')return {actor,labs:list().map(p=>p.slice(4)),reviews:reviewList().map(p=>p.slice(0,-5)),sharedVersion:cap.version,sharedHead:cap.head}
 if(key==='review'){
  const reviewFile=join(reviews,a.id+'.json')
  check(fs.existsSync(reviewFile),'review_missing')
  const {patch,edits,...meta}=json(reviewFile)
  return {...meta,...page(patch,a.offset)}
 }
 const dir=join(root,'lab-'+a.lab)
 const info=join(dir,'base.json')
 const {git,files,record,commit}=gitRepo(config,dir)
 if(key==='fork'){
  check(!fs.existsSync(dir),'already_exists')
  check(list().length<24,'lab_limit')
  let data,source={version:cap.version,sharedHead:cap.head}
  if(a.from){
   const parent=join(root,'lab-'+a.from)
   const repo=gitRepo(config,parent)
   check(fs.existsSync(join(parent,'base.json')),'lab_missing')
   source={...json(join(parent,'base.json')),from:a.from,parent:repo.git('rev-parse','HEAD').trim()}
  }else{
   const names=[...cap.editable,...cap.readOnly].sort()
   data=new Map(names.map(p=>{
    const f=join(config.root,safe(p))
    check(fs.realpathSync.native(f)===f&&fs.lstatSync(f).isFile()&&fs.statSync(f).nlink===1,'unsafe_path')
    return [p,read(f)]
   }))
   check(createHash('sha256').update(JSON.stringify([cap.head,[...data]])).digest('hex')===cap.version,'source_changed')
  }
  fs.mkdirSync(dir,{mode:0o700})
  try{
   git('init','--bare','--initial-branch=lab')
   let head
   if(a.from){
    // Import reachable objects, without alternates, hard links or a persistent remote.
    const origin=join(root,'lab-'+a.from,'repo')
    git('-c','protocol.file.allow=always','fetch','--no-tags','--no-write-fetch-head',origin,source.parent)
    git('update-ref','HEAD',source.parent,'0'.repeat(40))
    head=source.parent
   }else head=commit(data,'Snapshot '+source.version)
   save(info,{...source,initial:head})
   return {lab:a.lab,head,...source,initial:head}
  }catch(e){fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});throw e}
 }
 check(fs.existsSync(info),'lab_missing')
 const source=json(info)
 const head=git('rev-parse','HEAD').trim()
 if(a.expected)check(a.expected===head,'stale_lab')
 const meta={lab:a.lab,head,source,sharedChanged:cap.version!==source.version}
 const patch=()=>git('diff','--no-ext-diff','--no-textconv','--no-renames',source.initial,head)
 if(key==='inspect'){
  if(a.view==='tree')return {...meta,paths:git('ls-tree','-r','--name-only',head).trim().split('\n')}
  if(a.view==='history')return {...meta,...page(git('log','--format=%H %s'),a.offset)}
  if(a.view==='changes')return {...meta,...page(git('diff','--stat',source.initial,head),a.offset)}
  if(a.view==='patch')return {...meta,...page(patch(),a.offset)}
  const data=files()
  if(a.view==='file'){
   check(data.has(safe(a.path)),'missing_file')
   return {...meta,...page(data.get(a.path),a.offset)}
  }
  check(a.view==='imports'||a.query,'query_required')
  const hits=[]
  for(const [p,s] of data)for(const [i,line] of s.split('\n').entries()){
   if(a.view==='imports'?/^\s*import\b|from\s+['"]|<script.*src=/.test(line):line.includes(a.query))
    hits.push(p+':'+(i+1)+' '+line.slice(0,300))
  }
  return {...meta,...page(hits.join('\n'),a.offset)}
 }
 if(['edit','restore','apply'].includes(key))check(Number(git('rev-list','--count',source.initial+'..'+head))<300,'history_limit')
 if(key==='edit')return {...meta,head:commit(mutate(files(),a.changes),a.message,head)}
 if(key==='restore'){
  check(git('rev-list',head).split(/\s+/).includes(a.target),'unknown_commit')
  return {...meta,head:record(git('rev-parse',a.target+'^{tree}').trim(),'Restore '+a.target,head)}
 }
 if(key==='run')return run(config,root,dir,files(),head,a)
 if(key==='job'){
  check(fs.existsSync(join(dir,'job.json')),'no_job')
  const {output='',...job}=json(join(dir,'job.json'))
  if(job.state==='running'&&Date.now()-job.start>150000)job.state='interrupted'
  return {...job,current:job.head===head,...page(output,a.offset)}
 }
 if(key==='apply'){
  const reviewFile=join(reviews,a.id+'.json')
  check(fs.existsSync(reviewFile),'review_missing')
  const {edits}=json(reviewFile)
  check(edits?.length,'legacy_patch')
  const data=files()
  const changes=edits.map(({path,old,content})=>{
   const actual=data.has(path)?createHash('sha256').update(data.get(path)).digest('hex'):null
   check(old===actual,'patch_conflict')
   return {op:content===null?'delete':'put',path,content}
  })
  return {...meta,head:commit(mutate(data,changes),'Apply review '+a.id,head)}
 }
 if(key==='share'){
  const diff=patch()
  check(diff.length>0&&Buffer.byteLength(diff)<=1048576,'empty_or_large_patch')
  const id=createHash('sha256').update(actor+head+source.initial+diff).digest('hex')
  check(reviewList().length<100,'review_limit')
  const before=files(source.initial),after=files()
  const edits=[]
  for(const path of new Set([...before.keys(),...after.keys()])){
   if(before.get(path)===after.get(path))continue
   const old=before.has(path)?createHash('sha256').update(before.get(path)).digest('hex'):null
   edits.push({path,old,content:after.get(path)??null})
  }
  save(join(reviews,id+'.json'),{...meta,actor,patch:diff,edits})
  return {id,actor,head}
 }
}
export function extend(config,legacy){
 return async (name,args={})=>{
  if(!name?.startsWith(prefix))return legacy(name,args)
  const key=name.slice(prefix.length)
  // Authentication is still delegated to the original server. Only snapshot reads
  // may contend with a shared writer. Never replay a mutation.
  let result
  for(let n=0;n<12;n++){
   result=await legacy('concresco_dev_capabilities',{})
   if(!result.isError||result.content?.[0]?.text!=='busy')break
   await delay(100)
  }
  if(result.isError)return result
  const lock=join(config.state,'lab-'+config.actor+'.lock')
  let fd
  try{
   check(Object.hasOwn(specs,key),'unknown_tool')
   const parsed=z.strictObject(specs[key][1]).safeParse(args)
   check(parsed.success,'invalid_arguments')
   fd=acquireLock(lock)
   const data=execute(config,result.structuredContent,key,parsed.data)
   safeAudit(config.state,{actor:config.actor,operation:name,lab:parsed.data.lab,head:data.head})
   return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data}
  }catch(e){
   if(config.debugLab)console.error(e)
   return {isError:true,content:[{type:'text',text:e instanceof Reject?e.message:'lab_failed'}]}
  }finally{releaseLock(fd,lock)}
 }
}
