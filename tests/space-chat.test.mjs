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
