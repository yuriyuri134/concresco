import { getWorkspaceIndex } from './workspace.js';
// Space-scoped adapters for the native revisioned workspace. No browser or admin credentials.
const actor={id:'Concresco · 空间 Agent',scopes:['read','write','propose']}
const must=(ok,message)=>{if(!ok)throw Error(message)}
const take=(s,n=300)=>String(s??'').slice(0,n)
function page(list,offset,size=15){
  const start=Number.isSafeInteger(offset)&&offset>0?offset:0
  return {items:list.slice(start,start+size),total:list.length,next:start+size<list.length?start+size:null}
}
export function researchHost(workspace){
 return row=>{
  let base,latest,spaceId=row.scope
  const global=row.access==='global'
  const write=row.access==='write'||global
  const instructions='Concresco 研究库。research 的 value 是 JSON 字符串，如 {"op":"search","q":"制造业"}。用 op=overview 查看空间；search 按 q 检索全部已采用记录，空关键词列目录；read 传 id 展开正文、表和版本；table 传 id、column(列序号从0开始或列名)、first、last(首列中的年份)，从原表精确比较；history、relations、impact、evaluate 传 id；proposals 看候选。列表翻页用 offset。'+(global?'可传 space 切换到指定空间，bridges 查看跨空间联系；createSpace 用 title、body 创建研究空间；reference 用 fromSpace、id 引用到当前空间。':'仅限当前页面空间。')+(write?'用户明确要求时可写。先读取再写入。create 传 title、body、kind(默认research)、可选 source(来源记录id)、可选 payload(原生表或模型)；link 传 id、to、type；propose 传 id、body、reason 提议新版本；calculate 传 id、columns 数字数组、operation=summary或multiplier；saveRun 传 id、params；evaluate 只计算不保存。@last 指上次新增记录。禁止自动采用或发布。':'只读。')
  async function execute(x,signal){
    const {state,revision}=await (workspace.snapshotReadOnly?workspace.snapshotReadOnly(actor):workspace.snapshot(actor))
    const idx=getWorkspaceIndex(state)
    const op=x.op
    const requestedSpace=global&&x.space?x.space:spaceId
    const space=idx.spacesById.get(requestedSpace)
    if(global&&x.space&&space)spaceId=x.space
    const visible=global?state.spaces:space?[space]:[]
    if(op==='overview'){
      base=revision
      const ri=globalThis.ConcrescoDomain?.reviewIndex
      return {revision,spaces:visible.map(s=>({
        id:s.id,name:s.name,count:s.refs.length,description:take(s.description),
        openProposals:idx.openProposalsBySpace.get(s.id)?.length??0,
        affectedCount:ri?ri(state,s).affected.size:0
      })),current:spaceId}
    }
    if(op==='bridges'&&global)return workspace.bridges(actor)
    const commit=async(method,data)=>{
      must(write,'本轮只读')
      must(base&&base===revision,'尚未读取或版本已变化，请重新读取后核对再写入')
      must(!signal?.aborted,'已停止')
      const r=await workspace[method](actor,revision,data)
      base=r.revision
      if(['createRecord','saveRun','runCalculation'].includes(method))latest=r.id
      return {saved:true,operation:method,space:spaceId,id:r.id,version:r.versionId,revision:r.revision,relation:r.relationId,status:r.status,summary:r.summary}
    }
    const id=x.id==='@last'?latest:x.id
    if(global&&op==='createSpace')return commit('createSpace',{name:x.title,description:x.body||''})
    must(space,'请先指定研究空间')
    const records=space.refs.map(ref=>{
      const item=idx.itemsById.get(ref.itemId)
      const v=item?.versions.find(v=>v.id===ref.versionId)
      return v&&{item,v}
    }).filter(Boolean)
    const recordsById=new Map(records.map(r=>[r.item.id,r]))
    const get=k=>{const r=recordsById.get(k);must(r,'该记录不在本空间');return r}
    const describe=({item,v})=>({id:item.id,version:v.id,title:v.title,kind:item.kind,type:v.payload?.type})
    const q=take(x.q,200).toLowerCase().trim()
    if(['search','proposals'].includes(op))base=revision
    if(op==='search')return {space:space.name,revision,...page(records.filter(({item,v})=>[v.title,v.body,item.id,item.kind,JSON.stringify(v.payload?.columns)].join(' ').toLowerCase().includes(q)).map(describe),x.offset)}
    if(op==='proposals')return page((idx.proposalsBySpace.get(spaceId)||[]).map(p=>({id:p.id,item:p.itemId,status:p.status,reason:take(p.reason)})),x.offset)
    if(op==='create'){
      const source=x.source?get(x.source):null
      const existing=records.find(r=>r.v.title===x.title)
      if(existing)return {saved:false,existing:describe(existing),message:'同名记录已存在，未重复创建'}
      const data={kind:x.kind||'research',title:x.title,body:x.body,payload:x.payload,spaceId}
      if(source)data.replyTo={itemId:source.item.id,versionId:source.v.id,stance:'依据'}
      return commit('createRecord',data)
    }
    if(op==='reference'&&global){
      const ref=state.spaces.find(s=>s.id===x.fromSpace)?.refs.find(r=>r.itemId===id)
      must(ref,'来源不存在');must(!records.some(r=>r.item.id===id),'当前空间已有该记录')
      return commit('reference',{spaceId,itemId:id,versionId:ref.versionId})
    }
    const r=get(id),{item,v}=r,ref={itemId:id,versionId:v.id},p=v.payload
    if(['read','table','history','relations','impact','evaluate'].includes(op))base=revision
    const allowed=new Set(records.map(r=>r.item.id))
    if(op==='read'){
      const o=Number.isSafeInteger(x.offset)&&x.offset>0?x.offset:0
      const body=v.body||''
      const rels=state.relations.filter(e=>(e.from===id||e.to===id)&&allowed.has(e.from)&&allowed.has(e.to))
      const ri=globalThis.ConcrescoDomain?.reviewIndex
      const staleRefs=ri?ri(state,space).affected.get(id)||[]:[]
      const conflictRels=rels.filter(e=>/冲突|矛盾|反驳|争议|conflict|dispute/i.test(e.type||''))
      const alerts=[
        ...staleRefs.map(a=>({kind:'stale_basis',...a})),
        ...conflictRels.map(e=>({kind:'conflict_relation',relationId:e.id,from:e.from,to:e.to,type:e.type}))
      ]
      const relationsSummary=rels.slice(0,12).map(e=>({id:e.id,from:e.from,to:e.to,type:e.type,...(e.framework?{framework:e.framework}:{}),...(e.conditions?{conditions:e.conditions}:{}),...(e.basis?{basis:e.basis}:{})}))
      return {...describe(r),space:spaceId,author:v.author,at:v.at,...(v.epistemic?{epistemic:v.epistemic}:{}),...(alerts.length?{alerts}:{}),...(relationsSummary.length?{relationsSummary}:{}),source:v.replyTo&&{itemId:v.replyTo.itemId,versionId:v.replyTo.versionId,stance:v.replyTo.stance},body:body.slice(o,o+3200),nextText:o+3200<body.length?o+3200:null,columns:p?.columns,rows:Array.isArray(p?.rows)?page(p.rows,x.rowOffset,12):undefined,model:p?.type!=='table'?p:undefined,revision}
    }
    if(op==='table'){
      must(Array.isArray(p?.rows)&&Array.isArray(p.columns),'不是原生数据表')
      const col=typeof x.column==='number'?x.column:p.columns.findIndex(c=>(c.name||c)===x.column)
      must(Number.isInteger(col)&&col>=0&&col<p.columns.length,'列不存在，请用 read 查看列名')
      const cell=y=>{
        const rows=p.rows.filter(a=>String(a[0])===String(y))
        must(rows.length===1,'首列没有唯一匹配的年份')
        const value=rows[0][col]
        must(typeof value==='number'&&Number.isFinite(value),'缺少数值，不能用零代替')
        return value
      }
      const a=cell(x.first),b=cell(x.last)
      return {...describe(r),column:p.columns[col],first:[x.first,a],last:[x.last,b],delta:+(b-a).toFixed(10),relativePercent:a?+((b-a)/a*100).toFixed(5):null}
    }
    if(op==='relations')return page((idx.relationsByEndpoint.get(id)||[]).filter(e=>allowed.has(e.from)&&allowed.has(e.to)),x.offset)
    if(op==='history'){
      const proposedNext=new Set((idx.proposalsBySpace.get(spaceId)||[]).map(a=>a.next))
      return page(item.versions.filter(u=>global||u.id===v.id||proposedNext.has(u.id)).map(u=>({id:u.id,title:u.title,parent:u.parent,at:u.at,author:u.author,adopted:u.id===v.id})),x.offset)
    }
    if(op==='impact'){
      if(global)return workspace.impact(actor,id)
      const seen=new Set([id])
      for(const k of seen)for(const edge of idx.relationsByEndpoint.get(k)||[])if(edge.from===k&&allowed.has(edge.to))seen.add(edge.to)
      return {withinSpace:true,...page(records.filter(m=>m.item.id!==id&&seen.has(m.item.id)).map(describe),x.offset)}
    }
    if(op==='link'){
      const to=x.to==='@last'?latest:x.to;get(to)
      return commit('createRelation',{from:id,to,type:x.type||'依据',...(x.framework?{framework:x.framework}:{}),...(x.conditions?{conditions:x.conditions}:{}),...(x.basis?{basis:x.basis}:{})})
    }
    if(op==='propose')return commit('propose',{spaceId,itemId:id,base:v.id,title:x.title||v.title,body:x.body,reason:x.reason,payload:x.payload??p})
    if(op==='calculate')return commit('runCalculation',{...ref,operation:x.operation||'summary',columns:x.columns,spaceId})
    if(op==='evaluate'||op==='saveRun'){
      must(global,'跨记录模型需要选择全库权限')
      if(op==='evaluate')return workspace.evaluateModel(actor,{...ref,params:x.params})
      return commit('saveRun',{modelItemId:id,modelVersionId:v.id,params:x.params,spaceId,title:x.title})
    }
    throw Error('未知研究操作')
  }
  return {instructions,execute}
 }
}
