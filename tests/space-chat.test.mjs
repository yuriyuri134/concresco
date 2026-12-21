import {createSpaceChat} from '../runtime/space-chat.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
test('Space chat separates rooms across restarts and only delivers a result once',async()=>{
const dir=mkdtempSync(join(tmpdir(),'cc-space-'))
try{
 const calls=[]
 async function run({prompt,thread}){calls.push({prompt,thread});return {thread:thread||'thread-'+calls.length,text:'answer '+calls.length}}
 let chat=createSpaceChat(dir,'test',run)
 const send={op:'send',question:'case',origin:'main',delegate:true,target:'here',scope:'A',label:'A',requestId:'this-is-the-request-01'}
 const list=(scope='')=>chat({op:'list',target:'here',scope})
 const wait=()=>new Promise(resolve=>setImmediate(resolve))
 chat(send);chat(send);await wait()
 assert.equal(calls.length,1)
 assert.equal(list().rows.length,2)
 assert.equal(list().rows[0].receipt,list().rows[1].id)
 assert.equal(list().rows[1].inReplyTo,list('A').rows[0].id)
 assert(chat(send).duplicate)
 assert.match(chat({...send,question:'different'}).error,/冲突/)
 assert.match(chat({...send,scope:'B'}).error,/冲突/)
 assert.equal(list('B').rows.length,0)
 chat=createSpaceChat(dir,'test',run)
 chat(send);await wait();assert.equal(calls.length,1)
 chat({...send,requestId:'this-is-the-request-02',delegate:false});await wait()
 assert.equal(calls[1].thread,'thread-1')
 chat({...send,origin:'main',target:'main',quote:list().rows[1].id,requestId:'this-is-the-request-03',delegate:false});await wait()
 assert(calls[2].prompt.includes('answer 1'))
 assert(!calls[2].thread)
 const child=chat({op:'branch',scope:'A',parent:list('A').id,label:'nested',requestId:'this-is-the-request-04'})
 assert.equal(chat({op:'list',target:child.id}).rows.length,0)
 chat({...send,target:child.id,origin:list('A').id,delegate:false,quote:list('A').rows[0].id,requestId:'this-is-the-request-05'})
 await wait()
 assert(!calls[3].thread)
 assert(calls[3].prompt.includes('answer 1'))
 assert.equal(list('B').rows.length,0)
 assert.equal(chat({op:'list',target:'__proto__'}).error,'请先进入一个已有空间')
}finally{rmSync(dir,{recursive:true,force:true})}
})

test('space tools execute once per authorized message, persist notes and return DSH delivery ids',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'cc-ops-'))
 try{
   const script=[{tool:'branch',value:'成本'},{tool:'note',value:'历史样本'},{tool:'note',value:'历史样本'},{tool:'compare',value:'12.9802,9.4944'}]
   const run=async()=>({thread:'a',text:script.length?JSON.stringify(script.shift()):'完成'})
   const chat=createSpaceChat(dir,'test',run)
   const send={op:'send',target:'here',scope:'us',question:'保存笔记',requestId:'us-economy-sample-01',allow:true,delegate:true,origin:'main'}
   chat(send);await new Promise(r=>setImmediate(r))
   const data=createSpaceChat(dir,'test',run)(send)
   assert(data.duplicate);assert.equal(data.notes.length,1)
   const row=data.rows[0];assert.equal(row.status,'done',row.error)
   assert.equal(row.actions.length,3);assert(row.actions[2].result.includes('-3.4858'))
   assert.equal(data.rooms.filter(r=>r.branch).length,1)
   assert(row.ticket&&row.assignment&&row.outbound)
   assert.equal(chat({op:'list',target:'main'}).rows[1].id,'dsh-superagent:'+row.outbound)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

import {createHash} from 'node:crypto'
import {readDevelopmentSource} from '../runtime/dev-reader.mjs'
import {researchHost} from '../runtime/research-host.mjs'
import {createWorkspace} from '../runtime/workspace.js'
import {openStore} from '../runtime/store.js'
test('retry and resume interrupted UTF-16 pages, reject changed version and corrupt page',async()=>{
 const sha=s=>createHash('sha256').update(s).digest('hex')
 const first='美国经济 🌏',second='产业变化',full=first+second
 let interrupted=false,checkpoint
 const call=async({arguments:{offset}})=>{
   if(offset&&!interrupted){interrupted=true;throw Error('Connection timed out')}
   const text=offset?second:first
   return {structuredContent:{text,offset,sha256:sha(full),pageSha256:sha(text),total:full.length,next:offset?null:first.length}}
 }
 const path='runtime/space-core.mjs'
 assert.equal((await readDevelopmentSource(call,path,{save:c=>{checkpoint=c}})).text,full)
 assert.equal((await readDevelopmentSource(call,path,{checkpoint})).text,full)
 await assert.rejects(readDevelopmentSource(call,path,{checkpoint:{...checkpoint,sha256:sha(second)}}),/source_changed/)
 await assert.rejects(readDevelopmentSource(async r=>{const a=await call(r);a.structuredContent.text='bad';return a},path),/invalid_page/)
})
test('native workspace research scopes, conflict checks, record, link and proposal',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'cc-research-'))
 try{
  const w=createWorkspace(await openStore(dir)),actor={id:'owner',scopes:['read','write','propose']}
  const {revision}=await w.snapshot(actor)
  const {id}=await w.createSpace(actor,revision,{name:'案例',description:'测试'})
  const run=access=>{
    const host=researchHost(w)({scope:id,access})
    return x=>host.execute(x,new AbortController().signal)
  }
  const read=run('read'),write=run('write'),stale=run('write')
  const create={op:'create',kind:'research',title:'研究记录',body:'观察'}
  await read({op:'search'});await stale({op:'search'})
  await assert.rejects(read(create),/只读/)
  await assert.rejects(write(create),/尚未读取/)
  await write({op:'search'})
  const a=await write(create)
  await assert.rejects(stale({...create,title:'过期'}),/版本/)
  const b=await write({...create,title:'后续',source:a.id})
  const readBack=await write({op:'read',id:b.id})
  assert.equal(readBack.body,'观察')
  assert.equal(readBack.source.versionId,a.version)
  await write({op:'link',id:b.id,to:a.id,type:'依据'})
  assert((await write({op:'relations',id:b.id})).total)
  await write({op:'propose',id:b.id,body:'新观察',reason:'修订'})
  assert.equal((await read({op:'read',id:b.id})).body,'观察')
  assert.equal((await read({op:'proposals'})).total,1)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('fresh reads after mutation with exactly one write per repeated operation',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'cc-replay-'))
 try{
  const queries=['activity','point','point','activity']
  let reads=0,writes=0
  const host=()=>({instructions:'test',execute:({op})=>op==='point'?{saved:true,id:String(++writes)}:{rev:++reads}})
  const run=async()=>({thread:'test',text:JSON.stringify(queries.length?{tool:'research',value:JSON.stringify({op:queries.shift()})}:{tool:'answer',value:'完成'})})
  const chat=createSpaceChat(dir,'test',run,()=>{},host)
  const msg={op:'send',target:'here',question:'检查活动',scope:'test',requestId:'test-activity-read-02',allow:true,access:'write'}
  chat(msg);await new Promise(r=>setImmediate(r))
  const row=chat(msg).rows[0]
  assert.equal(row.status,'done',row.error)
  assert.equal(writes,1);assert.equal(reads,2)
  assert.equal(JSON.parse(row.actions.at(-1).result).rev,2)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
