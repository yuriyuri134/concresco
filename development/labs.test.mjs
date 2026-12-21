import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {extend} from './labs.mjs'

test('fork owns its ancestry, uses the fork point as patch baseline and isolates actors',t=>{
 const state=mkdtempSync(join(tmpdir(),'cc-lineage-'))
 t.after(()=>rmSync(state,{recursive:true,force:true}))
 writeFileSync(join(state,'a.js'),'one')
 const head='a'.repeat(40)
 const version=createHash('sha256').update(JSON.stringify([head,[['a.js','one']]])).digest('hex')
 const client=actor=>extend({git:'git',state,root:state,actor},()=>({structuredContent:{head,version,editable:['a.js'],readOnly:[]}}))
 const muse=client('Muse')
 function call(key,args){
  const r=muse('concresco_dev_lab_'+key,args)
  assert.ok(!r.isError,r.content[0].text)
  return r.structuredContent
 }
 const first=call('fork',{lab:'parent'})
 const parent=call('edit',{lab:'parent',expected:first.head,message:'parent edit',changes:[{op:'put',path:'a.js',content:'two'}]})
 assert.equal(client('Concresco Self Developer')('concresco_dev_lab_fork',{lab:'other',from:'parent'}).isError,true)
 const child=call('fork',{lab:'child',from:'parent'})
 assert.equal(child.initial,parent.head)
 assert.equal(child.initial,call('inspect',{lab:'child'}).source.initial)
 assert.equal(call('inspect',{lab:'child',view:'patch'}).text,'')
 const restore=call('restore',{lab:'child',expected:child.head,target:first.head})
 assert.equal(call('inspect',{lab:'parent',view:'file',path:'a.js'}).text,'two')
 rmSync(join(state,'labs-v1','muse','lab-parent'),{recursive:true})
 assert.ok(call('inspect',{lab:'child',view:'history'}).text.includes(first.head))
 assert.equal(call('inspect',{lab:'child',view:'file',path:'a.js'}).text,'one')
 call('restore',{lab:'child',expected:restore.head,target:parent.head})
 assert.equal(call('inspect',{lab:'child',view:'file',path:'a.js'}).text,'two')
})
