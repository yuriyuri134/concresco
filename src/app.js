
'use strict';
const portable=document.querySelector('#starter-workspace');
const KEY=portable?'concresco.portable.'+portable.dataset.edition:'concresco.prototype.v03';
const OLD_KEYS=portable?[]:['concresco.prototype.v02','concresco.prototype.v01'];
const {kinds,stateLabels,seed,validate,initialStructure,checkParts,structStatus}=globalThis.ConcrescoDomain;
const uid=()=>globalThis.crypto?.randomUUID?.()||('id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
const now=()=>new Date().toISOString();
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const trim=s=>String(s??'').trim();
const short=(s,n=30)=>String(s).length>n?String(s).slice(0,n-1)+'…':String(s);
const fmt=t=>{try{return new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(t))}catch{return '—'}};
const klabel=k=>kinds[k]?.[0]||'记录';
const kindHTML=k=>`<span class="kind ${h(k)}">${h(kinds[k]?.[1]||'·')} ${h(klabel(k))}</span>`;

function structureHead(s){return s?.structure?.revisions.find(r=>r.id===s.structure.head)}
function structureRevision(s,id){return s?.structure?.revisions.find(r=>r.id===id)}
function structureVersion(s,id){return s.structure.revisions.findIndex(r=>r.id===id)+1}
function pendingStructures(s){return s?.structure?.proposals.filter(p=>p.status==='open').length||0}
function recordName(s,id){return currentV(id,s)?.title||id}
function showRecord(s,id){const r=ref(s,id);return `<button type="button" class="small struct-record" data-act="select" data-id="${h(id)}"${r?` data-ver="${h(r.versionId)}"`:''}>${h(kinds[item(id)?.kind]?.[1]||'·')} ${h(recordName(s,id))}</button>`}
function renderParts(s,parts,interactive=true){
 const parents=id=>parts.filter(p=>p.children.includes(id));
 if(!parts.length)return '<div class="empty">尚未形成内部结构。可以先保留记录的独立性，在有需要时再建立部分。</div>';
 return `<div class="parts-grid">${parts.map(p=>`<section class="part-card" ${interactive?`id="part-${h(p.id)}"`:""}><div class="part-top"><span class="part-symbol">◈</span><div style="min-width:0;flex:1"><h3>${h(p.name)}</h3><div class="subtitle">${parents(p.id).length?'展开自 '+h(parents(p.id).map(a=>a.name).join('、')):'独立上层部分'}</div></div><span class="tag">${p.members.length} 条记录</span></div>${p.note?`<p class="part-note">${h(p.note)}</p>`:''}<div class="part-members">${p.members.map(id=>interactive?showRecord(s,id):`<span class="tag">${h(recordName(s,id))}</span>`).join('')||'<span class="subtitle">暂未纳入记录</span>'}</div>${p.children.length?`<div class="part-children"><span class="subtitle">内部展开</span>${p.children.map(id=>interactive?`<button type="button" class="small part-child" data-act="struct-focus" data-id="${h(id)}">↳ ${h(parts.find(a=>a.id===id)?.name||id)}</button>`:`<span class="tag">↳ ${h(parts.find(a=>a.id===id)?.name||id)}</span>`).join('')}</div>`:''}</section>`).join('')}</div>`;
}
function structureContributions(s=null,onlyOpen=false){
 const ss=s?[s]:state.spaces;let rows=[];
 for(const sp of ss)for(const p of sp.structure.proposals.slice().reverse()){if(onlyOpen&&p.status!=='open')continue;const r=structureRevision(sp,p.revisionId),isHead=sp.structure.head===r.id;rows.push(`<div class="proposal-row"><div style="min-width:0"><div class="actions"><span class="tag ${p.status==='adopted'?'adopted':p.status==='open'?'open':'kept'}">${isHead?'当前采用':structStatus[p.status]}</span><span class="tag">结构变更</span></div><div class="card-title">${h(sp.name)} · 结构 v${structureVersion(sp,r.id)}</div><p>${h(short(r.reason||'未填写说明',130))}</p><div class="meta">${h(r.author)} · ${fmt(r.at)}</div></div><button class="small" data-act="struct-compare" data-id="${h(sp.id)}" data-ver="${h(r.id)}">比较结构</button></div>`)}
 return rows.join('');
}
function structureView(s){
 const head=structureHead(s),parts=head.parts,placed=new Set(parts.flatMap(p=>p.members)),loose=s.refs.filter(r=>!placed.has(r.itemId));
 return `<div class="structure-heading"><div><div class="eyebrow">SPACE ORGANISATION</div><h2>空间内部结构</h2><p class="desc">部分可以展开为其他部分；同一记录或部分可以参与多个位置。结构是当前空间的组织方式，不等同于现实对象的组成关系。</p></div><button class="primary" data-act="struct-edit">＋ 编辑结构草案</button></div><div class="structure-metrics"><div><strong>v${structureVersion(s,head.id)}</strong><span>当前采用的结构</span></div><div><strong>${parts.length}</strong><span>内部部分</span></div><div><strong>${placed.size}/${s.refs.length}</strong><span>已组织的记录</span></div><div><strong>${pendingStructures(s)}</strong><span>候选结构</span></div></div><div class="section"><div class="toolbar"><h2>结构中的部分</h2><span class="subtitle">保留独立记录及原有版本</span></div>${renderParts(s,parts)}</div><div class="section"><div class="toolbar"><h2>未编入部分的记录 <span class="muted" style="font-size:12px">${loose.length}</span></h2></div>${loose.length?`<div class="panel part-members">${loose.map(r=>showRecord(s,r.itemId)).join('')}</div>`:'<div class="subtitle">没有未编入部分的记录。</div>'}<div class="subtitle" style="margin-top:9px">不强制每条记录归类。</div></div><div class="section"><div class="toolbar"><h2>结构的发展</h2><span class="subtitle">结构版本与记录内容版本分别发展</span></div>${structureContributions(s)||'<div class="empty">还没有结构变更提议。</div>'}<div class="panel" style="margin-top:12px"><h3>结构版本历史</h3>${s.structure.revisions.slice().reverse().map(r=>`<div class="linkrow" style="margin-top:8px"><span>v${structureVersion(s,r.id)} · ${h(short(r.reason,44))}</span><button class="small" data-act="struct-compare" data-id="${h(s.id)}" data-ver="${h(r.id)}">${r.id===head.id?'当前版本':r.parent?'查看':'初始版本'}</button></div>`).join('')}</div></div>`;
}
let structDraft=null;
function startStructDraft(sid=current,rid=null,mode='continue'){
 const s=space(sid);if(!s)return;const source=rid?structureRevision(s,rid):structureHead(s);if(!source)return;const base=mode==='reapply'?structureHead(s):source;
 structDraft={spaceId:s.id,base:base.id,derivedFrom:mode==='reapply'&&source.id!==base.id?source.id:undefined,parts:JSON.parse(JSON.stringify(source.parts)),active:source.parts[0]?.id||null,reason:mode==='reapply'?`参考结构 v${structureVersion(s,source.id)}，重新提出针对当前结构的修改。`:''};renderStructEditor();
}
function syncStructDraft(){
 const d=structDraft,form=$('modalForm');if(!d||!form)return;
 const f=new FormData(form);if(f.has('structReason'))d.reason=String(f.get('structReason'));
 const p=d.parts.find(p=>p.id===d.active);
 if(p&&f.has('partName')){p.name=trim(f.get('partName'));p.note=String(f.get('partNote')||'');const ids=f.getAll('partMember').map(String);
  const entry=String(f.get('partEntry')||'');
  if(entry){p.entryId=entry;if(!ids.includes(entry))ids.push(entry)}else delete p.entryId;
  p.members=[...p.members.filter(id=>ids.includes(id)),...ids.filter(id=>!p.members.includes(id))];p.children=f.getAll('partChild').map(String);}
}
function renderStructEditor(){
 const d=structDraft,s=space(d.spaceId),part=d.parts.find(p=>p.id===d.active);
 const checklist=(name,values,options,empty)=>`<div class="check-grid">${options.map(([id,label])=>`<label class="check-row"><input type="checkbox" name="${name}" value="${h(id)}" ${values.includes(id)?'checked':''}><span>${h(label)}</span></label>`).join('')||`<span class="subtitle">${empty}</span>`}</div>`;
 modal('发展空间结构',`<div class="notice">基于结构 v${structureVersion(s,d.base)} 编辑独立草案；提交前可修改多个部分，不会改变当前空间。删除部分不删除原记录。${d.derivedFrom?`<br>以历史／候选结构 v${structureVersion(s,d.derivedFrom)} 为草案素材，提交后仍须与当前结构比较；不是自动合并。`:d.base!==s.structure.head?'<br>正在发展非现行分支；若要采用，可再将其作为针对现行结构的新提议。':''}</div><div class="draft-layout"><div class="draft-nav"><div class="subtitle">部分 · ${d.parts.length}</div>${d.parts.map(p=>`<button type="button" class="draft-part ${p.id===d.active?'active':''}" data-act="draft-part" data-id="${h(p.id)}">${h(p.name||'未命名部分')}</button>`).join('')}<button type="button" class="small" data-act="draft-add">＋ 新部分</button></div><div class="draft-main">${part?`${field('部分名称','partName',part.name,'input','maxlength="120" required')}${field('组织说明','partNote',part.note,'textarea','maxlength="5000" style="min-height:70px"')}${selectField('导读起点（选中后自动纳入本部分）','partEntry',[['','不指定'],...s.refs.map(r=>[r.itemId,recordName(s,r.itemId)])],part.entryId)}<p class="subtitle">第一个设有起点的部分作为空间首页。移动部分可调整导读顺序，采用结构后生效。</p><div class="field"><label>纳入已有记录（可同时参与多个部分）</label>${checklist('partMember',part.members,[...s.refs.map(r=>[r.itemId,recordName(s,r.itemId)]),...part.members.filter(id=>!ref(s,id)).map(id=>[id,recordName(s,id)+'（已移出空间；取消选中或先恢复引用）'])],'此空间尚无记录')}</div><div class="field"><label>内部展开的其他部分</label>${checklist('partChild',part.children,d.parts.filter(p=>p.id!==part.id).map(p=>[p.id,p.name||'未命名部分']),'暂无其他部分')}</div><div class="actions"><button type="button" class="small" data-act="draft-move" data-value="up" ${d.parts[0].id===part.id?'disabled':''}>↑ 上移</button><button type="button" class="small" data-act="draft-move" data-value="down" ${d.parts.at(-1).id===part.id?'disabled':''}>↓ 下移</button><button type="button" class="small danger" data-act="draft-remove">移除部分</button></div>`:'<div class="empty">从新建部分开始，也可以提交空结构。</div>'}</div></div>${field('为什么改变这一结构？','structReason',d.reason,'textarea','maxlength="3000" style="min-height:75px"')}`,`<button type="button" data-act="close-modal">取消草案</button><button type="submit" class="primary">提交结构提议</button>`,()=>{
   syncStructDraft();const original=structureRevision(s,d.base);if(!original)throw Error('草案基线已失效。');
   checkParts(d.parts,new Set(s.refs.map(r=>r.itemId)));
   if(!structureDiff(s,original,{parts:d.parts}).length)throw Error('没有结构变化。');
   if(s.structure.revisions.length>=500)throw Error('本原型结构版本已达上限。');
   const id=uid();s.structure.revisions.push({id,parent:d.base,parts:JSON.parse(JSON.stringify(d.parts)),reason:trim(d.reason),author:state.author,at:now(),...(d.derivedFrom?{derivedFrom:d.derivedFrom}:{})});s.structure.proposals.push({revisionId:id,status:'open'});event(`提交结构 v${structureVersion(s,id)}：${trim(d.reason)||'调整空间内部组织'}（尚未采用）`,s.id);structDraft=null;closeModal();current=s.id;tab='structure';filter='';selected=null;selectedVersion=null;detailOpen=false;persistRender('结构提议已提交，当前结构未改变。');
 });
}
function editStructDraft(act,id,value){
 const d=structDraft;if(!d)return;syncStructDraft();
 if(act==='draft-add'){if(d.parts.length>=100){toast('最多支持 100 个部分。');return}const p={id:uid(),name:`新部分 ${d.parts.length+1}`,note:'',members:[],children:[]};d.parts.push(p);d.active=p.id;}
 if(act==='draft-part'&&d.parts.some(p=>p.id===id))d.active=id;
 if(act==='draft-remove'){const id=d.active;d.parts=d.parts.filter(p=>p.id!==id);for(const p of d.parts)p.children=p.children.filter(c=>c!==id);d.active=d.parts[0]?.id||null;}
 if(act==='draft-move'){const n=d.parts.findIndex(p=>p.id===d.active),next=n+(value==='up'?-1:1);if(n>=0&&next>=0&&next<d.parts.length)[d.parts[n],d.parts[next]]=[d.parts[next],d.parts[n]];}
 renderStructEditor();
}
function structureDiff(s,a,b){
 const A=new Map(a.parts.map(p=>[p.id,p])),B=new Map(b.parts.map(p=>[p.id,p]));
 let changes=[];const add=(tag,text)=>changes.push({tag,text});
 const labels=(ids,fn)=>ids.map(fn).join('、');
 for(const p of a.parts)if(!B.has(p.id))add('del','移除部分：'+p.name);
 for(const p of b.parts){const q=A.get(p.id);
   if(q?.entryId!==p.entryId)add('',p.name+' · 导读起点 '+(p.entryId?recordName(s,p.entryId):'已取消'));
   if(!q){add('add','新增部分：'+p.name);if(p.note)add('add','  说明：'+p.note);if(p.members.length)add('add','  纳入：'+labels(p.members,id=>recordName(s,id)));if(p.children.length)add('add','  内部展开：'+labels(p.children,id=>B.get(id)?.name||id));continue}
   if(q.name!==p.name)add('','重命名：'+q.name+' → '+p.name);
   if(q.note!==p.note)add('','「'+p.name+'」说明变化：'+(q.note||'（空）')+' → '+(p.note||'（空）'));
   for(const [key,verb,fn] of [['members','记录',id=>recordName(s,id)],['children','展开部分',id=>B.get(id)?.name||A.get(id)?.name||id]]){
    const removed=q[key].filter(id=>!p[key].includes(id)),added=p[key].filter(id=>!q[key].includes(id));if(removed.length)add('del',`「${p.name}」移出${verb}：${labels(removed,fn)}`);if(added.length)add('add',`「${p.name}」加入${verb}：${labels(added,fn)}`);
   }
 }
 const shared=new Set(a.parts.map(p=>p.id).filter(id=>B.has(id)));if(a.parts.filter(p=>shared.has(p.id)).map(p=>p.id).join('|')!==b.parts.filter(p=>shared.has(p.id)).map(p=>p.id).join('|'))add('','调整部分显示顺序。');
 return changes;
}
function compareStructure(sid,rid){
 const s=space(sid),b=structureRevision(s,rid);if(!b)return;const a=structureRevision(s,b.parent),p=s.structure.proposals.find(p=>p.revisionId===rid),stale=!!a&&a.id!==s.structure.head,missing=b.parts.flatMap(p=>p.members).filter(id=>!ref(s,id)),diff=a?structureDiff(s,a,b):[];
 const allowed=p?.status==='open'&&!stale&&!missing.length;
 modal(`结构 v${structureVersion(s,rid)} · ${s.name}`,`<div class="actions"><span class="tag ${s.structure.head===rid?'adopted':p?.status==='open'?'open':''}">${s.structure.head===rid?'当前采用':p?structStatus[p.status]:'初始版本'}</span><span class="subtitle">${h(b.author)} · ${fmt(b.at)}</span></div><p style="margin-top:12px;white-space:pre-wrap">${h(b.reason||'无说明')}</p>${b.derivedFrom?`<div class="subtitle">草案来源：结构 v${structureVersion(s,b.derivedFrom)}；此版本是针对其基线的新提议，不是自动合并。</div>`:''}${p?.status==='open'&&stale?'<div class="notice warn">当前结构已改变，不能直接覆盖旧基线。可以保留此分支，另从现行结构提出新方案。</div>':''}${p?.status==='open'&&missing.length?'<div class="notice warn">候选结构引用了已移出空间的记录，不能直接采用。</div>':''}${a?`<h3>相对于基线 v${structureVersion(s,a.id)} 的差异</h3><div class="structure-diff">${diff.map(c=>`<div class="diff-line ${c.tag}">${c.tag==='add'?'+ ':c.tag==='del'?'− ':''}${h(c.text)}</div>`).join('')||'<div class="subtitle">未检测到成员、展开、说明或顺序差异。</div>'}</div><details class="struct-snapshot"><summary>查看原结构快照（采用版本 v${structureVersion(s,a.id)}）</summary>${renderParts(s,a.parts,false)}</details>`:''}<details open class="struct-snapshot"><summary>查看此结构快照</summary>${renderParts(s,b.parts,false)}</details><div class="notice">历史快照保存部分和记录身份的组织关系，记录名称按当前可读版本显示。它不是当时全部记录内容的快照。</div>`,`<button type="button" data-act="close-modal">关闭</button><button type="button" data-act="struct-continue" data-id="${h(sid)}" data-ver="${h(rid)}">继续发展此版本</button>${s.structure.head!==rid?`<button type="button" data-act="struct-reapply" data-id="${h(sid)}" data-ver="${h(rid)}">参考此版本提出新提议</button>`:''}${p?.status==='open'?`<button type="button" data-act="struct-decide" data-id="${h(sid)}" data-ver="${h(rid)}" data-value="kept">保留分支</button><button type="button" class="primary" data-act="struct-decide" data-id="${h(sid)}" data-ver="${h(rid)}" data-value="adopted" ${allowed?'':'disabled'}>采用结构</button>`:''}`);
}
function decideStructure(sid,rid,value){
 const s=space(sid),r=structureRevision(s,rid),p=s?.structure?.proposals.find(p=>p.revisionId===rid);if(!p||p.status!=='open'||!['adopted','kept'].includes(value))return;
 if(value==='adopted'){if(s.structure.head!==r.parent){toast('结构基线已经改变。');return}try{checkParts(r.parts,new Set(s.refs.map(a=>a.itemId)))}catch(e){toast(e.message);return}s.structure.head=rid;}
 p.status=value;p.decidedBy=state.author;p.decidedAt=now();event(`${value==='adopted'?'采用':'保留分支'}结构 v${structureVersion(s,rid)}；原记录与其他空间不变`,s.id);closeModal();persistRender(value==='adopted'?'新结构已采用，记录内容与其他空间不变。':'结构分支已保留。');
}

const workspace=globalThis.ConcrescoBrowser;
let legacyCache;
function legacyWorkspace(refresh = false){
 if(!refresh && legacyCache !== undefined) return legacyCache;
 try{
  const raw=localStorage.getItem(KEY)||OLD_KEYS.map(k=>localStorage.getItem(k)).find(Boolean);
  legacyCache=raw?validate(JSON.parse(raw)):null;
 }catch{legacyCache=null}
 return legacyCache;
}
window.addEventListener('storage',()=>{legacyCache=undefined});
const isUsEconomySpace=s=>Boolean(s&&/^美国经济(?:\s|·|$)/.test(s.name));
let state=workspace.enabled?{items:[],spaces:[],relations:[],proposals:[],events:[],sim:{mpc:.65,spend:10},author:'本地参与者'}:legacyWorkspace()||(portable?validate(JSON.parse(portable.textContent)):seed());
let storageOK=true;
let newerRevision=false;
let connectionLost=false;
let current='all',tab='home',selected=null,selectedVersion=null,filter='',detailOpen=false;
const $=id=>document.getElementById(id);
function workspaceStatus(){
 const status=$('localStatus');
 if(!workspace.enabled){
  status.textContent=storageOK?'单文件模式 · 浏览器存储':'未持久保存 · 请导出';
  return;
 }
 if(workspace.busy){status.textContent='正在保存到工作区…';return}
 if(connectionLost){
  status.innerHTML=(workspace.dirty?'草稿未保存 · 可先导出 ':'')+'连接已断开 <button class="small" data-act="workspace-reconnect">重新连接</button>';
  return;
 }
 if(!workspace.revision){
  status.innerHTML='<button class="small" data-act="workspace-connect">连接工作区</button>';
  return;
 }
 status.innerHTML=(workspace.dirty?'草稿未保存 · 可导出草稿 ':newerRevision?'工作区有新变更 ':'<span class="dot"></span>文件工作区 ')+
  '<button class="small" data-act="workspace-refresh">重新读取</button>'+
  (legacyWorkspace()?'<button class="small" data-act="workspace-migrate">迁移浏览器数据</button>':'');
}
async function save(message){
 if(!workspace.enabled){
  try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true}catch{storageOK=false}
  workspaceStatus();
  if(message)toast(storageOK?message:'未持久保存 · 请导出');
  return;
 }
 if(!workspace.revision||workspace.busy)return;
 workspace.dirty=true;
 workspace.busy=true;
 workspaceStatus();
 try{
  state=await workspace.save(state);
  render();
  if(message)toast(message);
 }catch(error){
  toast(error.status===409?'工作区已有更新。草稿仍在本页，可先导出再重新读取。':error.message+' 草稿仍可导出。');
 }finally{
  workspace.busy=false;
  workspaceStatus();
 }
}
function setWorkspaceState(next){
 state=next;
 newerRevision=false;
 connectionLost=false;
 if(!space(current)&&current!=='all'){current=state.spaces[0]?.id||'all';tab=state.spaces.length?'structure':'overview'}
 if(selected&&!item(selected)){selected=null;selectedVersion=null;detailOpen=false}
 render();
}
function connectWorkspace(){
 modal('连接文件工作区',field('工作区凭据','credential','','input','type="password" required autocomplete="off"'),submitFoot('连接'),async form=>{
  const next=await workspace.read(String(form.get('credential')).trim());
  closeModal();
  current='all';
  tab='home';
  setWorkspaceState(next);
 });
}
async function reconnectWorkspace(){
 try{setWorkspaceState(await workspace.read());toast('已重新连接工作区。')}
 catch(error){
  if(error.status===401)connectWorkspace();
  else{connectionLost=true;workspaceStatus();toast(error.message||'暂时无法连接工作区。')}
 }
}
async function refreshWorkspace(){
 try{setWorkspaceState(await workspace.read());toast('已读取工作区最新版本。')}
 catch(error){toast(error.message)}
}
async function previewImport(data){
 const plan=await workspace.preview(data);
 const additions=Object.entries(plan.additions).map(([name,count])=>h(name)+' '+count).join(' · ');
 const conflicts=plan.conflicts.map(entry=>h(entry.collection)+' / '+h(entry.id)).join('、');
 modal('工作区导入预览','<p>新增 '+additions+'</p>'+(conflicts?'<p class="notice warn">标识冲突 · '+conflicts+'</p>':''),
  conflicts?'':submitFoot('导入新增数据'),conflicts?undefined:async()=>{
   const next=await workspace.import(plan.revision,data);
   closeModal();setWorkspaceState(next);toast('导入已完成。');
  });
}
function workspaceAction(act){
 if(!workspace.enabled)return false;
 if(workspace.busy&&act!=='export'){toast('正在保存工作区。');return true}
 if(act==='workspace-connect'){reconnectWorkspace();return true}
 if(act==='workspace-reconnect'){
  if(workspace.dirty){
   modal('重新连接工作区','<p>请先导出需要保留的草稿。重新连接会用服务上的最新版本替换本页草稿。</p>',
    submitFoot('确认重新连接'),()=>{closeModal();return reconnectWorkspace()});
  }else reconnectWorkspace();
  return true;
 }
 if(act==='workspace-refresh'){
  if(workspace.dirty){
   modal('重新读取工作区','<p>请先导出需要保留的草稿。重新读取会用服务上的最新版本替换本页草稿。</p>',
    submitFoot('确认重新读取'),()=>{closeModal();return refreshWorkspace()});
  }else refreshWorkspace();
  return true;
 }
 if(act==='workspace-migrate'&&!workspace.busy&&!workspace.dirty){
  const source=legacyWorkspace();
  if(source)previewImport(source).catch(error=>toast(error.message));
  return true;
 }
 if(act==='export'||act==='close-modal')return false;
 if(workspace.busy||workspace.dirty){toast(workspace.busy?'正在保存工作区。':'请先导出草稿或重新读取工作区。');return true}
 if(!workspace.revision){reconnectWorkspace();return true}
 return false;
}
function event(text,spaceId=current==='all'?null:current){state.events.unshift({id:uid(),at:now(),text,spaceId,author:state.author})}
let toastTimer;function toast(text){$('toast').textContent=text;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3000)}
const item=id=>state.items.find(x=>x.id===id),space=id=>state.spaces.find(x=>x.id===id),version=(id,v)=>item(id)?.versions.find(a=>a.id===v),ref=(s,id)=>s?.refs.find(r=>r.itemId===id);
function first(id){return item(id)?.versions[0]}
function currentV(id,s=space(current)){return version(id,ref(s,id)?.versionId)||first(id)}
function members(id){return state.spaces.filter(s=>ref(s,id))}
function title(id){return currentV(id)?.title||'未知记录'}
function getRefs(){return current==='all'?state.items.map(i=>({itemId:i.id,versionId:i.versions[0].id})):space(current)?.refs||[]}
function persistRender(msg){render();void save(msg)}
function choose(id,v){$('detail').scrollTop=0;selected=id;selectedVersion=v||currentV(id)?.id||null;detailOpen=true;bookmark({record:id,version:selectedVersion});renderDetail();if(tab!=='journey')renderMain()}
function closeDetail(){selected=null;selectedVersion=null;detailOpen=false;if(tab==='journey')renderDetail();else render()}
function navigate(id,nextTab) {
  if(!nextTab&&isUsEconomySpace(space(id))){location.hash='read='+encodeURIComponent(id)+'&atlas=0';return}
  if(!nextTab&&hasGuide(space(id))){
    const url=readUrl(space(id));
    if(location.hash===url){applyInitialHash();render();window.scrollTo(0,0)}
    else location.hash=url;
    return;
  }
  if(tab==='read'){
    const q=new URLSearchParams({tab:nextTab||'home'});
    if(id!=='all')q.set('space',id);
    if(nextTab==='inquiry'){
      q.set('record',ConcrescoViews.ui.inquiryId);
      q.set('version',ConcrescoViews.ui.inquiryVersionId);
    }
    history.pushState(null,'','#'+q);
  }
  current=id;
  tab=nextTab||(structureHead(space(id))?.parts.length?'structure':'overview');
  filter='';selected=null;selectedVersion=null;detailOpen=false;
  render();window.scrollTo(0,0);
}

function pending(s) {
  return pendingStructures(s) + state.proposals.filter(p=>p.spaceId===s.id && p.status==='open').length;
}
function numberOf(id,v) {
  return 'v'+(item(id).versions.findIndex(a=>a.id===v)+1);
}
function originLink(id,ver,label) {
  return `<button type="button" class="textlink" data-act="input-ref" data-id="${h(id)}" data-ver="${h(ver)}">${h(label)}</button>`;
}
function groupedProposals(ps) {
  const groups=new Map();
  for(const p of ps){
    const key=p.kind==='bundle'?JSON.stringify(['bundle',p.id]):JSON.stringify([p.spaceId,p.itemId,p.base]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(p);
  }
  return [...groups.values()];
}
function bundleStale(p){
  const s=space(p.spaceId);
  const b=p.bundle||{};
  if((b.updates||[]).some(u=>ref(s,u.itemId)?.versionId!==u.base))return true;
  return (b.relationUpdates||[]).some(ru=>{
    const rel=state.relations.find(r=>r.id===ru.relationId);
    if(!rel)return true;
    return Object.entries(ru.base||{}).some(([k,expected])=>(rel[k]??null)!==expected);
  });
}
function bundleSummaryText(p){
  const b=p.bundle||{};
  const parts=[];
  if(b.records?.length)parts.push(`新建 ${b.records.length}`);
  if(b.updates?.length)parts.push(`更新 ${b.updates.length}`);
  if(b.relations?.length)parts.push(`关系 ${b.relations.length}`);
  if(b.relationUpdates?.length)parts.push(`关系更新 ${b.relationUpdates.length}`);
  if(b.placements?.length)parts.push(`归位 ${b.placements.length}`);
  if(b.partLinks?.length)parts.push(`连边 ${b.partLinks.length}`);
  if(b.checks?.length)parts.push(`验收问 ${b.checks.length}`);
  return parts.join(' · ');
}
function topic(group) {
  const [p]=group, s=space(p.spaceId);
  if(p.kind==='bundle'){
    const stale=bundleStale(p);
    return `<article class="topic bundle-topic">
      <div class="topic-head"><div><div class="meta"><button class="textlink" data-act="go-contributions" data-id="${h(s.id)}">${h(s.name)} ↗</button> · <span class="tag">复合提案</span> ${stale?'<span class="tag open">基线已变</span>':''}</div>
      <h3>${h(p.title)}</h3>
      <div class="subtitle">${h(bundleSummaryText(p))}</div></div>
      <button class="primary" data-act="compare" data-id="${h(p.id)}">查看提案包</button></div>
      <div class="proposal-row"><div><div class="meta"><strong>${h(p.author)}</strong> · ${fmt(p.at)}</div><p>${h(short(p.reason||'未填写说明',180))}</p></div></div></article>`;
  }
  const base=version(p.itemId,p.base);
  const stale=ref(s,p.itemId)?.versionId!==p.base;
  return `<article class="topic">
    <div class="topic-head"><div><div class="meta"><button class="textlink" data-act="go-contributions" data-id="${h(s.id)}">${h(s.name)} ↗</button></div>
    <h3>${originLink(p.itemId,p.base,base.title)} <span class="tag">基于 ${numberOf(p.itemId,p.base)}</span>
    ${stale?'<span class="tag open">基线已变</span>':''}</h3></div>
    ${group.length>1?`<button class="primary" data-act="parallel" data-id="${h(p.id)}">并排对照 · ${group.length}</button>`:''}</div>
    ${group.map(proposalRow).join('')}</article>`;
}
function proposalRow(p) {
  if(p.kind==='bundle'){
    return `<div class="proposal-row"><div>
      <div class="meta"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span> <span class="tag">复合提案</span> <strong>${h(p.author)}</strong> · ${fmt(p.at)} · ${h(space(p.spaceId).name)}</div>
      <div class="card-title">${h(p.title)}</div><div class="subtitle">${h(bundleSummaryText(p))}</div><p>${h(short(p.reason||'',150))}</p></div>
      <button class="small" data-act="compare" data-id="${h(p.id)}">查看提案包</button></div>`;
  }
  const v=version(p.itemId,p.next);
  return `<div class="proposal-row"><div>
    <div class="meta"><strong>${h(p.author)}</strong> · ${numberOf(p.itemId,p.next)} · ${fmt(p.at)} ${p.status!=='open'?`· ${h(stateLabels[p.status])} · ${h(space(p.spaceId).name)}`:''}</div>
    <div class="card-title">${h(v.title)}</div><p>${h(short(p.reason||v.body,150))}</p>${repliesFor(p.itemId,p.next).length?`<span class="tag">${repliesFor(p.itemId,p.next).length} 条回应</span>`:""}</div>
    <button class="small" data-act="compare" data-id="${h(p.id)}">查看差异</button></div>`;
}
function proposals(){
  const ps=state.proposals.filter(p=>current==='all'||p.spaceId===current).slice().reverse();
  const open=groupedProposals(ps.filter(p=>p.status==='open'));
  const closed=ps.filter(p=>p.status!=='open');
  return open.map(topic).join('')+(closed.length?`<h3 class="section">已有决定</h3>${closed.map(proposalRow).join('')}`:'')||
    (structureContributions(space(current))?'':`<div class="empty">这里还没有提议。可以从记录详情提出修改。${current!=='all'?'<button class="textlink" data-act="home">查看整个工作区</button>':''}</div>`);
}

// Resume navigation only. Never persist private text or a draft in this bookmark.
function bookmark(position) {
  try{sessionStorage.setItem('concresco.lastRead',JSON.stringify(position))}catch{}
}
function resumeLink() {
  try{
    const pos=JSON.parse(sessionStorage.getItem('concresco.lastRead'));
    if(!pos)return '';
    const p=state.proposals.find(a=>a.id===pos.proposal);
    if(p?.kind==='bundle'){
      return `<button class="resume textlink" data-act="compare" data-id="${h(p.id)}">继续审阅　${h(short(p.title,54))} →</button>`;
    }
    const v=p?version(p.itemId,p.next):version(pos.record,pos.version);
    if(!v)return '';
    if(pos.step&&v.journey){
      const step=v.journey.steps.find(s=>s.id===pos.step);
      if(step)return journeyButton(pos.record,v.id,'继续阅读转折　'+short(step.title,48)+' →',step.id);
    }
    const peer=p&&state.proposals.find(a=>a.id===pos.peer&&a.itemId===p.itemId&&a.spaceId===p.spaceId&&a.base===p.base);
    const action=peer?'parallel':p?'compare':'select';
    const where=peer?'继续对照':p?'继续审阅':'继续阅读';
    const label=peer?`${short(v.title,30)} / ${short(version(p.itemId,peer.next).title,30)}`:short(v.title,54);
    return `<button class="resume textlink" data-act="${action}" data-id="${h(p?.id||pos.record)}" data-ver="${h(peer?.id||v.id)}">${where}　${h(label)} →</button>`;
  }catch{return ''}
}
function pendingDraft() {
  const d=$('dialog');
  return d.open&&d.hasChanges?.();
}
function watchDraft() {
  const d=$('dialog');
  const values=()=>JSON.stringify([...new FormData($('modalForm'))]);
  const initial=values();
  d.hasChanges=()=>values()!==initial;
}
function dismissDialog() {
  if(workspace.busy)return;
  if(pendingDraft()&&!window.confirm('草稿还没有保存，确定放弃吗？'))return;
  const d=$('dialog'), back=d.hasChanges&&d.returnToDiscussion;
  closeModal();
  if(back)back();
  else if(tab==='home')renderMain();
}
window.addEventListener('beforeunload',e=>{
  if(workspace.dirty||pendingDraft()){
    e.preventDefault();
    e.returnValue=true;
  }
});

// A journey is one contributor's interpretation, not a reconstruction from event timestamps.
let reading={},person='',basis='';
const evidenceLabels={documented:'有直接依据',inferred:'推断的影响',open:'影响待验证'};
const sourceLabels={record:'工作区原件',commit:'代码提交',excerpt:'对话摘录',observation:'实际观察'};
const accounts=()=>{
  const rank=r=>r.adoptedIn.length?0:r.status==='open'?1:2;
  return globalThis.ConcrescoDomain.journeys(state).sort((a,b)=>rank(a)-rank(b));
};
function account(){
  const rows=accounts();
  return rows.find(r=>r.itemId===reading.itemId&&r.versionId===reading.versionId)||rows[0];
}
function standing(r){
  const decision=r.status==='adopted'?'曾获采用':stateLabels[r.status]||'独立版本';
  return [r.author,numberOf(r.itemId,r.versionId),decision,
    r.adoptedIn.length?'当前采用 · '+r.adoptedIn.map(id=>space(id).name).join('、'):''].filter(Boolean).join(' · ');
}
function journeyButton(id,v,label='阅读发展脉络 →',step=''){
  return `<button type="button" class="textlink" data-act="journey" data-id="${h(id)}" data-ver="${h(v)}" data-value="${h(step)}">${h(label)}</button>`;
}
function journeyLinks(i,v){
  const links=[];
  if(v.journey)links.push(journeyButton(i.id,v.id));
  for(const row of accounts()){
    const {steps}=version(row.itemId,row.versionId).journey;
    for(const step of steps)if(step.sources.some(s=>s.itemId===i.id&&s.versionId===v.id)){
      links.push(journeyButton(row.itemId,row.versionId,`${row.title} · ${numberOf(row.itemId,row.versionId)} › ${step.title}`,step.id));
    }
  }
  return links.length?`<div class="trail-links"><h3>发展脉络 · 本版与相关转折</h3>${links.join('')}</div>`:'';
}
function journeyPreview(){
  const rows=accounts(),r=rows[0];
  if(!r)return '';
  const j=version(r.itemId,r.versionId).journey;
  return `<section class="journey-intro"><div class="eyebrow">发展脉络　/　${h(standing(r))}</div>
    <h2>${h(r.title)}</h2><p>${h(short(j.now,185))}</p>
    <div class="actions"><button class="primary" data-act="journey" data-id="${h(r.itemId)}" data-ver="${h(r.versionId)}">阅读 ${r.steps} 个转折 →</button>
    <span>${rows.length>1?`另有 ${rows.length-1} 份叙述可切换`:'可按参与者查看贡献与依据'}</span></div></section>`;
}
function focusStep(id){
  const el=document.getElementById('turn-'+id);
  if(el){
    markTurn(id);
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'start'});
  }
}
function markTurn(id){
  const r=account();
  if(!r)return;
  bookmark({record:r.itemId,version:r.versionId,step:id});
  document.querySelectorAll('.turn-index button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.id===id)));
  if($('jump-to-turn'))$('jump-to-turn').value=id;
}
function openJourney(id,ver,step){
  closeModal();
  if(id)reading={itemId:id,versionId:ver};
  person=basis='';
  navigate('all','journey');
  $('detail').scrollTop=0;
  if(step)focusStep(step);
}
function overviewOfSteps(){
  const r=account();
  if(!r)return '';
  const {steps}=version(r.itemId,r.versionId).journey;
  return `<div class="eyebrow">发展脉络　/　目录</div><h2>发生了哪些变化？</h2>
    <div class="turn-index">${steps.map((s,n)=>`<button data-act="turn" data-id="${h(s.id)}"><span>${String(n+1).padStart(2,'0')}</span>${h(s.title)}</button>`).join('')}</div>
    <p class="subtitle">点选转折会清除筛选。顺序由撰写者安排，只有标出接续的转折才主张有联系。</p>`;
}
function showSource(s){
  if(s.kind==='record'){
    const v=version(s.itemId,s.versionId);
    return `<section><div class="meta">${sourceLabels.record} · ${h(s.label)}</div>
      ${originLink(s.itemId,v.id,`${v.title} · ${v.author} · ${numberOf(s.itemId,v.id)} ↗`)}</section>`;
  }
  return `<section><div class="meta">${sourceLabels[s.kind]} · ${h(s.label)}</div>
    ${s.kind==='excerpt'?`<blockquote>${h(s.text)}</blockquote>`:`<p>${h(s.text)}</p>`}
    <small>${h(s.locator)}</small></section>`;
}
function renderJourney(){
  const r=account(), rows=accounts();
  const how=`<details class="journey-help" ${r?'':'open'}><summary>如何补充一份发展脉络？</summary>
    <p>选一条空间已引用的文字记录。请有提议权限的 AI 用 concresco_list_journeys 查找现有叙述，读原件后通过 concresco_propose 提交完整的 journey。已有叙述可以引用、质疑或另写一版。</p>
    <p>每个转折说明原来的困难、谁提出了什么、实际改变和来源。区分直接依据、推断和待验证的影响。提议经空间采用后才改变该空间的引用。</p></details>`;
  if(!r)return `<h1>发展脉络</h1><p class="desc">还没有人叙述这里的事物是怎样发展起来的。</p>${how}`;
  const v=version(r.itemId,r.versionId),j=v.journey;
  const people=[...new Set(j.steps.flatMap(s=>s.people.map(p=>p.name)))];
  const visible=j.steps.filter(s=>(!basis||s.basis===basis)&&(!person||s.people.some(p=>p.name===person)));
  function jump(s){
    return `<button class="textlink" data-act="turn" data-id="${h(s.id)}">${String(j.steps.indexOf(s)+1).padStart(2,'0')} ${h(s.title)}</button>`;
  }
  function turn(s){
    const n=j.steps.indexOf(s)+1;
    const from=s.parents.map(id=>j.steps.find(t=>t.id===id)),to=j.steps.filter(t=>t.parents.includes(s.id));
    const replies=repliesFor(r.itemId,v.id).filter(i=>i.versions[0].replyTo.stepId===s.id);
    return `<article class="turn" id="turn-${h(s.id)}" tabindex="-1">
      <span class="turn-n">${String(n).padStart(2,'0')}</span>
      <div class="actions"><span class="meta">${h(s.when)}</span><span class="basis ${s.basis}">${evidenceLabels[s.basis]}</span></div>
      <h2>${h(s.title)}</h2><p class="before">${h(s.before)}</p>
      <p class="insight">${h(s.insight)}</p>
      ${s.people.map(p=>`<p class="actor"><b>${h(p.name)}</b> ${h(p.action)}</p>`).join('')}
      <p class="result"><strong>${s.basis==='open'?'目前':'后来'}</strong>${h(s.after)}</p>
      <div class="actions"><button class="small" data-act="evidence" data-id="${h(s.id)}" aria-expanded="false">查看依据 · ${s.sources.length}</button>
      <button class="textlink" data-act="turn-reply" data-id="${h(s.id)}">回应这个转折</button></div>
      <div class="sources" hidden>${s.sources.map(showSource).join('')}
        <p class="subtitle">摘录、提交说明和观察由撰写者提供。工作区原件固定到所引版本。</p></div>
      ${from.length?`<div class="turn-links">接续 ${from.map(jump).join(' ')}</div>`:''}
      ${to.length?`<div class="turn-links">后续 ${to.map(jump).join(' ')}</div>`:''}
      ${replies.map(replyRow).join('')}</article>`;
  }
  const chip=(key,label,active,action)=>`<button class="small" aria-pressed="${active}" data-act="${action}" data-id="${h(key)}">${h(label)}</button>`;
  return `<section class="journey"><div class="toolbar"><div class="eyebrow">发展脉络　/　${j.steps.length} 个转折</div>
      <button class="textlink" data-act="home">返回工作区</button></div>
    ${rows.length>1?`<select aria-label="切换叙述" id="accounts">${rows.map((a,n)=>`<option value="${n}" ${a.itemId===r.itemId&&a.versionId===v.id?'selected':''}>${h(a.title+' · '+standing(a))}</option>`).join('')}</select>`:''}
    <h1>${h(v.title)}</h1><div class="meta">${h(standing(r))}${r.spaceId?'　提议空间 · '+h(space(r.spaceId).name):''}</div>
    <p class="lead">${h(j.now)}</p><div class="ask"><strong>还在追问</strong> ${h(j.open)}</div>
    <div class="actions">${originLink(r.itemId,v.id,'查看记录与回应 ↗')}
      ${r.proposalId?`<button class="textlink" data-act="compare" data-id="${h(r.proposalId)}">审阅这份提议</button>`:''}</div>
    ${j.note?`<details><summary>来源与归因说明</summary><p>${h(j.note)}</p></details>`:''}
    <select aria-label="跳到转折" id="jump-to-turn">
      <option value="">目录 · 跳到任一转折并清除筛选</option>
      ${j.steps.map((s,n)=>`<option value="${h(s.id)}">${n+1}　${h(s.title)}</option>`).join('')}
    </select>
    <div class="filters"><div class="actions">${chip('','全部参与者',!person,'person')}${people.map(p=>chip(p,p,person===p,'person')).join('')}</div>
    <div class="actions">${chip('','全部影响',!basis,'basis')}${Object.entries(evidenceLabels).map(([k,l])=>chip(k,l,basis===k,'basis')).join('')}
    <span class="meta" aria-live="polite">${visible.length} / ${j.steps.length} 个转折</span></div></div>
    ${visible.length?visible.map(turn).join(''):'<p class="empty">没有符合两项筛选的转折。可选择全部影响或全部参与者。</p>'}
    ${how}<button data-act="journey">回到开头 ↑</button></section>`;
}
// Object views use ordinary, adopted records. They have no independent storage.
const ObjectReading=(()=>{
  const plain=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:4});
  function link(s,key,label,cls=''){
    const t=ref(s,key),v=t&&version(key,t.versionId);
    if(!v)return '<span class="meta">已移出本空间</span>';
    if(structureHead(s)?.parts.some(p=>p.members.includes(key)))
      return readLink(s,key,h(label||v.title),'',cls);
    return `<button class="textlink" data-act="select" data-id="${h(key)}" data-ver="${h(v.id)}">${h(label||v.title)}</button>`;
  }
  function digest(s,index,limit=false){
    const {claims,affected}=index;
    const pending=claims.filter(([id])=>affected.has(id));
    const rows=[...pending,...claims.filter(([id,v])=>v.composition.featured&&!affected.has(id))];
    if(!rows.length)return '';
    if(limit)return `<div class="depth-status">${pending.length?'有 '+pending.length+' 项判断待复核':'已采用的认识'}　${link(s,rows[0][0])}</div>`;
    return `<section class="depth-digest" aria-label="本空间的认识"><h3>我们目前的认识</h3>
      ${rows.map(([id,v])=>`<div class="${affected.has(id)?'pending':''}"><span>${affected.has(id)?'依据有变化 · 待复核':v.parent?'已修订':'已采用'}</span>
      ${link(s,id)}<p>${h(short(v.body.split('\n')[0],176))}</p></div>`).join('')}</section>`;
  }
  // Match observations by period and column identity. A unit change is a new column.
  function difference(a,b){
    const x=a?.payload,y=b?.payload;
    if(!x||!y||x.type!==y.type)return '';
    if(x.type==='boundary-model'){
      const key=q=>JSON.stringify([q.unit,q.scope,q.base,q.predicate||'',q.metrics,q.entities.map(e=>[e.id,e.name,e.seriesCodes])]);
      if(key(x)!==key(y))return '统计范围或指标变化，请重新核对条件。';
      const prev=ConcrescoModels.evaluateBoundary(x),next=ConcrescoModels.evaluateBoundary(y);
      const changes=next.byYear.flatMap(row=>{
        const old=prev.byYear.find(t=>t.year===row.year);
        if(!old)return [row.year+' 新增'];
        if(JSON.stringify(old.flippedMetrics)===JSON.stringify(row.flippedMetrics))return [];
        return [row.year+' 年，翻转指标由「'+(old.flippedMetrics.join('、')||'无')+'」变成「'+(row.flippedMetrics.join('、')||'无')+'」'];
      });
      return changes.join('。')||'共同年份的翻转指标未改变，请核对金额及年份范围。';
    }
    if(x.type==='table'){
      if(JSON.stringify(x.columns)!==JSON.stringify(y.columns))return '列定义有变化，请核对口径。';
      const prev=new Map(x.rows.map(row=>[row[0],row]));
      if(prev.size!==x.rows.length||new Set(y.rows.map(r=>r[0])).size!==y.rows.length)return '首列有重复值，需逐行核对。';
      const delta=[];
      for(const row of y.rows){
        const old=prev.get(row[0]);prev.delete(row[0]);
        if(!old){delta.push(row[0]+' 新增');continue;}
        row.forEach((cell,i)=>{if(cell!==old[i])delta.push(row[0]+' '+x.columns[i].name+' '+old[i]+' → '+cell);});
      }
      for(const key of prev.keys())delta.push(key+' 移除');
      return delta.length?delta.length+' 处数据变动。'+delta.slice(0,4).join('，'):'表格数据未变，请核对说明。';
    }
    if(x.type==='formula-model'){
      if(x.chain||y.chain)return '传导关系已修订。复查源模型、单位、入口和系数表所用的版本。';
      const prev=ConcrescoModels.evaluateFormulaModel(x),next=ConcrescoModels.evaluateFormulaModel(y);
      return next.outputs.flatMap(o=>{
        const old=prev.outputs.find(q=>q.id===o.id&&q.unit===o.unit);
        return old&&old.value!==o.value?[o.label+' '+old.value+' → '+o.value]:[];
      }).join('，')||'检查默认参数、单位和计算公式。';
    }
    return '';
  }
  function status(s,c,idx){
    const v=c.here,info=v.composition,issues=idx.affected.get(c.id)||[];
    const pending=state.proposals.filter(p=>p.kind!=='bundle'&&p.itemId===c.id&&p.spaceId===s.id&&p.status==='open');
    const old=v.parent&&version(c.id,v.parent);
    const children=idx.claims.filter(([,x])=>x.composition.basis.some(r=>r.itemId===c.id));
    const tag=issues.length?'待复核':info?.featured?'已收入首页':'依据已对齐';
    const changes=issues.map(q=>{
      const name=idx.adopted.get(q.itemId)?.title||version(q.itemId,q.versionId)?.title;
      if(q.via)return `<p>先复核上游判断　${link(s,q.itemId,name)}</p>`;
      const from=version(q.itemId,q.versionId),to=idx.adopted.get(q.itemId);
      return `<p>${link(s,q.itemId,name)}　${numberOf(q.itemId,q.versionId)} → ${to?numberOf(q.itemId,to.id):'已移出'}</p>
        <p>${h(difference(from,to))}</p>`;
    }).join('');
    if(v.payload?.chain&&issues.length)return `<div class="depth-evidence pending"><strong>待复核 · 当前计算仍按原版本</strong>${changes}
      <button class="small" data-act="vx-fm-edit" data-id="${h(c.id)}" data-ver="${h(v.id)}">重选输入并建立新版本</button></div>`;
    return `${info?.basis.length?`<div class="depth-evidence ${issues.length?'pending':''}"><strong>${tag}</strong>
      ${changes}
      <details><summary>依据与版本 · ${info.basis.length}</summary>
      ${info.basis.map(r=>`<div>${link(s,r.itemId)}　${originLink(r.itemId,r.versionId,'引用时 '+numberOf(r.itemId,r.versionId))}</div>`).join('')}
      </details>
      ${old?`<details><summary>修订前的判断</summary><p>${h(old.body)}</p>${originLink(c.id,old.id,'查看原版')}</details>`:''}
      ${issues.length?`<button class="small" data-act="compose-view" data-id="${h(c.id)}">复核与修订</button>`:''}</div>`:''}
      ${children.map(([id,a])=>`<aside class="depth-ref">${idx.affected.has(id)?'待复核':'据此形成'}　${link(s,id)}<br>${h(short(a.body.split('\n')[0],128))}</aside>`).join('')}
      ${pending.map(p=>`<button class="small" data-act="compare" data-id="${h(p.id)}">比较待采用的修订</button>`).join('')}`;
  }
  function spark(vals,k){
    const valid=vals.filter(v=>v!==null&&v!==undefined&&Number.isFinite(v));
    if(!valid.length)return '<svg viewBox="0 0 134 30" aria-hidden="true"></svg>';
    const min=Math.min(...valid),max=Math.max(...valid);
    const xOf=i=>3+128*i/Math.max(1,vals.length-1);
    const yOf=n=>max===min?15:27-24*(n-min)/(max-min);
    const parts=[];let seg=[];
    const flush=()=>{
      if(seg.length>=2)parts.push(`<polyline fill="none" stroke="currentColor" stroke-width="1.8" points="${seg.map(p=>p.join(',')).join(' ')}"/>`);
      else if(seg.length===1)parts.push(`<circle cx="${seg[0][0]}" cy="${seg[0][1]}" r="1.8" fill="currentColor"/>`);
      seg=[];
    };
    vals.forEach((n,i)=>{if(n===null||n===undefined||!Number.isFinite(n))flush();else seg.push([xOf(i),yOf(n)]);});
    flush();
    if(vals[k]!==null&&vals[k]!==undefined&&Number.isFinite(vals[k])){
      parts.push(`<circle cx="${xOf(k)}" cy="${yOf(vals[k])}" r="3" fill="currentColor"/>`);
    }
    return `<svg viewBox="0 0 134 30" aria-hidden="true">${parts.join('')}</svg>`;
  }
  function charts(s,c,tables){
    if(!tables.length)return '';
    const active=tables.find(t=>t.itemId===readPosition?.chart)||tables[0];
    const v=c.adopted.get(active.itemId),p=v.payload;
    const go=(key,period)=>'#'+new URLSearchParams({read:s.id,focus:c.id,part:c.active.id,year:period||'',chart:key});
    const tabs=tables.map(t=>`<a href="${h(go(t.itemId,readPosition?.year))}" aria-current="${t===active}">${h(c.adopted.get(t.itemId).title)}</a>`).join('');
    const selected=p.rows.findIndex(r=>String(r[0])===readPosition?.year);
    const k=selected>=0?selected:p.rows.length-1;
    if(k<0||p.columns.length<2||p.columns.slice(1).some(t=>t.type!=='number')||new Set(p.rows.map(r=>String(r[0]))).size!==p.rows.length)
      return `<div class="depth-chart"><div class="depth-tabs">${tabs}</div>请使用首列唯一、其余列为数值的表。${link(s,active.itemId)}</div>`;
    const row=p.rows[k],max=Math.max(...row.slice(1).filter(n=>n!==null).map(Math.abs),1e-12);
    const bars=active.mode==='bars';
    return `<section class="depth-chart" data-focus="${h(c.id)}" data-part="${h(c.active.id)}" aria-label="数据视角">
      <div class="depth-tabs">${tabs}</div>
      <p>${h(v.body.split('\n')[0])}</p>
      <div class="depth-periods">${p.rows.map((r,i)=>`<a href="${h(go(active.itemId,String(r[0])))}" aria-current="${i===k}">${h(r[0])}</a>`).join('')}</div>
      <div class="depth-key">${h(row[0])} · ${bars?'条长按本期绝对值比较':'各行按自身范围显示走势'}　${k?'差额 = 本期 − '+h(p.rows[k-1][0]):'首期'}</div>
      ${p.columns.slice(1).map((col,i)=>{
        const values=p.rows.map(r=>r[i+1]),n=values[k],before=values[k-1];
        const diff=(k&&n!==null&&before!==null)?n-before:null;
        const glyph=bars?`<div class="depth-bar"><i style="width:${n===null?0:100*Math.abs(n)/max}%"></i></div>`:spark(values,k);
        return `<div class="depth-row"><span>${h(col.name)}</span>${glyph}<strong${n===null?' class="cell-missing"':''}>${n===null?'缺失':plain(n)}</strong><small>${diff===null?'—':(diff>0?'+':'')+plain(+diff.toFixed(5))}</small></div>`;
      }).join('')}
      ${globalThis.ConcrescoTables?.tableMetaMarkup?ConcrescoTables.tableMetaMarkup(p):''}
      ${link(s,active.itemId,'查原表与出处 ↗')}
    </section>`;
  }
  const lensModes=['path','compare','balance','exchange','rank'];
  // Keep every lens on adopted, editable versions. The URL only records the reading position.
  function overview(s,c,views){
    const q=new URLSearchParams(location.hash.slice(1)),get=t=>c.adopted.get(t.itemId);
    const paths=views.filter(t=>t.mode==='path'&&get(t));
    const selected=paths.find(t=>t.itemId===q.get('lens'))||paths[0];
    const article=selected?get(selected):c.here;
    const attached=article.composition?.views||[];
    const panels=attached.filter(t=>t.mode!=='path'&&lensModes.includes(t.mode)&&get(t)?.payload?.type==='table');
    if(!paths.length&&!panels.length)return '';
    const steps=attached.filter(t=>t.mode==='part'&&get(t));
    const current=panels.find(t=>t.itemId===q.get('sheet'))||panels[0];
    const el=(key,entries,chosen,label)=>`<label>${h(label)}<select data-look="${key}">${entries.map(([id,name])=>
      `<option value="${h(id)}" ${id===chosen?'selected':''}>${h(name)}</option>`).join('')}</select></label>`;
    const tabs=(key,list,sel)=>`<div class="lens-tabs">${list.map(t=>`<button data-look="${key}" value="${h(t.itemId)}" aria-pressed="${t===sel}">${h(get(t).title)}</button>`).join('')}</div>`;
    const num=n=>(n===null||n===undefined||!Number.isFinite(n))?'缺失':n.toLocaleString('zh-CN',{maximumFractionDigits:3});
    const delta=n=>(n===null||n===undefined||!Number.isFinite(n))?'—':(n>0.0005?'+':'')+num(Math.abs(n)<.0005?0:n);
    const err='<p>数据格式已变化，请检查表头、首列名称和数值列。</p>';
    const options=keys=>keys.map(k=>[k,k]);
    function series(p,balanced){
      const years=p.rows.map(r=>String(r[0])),cols=p.columns.slice(1);
      const i=years.includes(q.get('to'))?years.indexOf(q.get('to')):years.length-1;
      const j=years.includes(q.get('from'))?years.indexOf(q.get('from')):Math.max(0,i-1);
      const a=p.rows[j],b=p.rows[i];
      const scale=Math.max(1e-9,...b.slice(2).filter(v=>v!==null).map(Math.abs));
      const cell=(col,k)=>{
        const x=a[k+1],y=b[k+1],w=y===null?0:100*Math.abs(y)/scale;
        const glyph=balanced&&k>0?`<i class="lens-bar"><b class="${y!==null&&y<0?'negative':''}" style="width:${w}%"></b></i>`:spark(p.rows.map(r=>r[k+1]),i);
        const diff=(x!==null&&y!==null)?y-x:null;
        return `<div class="lens-row ${balanced&&!k?'sum':''}"><span>${h(col.name)}</span>${glyph}<span${x===null?' class="cell-missing"':''}>${num(x)}</span><b${y===null?' class="cell-missing"':''}>${num(y)}</b><span>${delta(diff)}</span></div>`;
      };
      const hasMissing=r=>r.slice(1).some(v=>v===null);
      const gap=r=>hasMissing(r)?null:r[1]-r.slice(2).reduce((x,y)=>x+y,0);
      const foot=balanced?((hasMissing(a)||hasMissing(b))
        ?`<p class="lens-foot">存在缺失项，未强行按 0 核对总额与分项差额。</p>`
        :`<p class="lens-foot">总额减去各分项之和　${h(years[j])} 为 ${num(gap(a))}，${h(years[i])} 为 ${num(gap(b))}。负项按符号计入。</p>`):'';
      return `<div class="lens-controls">${el('from',options(years),years[j],'对照') }${el('to',options(years),years[i],'观察')}
      <button class="small" data-look="swap">互换</button><small>${h(p.columns[0].name)}</small></div>
      <div class="lens-row legend"><span>项目</span><span>${balanced?'分项绝对值':'走势'}</span><span>${h(years[j])}</span><span>${h(years[i])}</span><span>相差</span></div>
      ${cols.map(cell).join('')}
      ${foot}`;
    }
    function rank(p){
      const labels=p.rows.map(r=>r[0]),axes=p.columns.slice(1).map(c=>c.name);
      const axis=axes.includes(q.get('axis'))?q.get('axis'):axes[0],k=axes.indexOf(axis)+1;
      const order=p.rows.slice().sort((a,b)=>{
        const av=a[k],bv=b[k];
        if(av===null&&bv===null)return 0;
        if(av===null)return 1;
        if(bv===null)return -1;
        return bv-av;
      });
      const a=p.rows.find(r=>r[0]===q.get('a'))||order[0];
      const b=p.rows.find(r=>r[0]===q.get('b'))||order[1]||order[0];
      const max=Math.max(...order.filter(r=>r[k]!==null).map(r=>Math.abs(r[k])),1e-12);
      const bar=r=>`<button data-look="a" value="${h(r[0])}" aria-pressed="${r===a}"><span>${order.indexOf(r)+1}　${h(r[0])}</span><i class="lens-bar"><b class="${r[k]!==null&&r[k]<0?'negative':''}" style="width:${r[k]===null?0:100*Math.abs(r[k])/max}%"></b></i><b${r[k]===null?' class="cell-missing"':''}>${num(r[k])}</b></button>`;
      return `<div class="lens-controls">${el('axis',options(axes),axis,'按指标排序')}</div>
        <div class="lens-rank">${order.slice(0,5).map(bar).join('')}<details><summary>完整排名 · ${order.length} 项</summary>${order.slice(5).map(bar).join('')}</details></div>
        <div class="lens-controls">${el('a',options(labels),a[0],'甲') }${el('b',options(labels),b[0],'乙')}</div>
        <div class="lens-row legend"><span>项目</span><span></span><span>甲</span><span>乙</span><span>甲 − 乙</span></div>
        ${axes.map((name,l)=>{const av=a[l+1],bv=b[l+1],diff=(av!==null&&bv!==null)?av-bv:null;return `<div class="lens-row ${name===axis?'sum':''}"><span>${h(name)}</span><span></span><b${av===null?' class="cell-missing"':''}>${num(av)}</b><span${bv===null?' class="cell-missing"':''}>${num(bv)}</span><span>${delta(diff)}</span></div>`;}).join('')}`;
    }
    function exchange(p){
      const keys=p.rows.map(r=>r[0]),cols=p.columns.slice(1).map(col=>col.name);
      let n=0;while(n<keys.length&&n<cols.length&&keys[n]===cols[n])n++;
      if(!n)return err;
      const labels=keys.slice(0,n),k=Math.max(0,labels.indexOf(q.get('node')));
      const half=column=>{
        const data=(column?keys:cols).map((key,i)=>({key,value:column?p.rows[i][k+1]:p.rows[k][i+1]}));
        const pairs=data.slice(0,n).sort((a,b)=>{
          if(a.value===null&&b.value===null)return 0;
          if(a.value===null)return 1;
          if(b.value===null)return -1;
          return Math.abs(b.value)-Math.abs(a.value);
        });
        const max=Math.max(...pairs.filter(r=>r.value!==null).map(r=>Math.abs(r.value)),1e-12);
        const edge=r=>`<button data-look="node" value="${h(r.key)}"><span>${r.key===labels[k]?'↻ ':''}${h(r.key)}</span>
          <b${r.value===null?' class="cell-missing"':''}>${num(r.value)}</b><i class="lens-bar"><b class="${r.value!==null&&r.value<0?'negative':''}" style="width:${r.value===null?0:100*Math.abs(r.value)/max}%"></b></i></button>`;
        return `<section><h4>${column?'按列读 · 投入来自哪里':'按行读 · 流向什么地方'}</h4>
          ${data.slice(n).map(r=>`<div><span>${h(r.key)}</span><b${r.value===null?' class="cell-missing"':''}>${num(r.value)}</b></div>`).join('')}
          <h4>${column?'主要来源':'主要去向'}</h4>${pairs.slice(0,6).map(edge).join('')}
          <details><summary>其余 ${n-6>0?n-6:0} 项</summary>${pairs.slice(6).map(edge).join('')}</details></section>`;
      };
      return `<div class="lens-controls">${el('node',options(labels),labels[k],'当前位置')}<small>${h(p.columns[0].name)}</small></div>
        <div class="lens-exchange">${half(true)}${half(false)}</div><small>点任意来源或去向，换到它的位置继续读。↻ 表示同一分类内部。</small>`;
    }
    function sheet(t){
      const v=get(t),p=v.payload;
      const ok=p.rows.length&&p.columns.length>1&&p.columns.slice(1).every(c=>c.type==='number')&&new Set(p.rows.map(r=>String(r[0]))).size===p.rows.length;
      const table=!ok?err:t.mode==='exchange'?exchange(p):t.mode==='rank'?rank(p):series(p,t.mode==='balance');
      return `<div class="lens-sheet" data-sheet-id="${h(t.itemId)}"><p>${h(v.body.split('\n')[0])}</p>${table}
        ${globalThis.ConcrescoTables?.tableMetaMarkup?ConcrescoTables.tableMetaMarkup(p):''}
        ${link(s,t.itemId,'核对原表、口径与来源 ↗','lens-source')}</div>`;
    }
    return `<section class="lens-book" aria-label="整体与问题">
      ${selected?`${tabs('lens',paths,selected)}<div class="lens-lead"><p>${h(article.body.split('\n')[0])}</p>${link(s,selected.itemId,'展开这条线索 ↗')}</div>`:''}
      ${panels.length>1?tabs('sheet',panels,current):''}${current?sheet(current):''}
      ${selected&&steps.length?`<div class="lens-steps">${steps.map((t,i)=>`<div><small>${String(i+1).padStart(2,'0')}</small>
        <div>${link(s,t.itemId)}<p>${h(short(get(t).body.split('\n')[0],115))}</p></div></div>`).join('')}</div>`:''}
    </section>`;
  }


  function panels(s,c){
    const views=c.here.composition?.views||[];
    const get=t=>c.adopted.get(t.itemId);
    const tables=views.filter(t=>['trend','bars'].includes(t.mode)&&get(t)?.payload?.type==='table');
    const parts=views.filter(t=>t.mode==='part'&&get(t));
    const model=views.find(t=>t.mode==='model'&&get(t)?.payload?.type==='formula-model');
    const missing=views.filter(t=>t!==model&&!parts.includes(t)&&!tables.includes(t)&&!(lensModes.includes(t.mode)&&(t.mode==='path'?get(t):get(t)?.payload?.type==='table')));
    return overview(s,c,views)+charts(s,c,tables)+(parts.length?`<section class="depth-parts"><h3>展开内部构成</h3>${parts.map((t,i)=>
      `<div><b>${String(i+1).padStart(2,'0')}</b><span>${link(s,t.itemId)}<small>${h(short(get(t).body.split('\n')[0],102))}</small></span></div>`).join('')}</section>`:'')+
      (model?`<div class="depth-lab"><p>${link(s,model.itemId,'打开模型与假设 ↗')}</p>${ConcrescoViews.renderFormulaWorkspace(model.itemId,get(model).id,get(model).payload,state,s)}</div>`:'')+
      (missing.length?`<p class="notice warn">${missing.length} 项构成已移出或类型变化，请重新编排。</p>`:'');
  }
  function edit(key){
    const s=space(current),v=currentV(key,s);
    if(!s||!v||v.payload?.type==='run'||v.payload?.type==='table')return;
    const idx=ConcrescoDomain.reviewIndex(state,s),old=v.composition||{views:[],basis:[],featured:false};
    const ids=[...new Set([...old.views,...old.basis,...s.refs].map(r=>r.itemId))].filter(id=>id!==key);
    const rows=ids.map((id,i)=>{
      const x=idx.adopted.get(id),type=x?.payload?.type;
      const mode=old.views.find(r=>r.itemId===id)?.mode;
      const prior=old.basis.find(r=>r.itemId===id);
      const options=[['','不展示'],['part','组成部分'],['path','问题入口'],...(type==='table'?[['trend','分列走势'],['bars','同单位条形图'],['compare','双期对照'],['balance','总额与分项'],['exchange','投入与去向'],['rank','排名与比较']]:[]),
        ...(type==='formula-model'&&v.payload?.type!=='formula-model'?[['model','嵌入试算']]:[])];
      return `<div class="depth-choice">
        <span>${h(x?.title||first(id)?.title)} ${x?numberOf(id,x.id):'已移出'}</span>
        <select aria-label="呈现方式 ${i+1}" name="mode${i}">${options.map(([val,label])=>`<option value="${val}" ${mode===val?'selected':''}>${label}</option>`).join('')}</select>
        <label><input type="checkbox" name="cite${i}" ${prior&&x?'checked':''} ${x?'':'disabled'}>依据</label></div>`;
    }).join('');
    const refresh=idx.affected.has(key);
    modal('编排与复核',`${field('标题','title',v.title,'input','maxlength="160" required')}
      ${field('当前判断或说明','body',v.body,'textarea','maxlength="50000" style="min-height:140px"')}
      <label><input type="checkbox" name="featured" ${old.featured?'checked':''}> 采用后在本空间首页展示首段</label>
      <details><summary>选择构成、表格、试算和判断依据</summary>
      <p class="subtitle">展示跟随空间采用的版本。依据会固定到提交时的采用版本。条形图请选同单位数据。每页可嵌入一个试算。问题入口展开该记录的首段、构成和对照表。双期对照用首列作时间，总额与分项用第二列作总数。排名用首列作名称。投入与去向用相同顺序的行列名，附加指标排在方阵后。</p>${rows}</details>
      ${refresh?'<label class="notice"><input type="checkbox" name="checked" required> 已核对变化，按当前勾选的依据重新提交</label>':''}
      ${field('修订说明','reason','','textarea','required maxlength="3000"') }`,submitFoot('提交并比较'),async form=>{
        const views=[],basis=[];
        if(ref(space(s.id),key)?.versionId!==v.id)throw Error('原版本已变化，请重开复核。');
        ids.forEach((id,i)=>{
          const mode=form.get('mode'+i);
          const r=ref(space(s.id),id);
          if(mode&&!r)throw Error('请移除已不在空间中的构成。');
          if(mode)views.push({itemId:id,mode});
          if(form.has('cite'+i)){
            if(!r||r.versionId!==idx.adopted.get(id)?.id)throw Error('依据已变化，请重开复核。');
            basis.push({itemId:id,versionId:r.versionId});
          }
        });
        const composition={views,basis,featured:form.has('featured')};
        const title=trim(form.get('title')),body=String(form.get('body')),reason=trim(form.get('reason'));
        if(!title||!reason)throw Error('请填写标题与说明。');
        if(title===v.title&&body===v.body&&JSON.stringify(old)===JSON.stringify(composition))throw Error('当前没有变化。');
        const next=structuredClone(state),pid=uid(),vid=uid();
        const {replyTo,...copy}=v;
        next.items.find(i=>i.id===key).versions.push({...copy,id:vid,parent:v.id,at:now(),author:state.author,note:reason,title,body,composition});
        next.proposals.push({id:pid,itemId:key,spaceId:s.id,base:v.id,next:vid,reason,status:'open',author:state.author,at:now()});
        next.events.unshift({id:uid(),spaceId:s.id,at:now(),author:state.author,text:'提交编排与复核 · '+title});
        await saveDiscussion(next);
        closeModal();render();compare(pid);
      });
    watchDraft();
  }
  function description(v){
    const x=v.composition;
    if(!x)return '';
    const labels={part:'组成',bars:'条形图',trend:'走势',model:'试算',path:'问题入口',compare:'双期对照',balance:'总额与分项',exchange:'投入与去向',rank:'排名与比较'};
    return ['','首页展示 '+(x.featured?'是':'否'),...x.views.map(r=>labels[r.mode]+' · '+(first(r.itemId)?.title||r.itemId)),
      ...x.basis.map(r=>'依据 · '+(version(r.itemId,r.versionId)?.title||r.itemId)+' '+numberOf(r.itemId,r.versionId))].join('\n');
  }
  return {panels,digest,status,edit,description};
})();


function journeyDiff(v){
  if(!v.journey)return diffContent(v)+ObjectReading.description(v);
  const j=v.journey;
  return [diffContent(v)+ObjectReading.description(v),'','发展脉络',j.now,j.open,j.note,...j.steps.flatMap(s=>[
    `${s.when} · ${s.title} [${s.id}] · ${evidenceLabels[s.basis]}`,s.before,s.insight,
    ...s.people.map(p=>p.name+' · '+p.action),s.after,'接续 '+s.parents.join(' / '),
    ...s.sources.map(a=>sourceLabels[a.kind]+' · '+a.label+' · '+(a.kind==='record'?a.itemId+' / '+a.versionId:a.locator+' · '+a.text))
  ])].join('\n');
}

// Read the adopted workspace directly. The URL only stores the reader's position.
let readPosition=null;
function hasGuide(s){
  return structureHead(s)?.parts.some(p=>p.entryId&&p.members.includes(p.entryId));
}
function readUrl(s,id='',part='',year=''){
  const q=new URLSearchParams({read:s.id});
  if(id)q.set('focus',id);
  if(part)q.set('part',part);
  if(year)q.set('year',year);
  if(readPosition?.chart&&id===readPosition.focus&&s.id===readPosition.id&&year===readPosition.year)q.set('chart',readPosition.chart);
  return '#'+q;
}
function readLink(s,id,label,part='',cls='',year=''){
  return `<a class="${cls}" href="${h(readUrl(s,id,part,year))}">${label}</a>`;
}
// Navigate the object without losing the adopted section or rewriting its records.
function moveLens(control){
  if(tab!=='read'||!control)return;
  const key=control.dataset.look,box=control.closest('.lens-book');
  if(!box)return;
  const args=new URLSearchParams(location.hash.slice(1));
  if(key==='lens')for(const k of ['sheet','node','a','b','axis','from','to'])args.delete(k);
  if(key==='sheet')for(const field of ['from','to','a','b','axis','node']){
    const input=box.querySelector('select[data-look="'+field+'"]');
    if(input)args.set(field,input.value);
  }
  if(key==='swap'){
    args.set('from',box.querySelector('[data-look=to]').value);
    args.set('to',box.querySelector('[data-look=from]').value);
  }else args.set(key,control.value);
  const top=box.getBoundingClientRect().top;
  const parent=control.closest('.lens-exchange,.lens-rank');
  const pos=parent?box.querySelector('.lens-controls').getBoundingClientRect().top:0;
  history.pushState(null,'','#'+args);
  renderMain();
  const fresh=document.querySelector('.lens-book');
  if(parent&&pos<65)fresh.querySelector('.lens-controls')?.scrollIntoView({block:'start'});
  else window.scrollBy(0,fresh.getBoundingClientRect().top-top);
  if(control.tagName==='SELECT')Array.from(fresh.querySelectorAll('select')).find(e=>e.dataset.look===key)?.focus({preventScroll:true});
}
document.addEventListener('click',e=>moveLens(e.target.closest('button[data-look]')));
document.addEventListener('change',e=>moveLens(e.target.closest('select[data-look]')));
document.addEventListener('input',e=>{
  if(e.target.id!=='inside-object')return;
  const q=e.target.value.trim().toLowerCase(),s=space(current);
  const list=$('object-matches');
  if(!q||!s){list.innerHTML='';return;}
  const matches=s.refs.flatMap(({itemId,versionId})=>{
    const v=version(itemId,versionId),p=v.payload;
    const line=[v.title,...v.body.split('\n')].find(t=>t.toLowerCase().includes(q));
    const row=!line&&p?.type==='table'?p.rows.find(r=>String(r[0]).toLowerCase().includes(q)):null;
    if(!line&&!row)return [];
    return [readLink(s,itemId,`<strong>${h(v.title)}</strong><small>${h(short(row?row.join(' · '):line===v.title?v.body.split('\n')[0]:line,110))}</small>`)];
  });
  list.innerHTML=`<small>本空间匹配 ${matches.length} 条</small>`+matches.join('');
});
function guideShelf(){
  const list=state.spaces.filter(hasGuide);
  if(!list.length)return '';
  return `<section class="read-shelf" aria-label="从事物开始">${list.map(s=>{
    const {sections,here}=ConcrescoDomain.readingContext(state,s);
    return `<article>
      <div class="read-meta">从事物开始　/　${sections.length} 个视角</div>
      <h2>${readLink(s,'',h(s.name)+' ↗')}</h2>
      <p>${h(short(here.body.split('\n')[0],140))}</p>
      ${ObjectReading.digest(s,ConcrescoDomain.reviewIndex(state,s),true)}
      <div class="read-choices">${sections.map(p=>readLink(s,p.entryId||p.members[0],h(p.name),p.id)).join('')}</div>
    </article>`;
  }).join('')}</section>`;
}
function readSources(text,source,edition){
  const links=new Set();
  const prose=text.replace(/https?:\/\/[^\s<>"，。]+/gi,url=>{links.add(url);return ''})
    .split(/\n+/).map(t=>t.trim()).filter(Boolean);
  if(typeof source==='string'&&/^https?:\/\/[^\s]+$/i.test(source))links.add(source);
  const citations=[...links].map(url=>{
    try{
      const u=new URL(url);
      return `<a href="${h(u.href)}" title="${h(url)}" target="_blank" rel="noopener noreferrer">${h(u.hostname.replace(/^www\./,''))} · ${h(u.pathname.split('/').filter(Boolean).at(-1)||'原文')}${h(u.hash)} ↗</a>`;
    }catch{return '';}
  }).join('');
  return {body:prose.map(t=>`<p>${h(t)}</p>`).join(''),
    sources:citations?`<details class="read-sources"><summary>查阅来源 · ${edition?h(edition)+' · ':''}${links.size}</summary>${citations}</details>`:''};
}
function readComparison(s,c,year){
  const v=c.here,p=v.payload,prior=version(c.id,v.parent)?.payload;
  if(p?.type!=='boundary-model'||prior?.type!=='boundary-model')return '';
  // Refuse to label comparisons as revisions when boundaries or measurement change.
  const definition=q=>[q.unit,q.base,q.scope,q.predicate||'',q.metrics.map(m=>[m.id,m.label,m.compareSign]),q.entities.map(e=>[e.id,e.name,e.seriesCodes])];
  if(JSON.stringify(definition(p))!==JSON.stringify(definition(prior)))
    return '<p class="notice">两个版本的统计条件不同。请先核对边界、指标和单位，再比较结果。</p>';
  const before=ConcrescoModels.evaluateBoundary(prior),after=ConcrescoModels.evaluateBoundary(p);
  const pairs=after.byYear.map(row=>[before.byYear.find(r=>r.year===row.year),row]).filter(pair=>pair[0]);
  if(!pairs.length)return '';
  const changed=([a,b])=>JSON.stringify(a.flippedMetrics)!==JSON.stringify(b.flippedMetrics);
  const pair=pairs.find(([,r])=>String(r.year)===year)||pairs.find(changed)||pairs.at(-1);
  const labels=x=>x.flippedMetrics.join('、')||'无';
  const group=ids=>ids.map(id=>p.entities.find(e=>e.id===id)?.name).join('、');
  const num=n=>n==null?'—':(n>0?'+':'')+n.toLocaleString('zh-CN',{maximumFractionDigits:6});
  return `<section class="read-comparison">
    <div class="read-meta">同年对照　/　${h(p.unit)}</div>
    <h3>${pair[1].year} 年 · 改变范围后，哪些指标换了方向？</h3>
    <div class="read-years">${pairs.map(x=>readLink(s,c.id,h(x[1].year)+(changed(x)?' •':''),c.active.id,x===pair?'on':'',x[1].year)).join('')}</div>
    <small>• 两版发生翻转的指标不同</small>
    <p>A　${h(group(after.base))}<br>B　${h(group(after.scope))}</p>
    <div class="read-scroll"><table><thead><tr><th>版本</th>${after.compareMetrics.map(m=>`<th>${h(m.label)}　A → B</th>`).join('')}<th>方向翻转</th></tr></thead>
    <tbody>${pair.map((r,i)=>`<tr><th>${h((i?p:prior).edition||numberOf(c.id,i?v.id:v.parent))}</th>${after.compareMetrics.map((m,j)=>`<td class="${pair[0].flippedMetrics.includes(m.label)!==pair[1].flippedMetrics.includes(m.label)?'changed':''}">${h(num(r.a[j]))} → ${h(num(r.b[j]))}</td>`).join('')}<td>${h(labels(r))}</td></tr>`).join('')}</tbody></table></div>
    <p>按两个版本各自保存的条件计算。${changed(pair)?'翻转指标有变化，请核对引用这一年的判断。':'两版的翻转指标相同，数值仍可能变化。'}</p>
    ${readSources('',prior.source,prior.edition||numberOf(c.id,v.parent)).sources}
  </section>`;
}
// A part made of objects can be explored by following its actual directed relations.
function readNetwork(s,c,front){
  const candidate=a=>a.entryId && a.members.length>1 &&
    a.members.every(id=>item(id)?.kind==='object') &&
    state.relations.some(r=>r.from!==r.to&&a.members.includes(r.from)&&a.members.includes(r.to));
  const group=front?(c.here.composition?.views?.some(t=>t.mode==='path')?null:c.sections.find(candidate)):candidate(c.active)?c.active:null;
  if(!group)return '';
  const center=front?group.entryId:c.id;
  const name=id=>h(c.adopted.get(id).title);
  const edges=state.relations.filter(r=>r.from!==r.to&&group.members.includes(r.from)&&group.members.includes(r.to));
  const side=out=>{
    const adjacent=edges.filter(r=>out?r.from===center:r.to===center);
    return `<div class="read-side">${adjacent.map(r=>{
      const other=out?r.to:r.from, node=`<b>${name(other)}</b>`, action=`<span data-label="${h(r.type)}">${h(r.type)} ⟶</span>`;
      return readLink(s,other,out?action+node:node+action,group.id);
    }).join('')||'<small>暂未记录</small>'}</div>`;
  };
  return `<section class="read-network" aria-label="事物间的联系">
    <h3>${h(group.name)}</h3><small>${h(group.note)}</small>
    <div class="read-chain">${side(false)}${readLink(s,center,name(center),group.id,'read-center')}${side(true)}</div>
    <div class="read-nodes">${group.members.map(id=>readLink(s,id,name(id),group.id,id===center?'here':'')).join('')}</div>
  </section>`;
}

function readPage(){
  const s=space(current),pos=readPosition||{};
  const c=ConcrescoDomain.readingContext(state,s,pos.focus,pos.part);
  if(!c)return '<div class="notice">这里还没有可用的导读。<button data-act="home">查看工作区</button></div>';
  const {id,here:v,root,active,sections,paths,adopted}=c;
  const p=v.payload,front=id===root.entryId&&root===active;
  const local=(target,label,part='',cls='')=>readLink(s,target,h(label||adopted.get(target)?.title),part,cls);
  const targetLink=(target,ver,label)=>{
    if(adopted.get(target)?.id===ver&&sections.some(a=>a.members.includes(target)))return local(target,label);
    return `<button class="textlink" data-act="select" data-id="${h(target)}" data-ver="${h(ver)}">${h(label)}</button>`;
  };
  const ordered=a=>a.entryId?[a.entryId,...a.members.filter(m=>m!==a.entryId)]:a.members;
  const list=ordered(active),next=list[list.indexOf(id)+1];
  const children=sections.filter(a=>active.children.includes(a.id));
  const button=(act,label)=>`<button class="small" data-act="${act}" data-id="${h(id)}" data-ver="${h(v.id)}">${label}</button>`;
  const legacy=ConcrescoModels.parseLegacyMarker(v.body);
  const prose=legacy?.kind==='legacy-atlas'?v.body.split('\n').filter(t=>!t.startsWith('Concresco · #object=')).join('\n'):v.body;
  const {body,sources}=readSources(prose,p?.source,p?.edition);
  const idx=ConcrescoDomain.reviewIndex(state,s);
  const prior=v.replyTo;
  const map=`<nav class="read-map" aria-label="整体与局部">
    <div class="read-meta">全貌与局部</div>
    ${sections.map((a,i)=>`<div class="read-part ${a===active?'on':''}">
      ${readLink(s,a.entryId||a.members[0],`<span>${String(i+1).padStart(2,'0')}</span> ${h(a.name)}`,a.id)}
      ${a===active?`<div>${ordered(a).map(m=>local(m,'',a.id,m===id?'here':'')).join('')}</div>`:''}
    </div>`).join('')}
    <button class="textlink" data-act="struct-edit">编辑导读与结构</button>
  </nav>`;
  const tool=p?.type==='formula-model'?ConcrescoViews.renderFormulaWorkspace(id,v.id,p,state,s)
    :p?.type==='table'?tabMarkup(p,p.rows.length)
    :p?.type==='run'?ConcrescoViews.renderRunSnapshotCard(vxCtx(),item(id),v,s.id)
    :readComparison(s,c,pos.year);
  return `<div class="reader">
    <div class="read-top">${local('','⌂ '+s.name)}
      <input type="search" autocomplete="off" id="inside-object" aria-label="在这个对象里找" placeholder="找问题、概念、数据或原文">
      ${dialogueButton(s,id,v)}
      <button class="small" data-act="read-space" data-id="${h(s.id)}">结构与记录 ↗</button></div>
    <div id="object-matches" aria-live="polite"></div>
    ${pos.focus&&pos.focus!==id?'<p class="notice">原位置已移出导读，已回到起点。</p>':''}
    <details class="read-picker"><summary>换个视角 · ${h(active.name)}</summary>
      ${sections.map(a=>local(a.entryId||a.members[0],a.name,a.id)).join('')}
    </details>
    <div class="read-layout">
    <article class="read-body">
      <div class="read-meta">${h(active.name)}　 /　${h(klabel(item(id).kind))} · ${numberOf(id,v.id)}</div>
      <h1>${h(v.title)}</h1>
      ${paths.length>1?`<div class="read-choices">也在${paths.filter(a=>a!==active).map(a=>local(id,a.name,a.id)).join('')}</div>`:''}
      ${prior?`<aside class="read-reply">${targetLink(prior.itemId,prior.versionId,'← 回到原判断')}<blockquote>${h(prior.quote||version(prior.itemId,prior.versionId)?.title)}</blockquote></aside>`:''}
      ${c.responses.map(r=>{const rv=r.versions[0];return `<aside class="read-reply"><b>${h(rv.replyTo.stance)}</b> · ${targetLink(r.id,rv.id,rv.title)}<p>${h(short(rv.body.split('\n')[0],175))}</p></aside>`;}).join('')}
      ${front?'':ObjectReading.status(s,c,idx)}
      <div class="read-prose">${body}</div>
      ${ObjectReading.panels(s,c)}
      ${front?ObjectReading.status(s,c,idx)+ObjectReading.digest(s,idx):''}
      ${readNetwork(s,c,front)}
      ${tool||''}
      ${sources}
      ${legacy?.kind==='legacy-atlas'?`<details class="read-sources"><summary>旧版研究参数 · 保留原文</summary><code>${h(legacy.hash)}</code></details>`:''}
      ${front?`<div class="read-routes">${sections.filter(a=>a!==root).map(a=>readLink(s,a.entryId||a.members[0],`<b>${h(a.name)} ↗</b><span>${h(a.note)}</span>`,a.id)).join('')}</div>`:''}
      <div class="actions read-actions">
        ${v.journey?button('journey','查看发展脉络'):''}
        ${p&&['formula-model','constraint-flow','state-model','boundary-model','query-tool'].includes(p.type)?button('vx-open-model','进入模型推演'):''}
        ${!['run','table'].includes(p?.type)?button('compose-view','编排与复核'):''}
        ${button('vx-open-inquiry','划选与研究')+button('respond','写回应')+button('select','版本与提议')}
      </div>
      ${c.joins.length?`<div class="read-joins"><h3>沿联系继续</h3>${c.joins.map(j=>readLink(s,j.other,`<small>${j.out?'→':'←'} ${h(j.label)}</small><span>${h(adopted.get(j.other).title)}</span>`)).join('')}</div>`:''}
      <div class="read-next">${next?local(next,'接着读　'+adopted.get(next).title+' →',active.id):children.map(a=>local(a.entryId||a.members[0],'展开　'+a.name+' →',a.id)).join('')||local('','返回全貌 ↑')}</div>
    </article>${map}</div></div>`;
}


function vxCtx() {
  return {
    get state() { return state; },
    get current() { return current; },
    get tab() { return tab; },
    workspace, guideShelf, hasGuide, readYear:tab==='read'?readPosition?.year:null, kinds, stateLabels, klabel, space,
    render, renderMain, navigate, choose, modal, closeModal,
    field, selectField, submitFoot, createItem, event, save,
    persistRender, setWorkspaceState, toast,
    diffLines, journeyDiff, compare
  };
}
function renderHome() {
  const groups=groupedProposals(state.proposals.filter(p=>p.status==='open').reverse());
  const structures=state.spaces.reduce((n,s)=>n+pendingStructures(s),0);
  const total=structures+groups.reduce((n,g)=>n+g.length,0);
  const replies=state.items.filter(i=>i.versions[0].replyTo).reverse();
  const questions=state.items.filter(i=>i.kind==='question');
  const hasContent=state.items.length||state.spaces.length;
  return `<div class="eyebrow">Concresco &nbsp; / &nbsp; Workspace</div>
    <div class="toolbar home-title"><h1>工作区总览</h1><button data-act="search-all">搜索全部版本</button></div>
    <p class="desc">${state.spaces.length} 个空间　${state.items.length} 条记录　${total} 项待讨论</p>
    ${guideShelf()}
    ${globalThis.ConcrescoViews?ConcrescoViews.homeBanner(vxCtx()):''}
    ${journeyPreview()}
    ${resumeLink()}
    ${hasContent?'':`<section class="topic"><h2>从什么开始？</h2><p>先记下一个问题、一段观察或一个想法。以后再决定怎样组织它。</p><div class="actions"><button class="primary" data-act="new-item">写下第一条记录</button><button data-act="new-space">建立空间</button></div></section>`}
    ${total?`<section class="section"><div class="toolbar"><h2>待讨论 <span class="tag open">${total}</span></h2><button class="textlink" data-act="go-contributions" data-id="all">贡献与决定 →</button></div>
    ${groups.slice(0,3).map(topic).join('')}
    ${groups.length>3?`<button class="textlink" data-act="go-contributions" data-id="all">另有 ${groups.length-3} 组提议 →</button>`:''}
    ${structures?structureContributions(null,true):''}</section>`:''}
    ${replies.length?`<section class="section"><h2>最近回应</h2><div class="panel">${replies.slice(0,3).map(replyRow).join('')}</div></section>`:''}
    ${state.spaces.length?`<section class="section"><div class="toolbar"><h2>空间</h2><button class="textlink" data-act="new-space">＋ 新建空间</button></div>
    <div class="home-spaces">${state.spaces.map(s=>`<button data-act="nav" data-id="${h(s.id)}"><strong>${h(s.name)}</strong>
    <span class="excerpt">${h(s.description)}</span><span class="meta">${s.refs.length} 条记录${pending(s)?` · ${pending(s)} 项待讨论`:''}</span></button>`).join('')}</div></section>`:''}
    ${questions.length?`<section class="section"><h2>问题记录</h2>${cards(questions.slice(-4).reverse().map(i=>({itemId:i.id,versionId:i.versions[0].id})),'list')}</section>`:''}
    ${!total&&!state.spaces.length&&state.items.length?cards(getRefs().slice(-6).reverse(),'cards'):''}`;
}
function contextPanel() {
  return `<div class="eyebrow">Workspace &nbsp; / &nbsp; Activity</div><h2>近期变化</h2>
    ${state.events.slice(0,5).map(e=>`<div class="activity"><div class="meta">${h(e.author)} · ${fmt(e.at)}</div>${h(e.text)}
    ${space(e.spaceId)?`<button class="textlink" data-act="nav" data-id="${h(e.spaceId)}" title="${h(space(e.spaceId).name)}">进入所属空间 ↗</button>`:''}</div>`).join('')||'<p class="desc">还没有工作区活动。</p>'}
    <button class="textlink" data-act="all-history">查看全部历史 →</button>`;
}
function renderSidebar() {
  $('sidebar').innerHTML=`${readPosition&&tab!=='read'&&space(readPosition.id)?readLink(space(readPosition.id),readPosition.focus,'← 回到导读',readPosition.part,'read-back',readPosition.year):''}
    <button class="primary new" data-act="new-item">＋ 新起点</button>
    <button class="nav ${tab==='home'?'active':''}" data-act="home"><span class="navicon">◉</span>工作区总览</button>
    <button class="nav ${tab==='objects'?'active':''}" data-act="vx-go" data-id="objects"><span class="navicon">◎</span>事物与构造</button>
    <button class="nav ${tab==='inquiry'?'active':''}" data-act="vx-go" data-id="inquiry"><span class="navicon">◌</span>认识与论证</button>
    <button class="nav ${tab==='models'?'active':''}" data-act="vx-go" data-id="models"><span class="navicon">⌘</span>模型与推演</button>
    <button class="nav ${tab==='bridges'?'active':''}" data-act="vx-go" data-id="bridges"><span class="navicon">⇄</span>世界之间</button>
    <button class="nav ${tab==='journey'?'active':''}" data-act="journey"><span class="navicon">↳</span>发展脉络</button>
    <button class="nav ${current==='all'&&!['home','journey','objects','inquiry','models','bridges'].includes(tab)?'active':''}" data-act="nav" data-id="all"><span class="navicon">▦</span>全部记录 <span class="count">${state.items.length}</span></button>
    <div class="section-label">空间 / Spaces</div>
    ${state.spaces.map(s=>`<button class="nav ${current===s.id?'active':''}" data-act="nav" data-id="${h(s.id)}"><span class="navicon">◈</span><span>${h(s.name)}${pending(s)?`<small>${pending(s)} 项待讨论</small>`:''}</span><span class="count">${s.refs.length}</span></button>`).join('')}
    <button class="nav" data-act="new-space"><span class="navicon">＋</span>新建空间</button>`;
}


function repliesFor(id,ver) {
  return state.items.filter(i=>{
    const a=i.versions[0].replyTo;
    return a?.itemId===id && (ver===undefined||a.versionId===ver);
  }).reverse();
}
function replyButton(id,ver) {
  return `<button type="button" data-act="respond" data-id="${h(id)}" data-ver="${h(ver)}">写回应</button>`;
}
function replyRow(i) {
  const v=i.versions[0], a=v.replyTo, target=version(a.itemId,a.versionId);
  return `<div class="reply">
    <div class="meta"><strong>${h(v.author)}</strong> · ${h(a.stance)} · ${fmt(v.at)}</div>
    ${citationLink(i,numberOf(a.itemId,a.versionId)+' · '+short(target.title,60))}
    ${a.quote?`<blockquote>${h(short(a.quote,180))}</blockquote>`:''}
    <div class="reply-body">${h(short(v.body,280))}</div>
    ${originLink(i.id,v.id,'展开回应 ↗')}
  </div>`;
}
function replyContext(i,v) {
  const a=i.versions[0].replyTo;
  if(!a)return '';
  const target=version(a.itemId,a.versionId);
  return `<div class="notice"><strong>${h(a.stance)} · ${v!==i.versions[0]?'初始回应的出处':'回应原文'}</strong><br>
    ${citationLink(i,numberOf(a.itemId,a.versionId)+' · '+target.title)}
    ${a.quote?`<blockquote>${h(a.quote)}</blockquote>`:a.stepId?'':'（整版）'}</div>`;
}
function thread(id,ver,showOthers=false) {
  const replies=repliesFor(id,ver);
  const others=showOthers?repliesFor(id).filter(i=>i.versions[0].replyTo.versionId!==ver):[];
  return (replies.length?`<section class="thread"><h3>对 ${numberOf(id,ver)} 的回应 · ${replies.length}</h3>${replies.map(replyRow).join('')}</section>`:'')+
    (others.length?`<details class="thread"><summary>其他版本的回应 · ${others.length}</summary>
      <p class="subtitle">这些回应只针对原来引用的版本。</p>${others.map(replyRow).join('')}</details>`:'');
}

// Keep the form open across concurrent edits. A retry is always an explicit user decision.
async function saveDiscussion(next) {
  validate(next);
  if(!workspace.enabled) {
    state=next;
    await save();
    return;
  }
  if(workspace.busy)throw Error('正在保存。');
  workspace.busy=true;
  workspaceStatus();
  try {
    state=await workspace.save(next);
    newerRevision=false;
  }catch(e){
    if(e.status===409){
      setWorkspaceState(await workspace.read());
      throw Error('工作区已更新，已重新读取。草稿已保留，请核对后再保存。');
    }
    throw Error(e.status===403?'当前身份没有工作区编辑权限。请先复制保留草稿。':e.message);
  }finally{
    workspace.busy=false;
    workspaceStatus();
  }
}
function composeCandidate(p,q) {
  const s=space(p.spaceId), i=item(p.itemId);
  const base=version(i.id,ref(s,i.id)?.versionId);
  if(!base||base.payload)return;
  const sources=[p,q].map(a=>version(i.id,a.next));
  const sourceNames=sources.map(v=>`${numberOf(i.id,v.id)} ${v.title}`).join('、');
  modal('提出另一份方案',`<p class="meta">${h(s.name)}</p>
    <p>从当前采用的 ${numberOf(i.id,base.id)} 起草。提交后新增一份候选，保留两份原方案。</p>
    <div class="diff-grid">${sources.map(v=>`<details class="reference-copy" ${matchMedia('(min-width:801px)').matches?'open':''}>
      <summary>${h(v.author)} · ${numberOf(i.id,v.id)} · ${h(v.title)}</summary>
      <div class="bodytext">${h(v.body)}</div>${thread(i.id,v.id)}</details>`).join('')}</div>
    ${field('标题','title',base.title,'input','required maxlength="160"')}
    ${field('新内容','body',base.body,'textarea','maxlength="50000" style="min-height:170px"')}
    ${field('为什么提出这一改变？','reason',short('对照 '+sourceNames,600)+'\n','textarea','maxlength="3000"')}`,
    submitFoot('提交提议'),async form=>{
      const title=trim(form.get('title')),body=String(form.get('body')),reason=trim(form.get('reason'));
      if(!title)throw Error('请输入标题。');
      if(title===base.title&&body===base.body)throw Error('请对基线内容作出修改。');
      if(ref(space(s.id),i.id)?.versionId!==base.id)throw Error('该空间已更换基线。请先复制草稿，再从新版本起草。');
      const next=structuredClone(state), at=now(), author=state.author;
      const id=uid(), candidate=uid();
      next.items.find(a=>a.id===i.id).versions.push({id:candidate,parent:base.id,title,body,author,at,note:reason});
      next.proposals.push({id,spaceId:s.id,itemId:i.id,base:base.id,next:candidate,reason,citations:sources.map(v=>({versionId:v.id,stance:'对照参考'})),status:'open',author,at});
      next.events.unshift({id:uid(),spaceId:s.id,at,author,text:`提出对「${base.title}」的修改「${title}」`});
      await saveDiscussion(next);
      closeModal();
      render();
      compare(id);
    });
  watchDraft();
  $('dialog').returnToDiscussion=()=>parallel(p.id,q.id);
}
function respond(id,ver,back,step) {
  const target=version(id,ver);
  if(!target)return;
  const raw=step?'':target.body.replace(/\r\n?/g,'\n');
  const stances=['回应','支持','质疑','补充','反例','证据','替代方案'];
  modal('写回应',`<h3>${h(target.title)} · ${numberOf(id,ver)}</h3>
    <p class="meta">${h(target.author)} · ${fmt(target.at)}</p>
    ${raw?`<label for="original">可在原文里选中一句，自动引用</label>
      <textarea id="original" readonly></textarea>
      <div class="actions"><button type="button" id="quoteSelection" class="small">引用选中文字</button>
      <button type="button" id="resetQuote" class="small flat">回应整版</button></div>`:''}
    <div id="quoted" class="notice" aria-live="polite">${step?`回应转折「${h(step.title)}」<br>${h(step.insight)}<br>${h(step.after)}`:"将回应这个版本的全部内容。"}</div>
    ${selectField('回应方式','stance',stances.map(s=>[s,s]),'回应')}
    ${field('你的回应','body','','textarea','required maxlength="50000" placeholder="你的判断、理由、证据或还想弄清的问题…"')}
    <p class="subtitle">保存为工作区内的独立研究记录。所有有读取权限的参与者都能看到。不会改变采用版本。</p>`,
    submitFoot('保存回应'),async form=>{
      const body=trim(form.get('body'));
      if(quoteError)throw Error('请重新选中原文，或明确选择「回应整版」。');
      if(!body)throw Error('请写下你的回应。');
      const stance=String(form.get('stance'));
      const replyTo={itemId:id,versionId:ver,stance,...anchor};
      const next=structuredClone(state);
      const recordId=uid(), versionId=uid(), title=short(`${stance} · ${target.title}`,150);
      next.items.push({id:recordId,kind:'research',versions:[{
        id:versionId,parent:null,title,body,replyTo,author:state.author,at:now()
      }]});
      next.events.unshift({id:uid(),spaceId:null,at:now(),author:state.author,text:`${stance}「${target.title}」${numberOf(id,ver)}`});
      await saveDiscussion(next);
      closeModal();
      render();
      if(back)back();
      else choose(id,ver);
      toast(storageOK?'回应已保存，采用版本未改变。':'未持久保存 · 请导出');
    });
  watchDraft();
  let anchor=step?{stepId:step.id}:{}, quoteError=false;
  $('dialog').returnToDiscussion=back;
  if(raw){
    const source=$('original');
    source.value=raw;
    source.setSelectionRange(0,0);
    source.scrollTop=0;
    source.onselect=()=>{
      if(source.selectionEnd>source.selectionStart)$('quoteSelection').click();
    };
    source.onkeydown=e=>{
      if(!e.shiftKey||!['ArrowLeft','ArrowRight','End','Home'].includes(e.key))return;
      e.preventDefault();
      const start=source.selectionStart,end=source.selectionEnd;
      if(e.key==='Home')source.setSelectionRange(0,end);
      if(e.key==='End')source.setSelectionRange(start,raw.length);
      if(e.key==='ArrowRight')source.setSelectionRange(start,end+(raw.codePointAt(end)>65535?2:1));
      if(e.key==='ArrowLeft')source.setSelectionRange(Math.max(0,start-(start>=2&&raw.codePointAt(start-2)>65535?2:1)),end);
    };
    $('quoteSelection').onclick=()=>{
      const start=source.selectionStart,quote=raw.slice(start,source.selectionEnd);
      if(!quote.trim()){
        quoteError=true;
        $('quoted').textContent='未选中原文。请重新选择或点击「回应整版」。';
        source.focus();return;
      }
      quoteError=false;
      anchor={start,quote};
      $('quoted').textContent='引用原文　'+quote;
      $('modalError').textContent='';
    };
    $('resetQuote').onclick=()=>{
      anchor={};quoteError=false;source.setSelectionRange(0,0);
      $('quoted').textContent='将回应这个版本的全部内容。';
      $('modalError').textContent='';
    };
  }
}

function discussionLinks(p) {
  const links=(p.citations||[]).map(c=>{
    const source=version(p.itemId,c.versionId);
    return `<div class="notice">${h(c.stance)} · ${originLink(p.itemId,c.versionId,numberOf(p.itemId,c.versionId)+' '+source.title)}
      ${c.quote?`<blockquote>${h(c.quote)}</blockquote>`:''}</div>`;
  });
  for(const other of state.proposals){
    if(other.kind==='bundle'||other.itemId!==p.itemId||!other.citations?.some(c=>c.versionId===p.next))continue;
    links.push(`<button type="button" class="textlink" data-act="compare" data-id="${h(other.id)}">后续提议 · ${h(other.author)} · ${h(version(p.itemId,other.next).title)} ↗</button>`);
  }
  return links.length?`<div class="discussion-links">${links.join('')}</div>`:'';
}
function relatedDiscussions(s){
  if(!s)return '';
  const ids=new Set(s.refs.map(r=>r.itemId));
  const other=state.proposals.filter(p=>p.kind!=='bundle'&&p.status==='open'&&p.spaceId!==s.id&&ids.has(p.itemId));
  if(!other.length)return '';
  return `<section class="section"><h2>共享记录在其他空间的讨论</h2>
    ${groupedProposals(other).map(group=>{
      const [p]=group;
      return `<div class="notice">${h(space(p.spaceId).name)} · ${group.length} 项待讨论<br>
        <button class="textlink" data-act="${group.length>1?'parallel':'compare'}" data-id="${h(p.id)}">${h(version(p.itemId,p.base).title)} · ${group.length>1?'对照方案':'查看提议'} ↗</button></div>`;
    }).join('')}</section>`;
}
function parallel(id,otherId) {
  const p=state.proposals.find(a=>a.id===id);
  if(!p)return;
  const group=state.proposals.filter(a=>a.itemId===p.itemId&&a.spaceId===p.spaceId&&a.base===p.base);
  const q=group.find(a=>a.id===otherId&&a!==p)||group.find(a=>a!==p&&a.status==='open')||group.find(a=>a!==p);
  if(!q)return;
  bookmark({proposal:p.id,peer:q.id});
  const base=version(p.itemId,p.base);
  function column(a,b,left){
    const v=version(a.itemId,a.next);
    return `<section class="candidate">
      ${group.length>2?`<select aria-label="${left?'左':'右'}侧方案" data-peer="${h(b.id)}" data-side="${left?'left':'right'}">
      ${group.filter(c=>c!==b).map(c=>`<option value="${h(c.id)}" ${a===c?'selected':''}>${numberOf(c.itemId,c.next)} · ${h(c.author)} · ${h(version(c.itemId,c.next).title)}</option>`).join('')}</select>`:''}
      <div class="meta">${h(a.author)} · ${numberOf(a.itemId,a.next)} · ${h(stateLabels[a.status])}</div>
      <h3>${h(v.title)}</h3>
      ${a.reason?`<div class="why">${h(a.reason)}</div>`:''}
      <div class="bodytext">${h(v.payload?diffContent(v):v.body)}</div>
      ${v.journey?journeyButton(a.itemId,v.id):''}
      <div class="actions">${replyButton(a.itemId,a.next)}<button type="button" data-act="compare" data-id="${h(a.id)}">与基线比较</button></div>
      ${discussionLinks(a)}${thread(a.itemId,a.next)}
    </section>`;
  }
  modal('并排对照',`<div class="meta">${h(space(p.spaceId).name)}</div>
    <details class="shared-base"><summary>共同基线 · ${numberOf(p.itemId,p.base)}　${h(base.title)}</summary>
    <div class="bodytext">${h(base.payload?diffContent(base):base.body)}${base.journey?journeyButton(p.itemId,base.id):''}</div></details>
    <div class="diff-grid">${column(p,q,true)}${column(q,p,false)}</div>`,
    `<button type="button" data-act="close-modal">关闭</button>
    ${ref(space(p.spaceId),p.itemId)&&!currentV(p.itemId,space(p.spaceId)).payload&&!currentV(p.itemId,space(p.spaceId)).journey&&![p,q].some(a=>version(a.itemId,a.next).payload||version(a.itemId,a.next).journey)
      ?'<button type="button" class="primary" id="compose">提出另一份方案</button>':''}`);
  if($('compose'))$('compose').onclick=()=>composeCandidate(p,q);
  $('dialog').returnToDiscussion=()=>parallel(p.id,q.id);
  for(const select of $('dialog').querySelectorAll('[data-peer]')){
    select.onchange=()=>select.dataset.side==='left'?parallel(select.value,q.id):parallel(p.id,select.value);
  }
}

function cards(refs,view) {
  const query=trim(filter).toLowerCase();
  const globalSearch=query && current==='all';
  const results=[];
  for(const r of refs) {
    const i=item(r.itemId);
    const versions=globalSearch?i.versions.slice().reverse():[version(i.id,r.versionId)];
    for(const v of versions){
      const proposals=state.proposals.filter(p=>p.kind!=='bundle'&&p.itemId===i.id && p.next===v.id);
      const fields=[v.title,v.body,v.author,v.note,v.replyTo?.quote,v.replyTo?.stance,v.journey&&journeyDiff(v),klabel(i.kind),...proposals.map(p=>p.reason)];
      const match=query&&fields.find(text=>typeof text==='string'&&text.toLowerCase().includes(query));
      if(query&&!match)continue;
      const start=match?Math.max(0,match.toLowerCase().indexOf(query)-28):0;
      const excerpt=match? (start?'…':'')+match.slice(start) : v.body;
      const m=members(i.id);
      const status=proposals.map(p=>`${space(p.spaceId).name} · ${stateLabels[p.status]}`).join(' / ');
      const exact=m.filter(s=>ref(s,i.id).versionId===v.id).length;
      results.push(`<button class="record ${selected===i.id&&selectedVersion===v.id?'selected':''}" data-act="select" data-id="${h(i.id)}" data-ver="${h(v.id)}">
        <div class="card-top">${kindHTML(i.kind)}<span class="meta">${h(v.author)}</span></div>
        <div class="card-title">${h(v.title)}</div><div class="excerpt">${h(excerpt||'暂无正文')}</div>
        ${globalSearch&&status?`<div class="meta">${h(status)}</div>`:''}
        <div class="card-foot"><span>${numberOf(i.id,v.id)} · ${exact?exact+' 个空间采用':m.length?'未采用':'独立记录'}</span><span>查看 ↗</span></div></button>`);
    }
  }
  const visible=results.slice(0,120);
  if(!results.length)return `<div class="empty">${query?'没有匹配的记录。':'这里还没有记录。可以直接创建起点，也可以引用已经存在的记录。'}</div>`;
  return (globalSearch?`<p class="subtitle">找到 ${results.length} 个匹配版本，包含未采用的候选${results.length>120?'（展示前 120 条）':''}。</p>`:results.length>120?`<p class="subtitle">共 ${results.length} 条记录，展示前 120 条；可输入关键词缩小范围。</p>`:'')+
    `<div class="${view==='list'?'listcards':'card-grid'}">${visible.join('')}</div>`;
}
function proposalLinks(i,v) {
  const ps=state.proposals.filter(p=>p.kind!=='bundle'&&p.itemId===i.id&&(p.base===v.id||p.next===v.id));
  return ps.length?`<div class="detail-section"><h3>相关提议 · ${ps.length}</h3>${ps.map(p=>
    `<div class="linkrow"><button class="flat small" data-act="compare" data-id="${h(p.id)}">
      ${h(p.author)} · ${numberOf(i.id,p.next)} · ${h(space(p.spaceId).name)} ↗</button>
      <span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span></div>`).join('')}</div>`:'';
}
function followCitation(responseId) {
  const a=first(responseId).replyTo;
  closeModal();
  if(a.stepId)return openJourney(a.itemId,a.versionId,a.stepId);
  choose(a.itemId,a.versionId);
  if(!a.quote)return;
  const raw=version(a.itemId,a.versionId).body.replace(/\r\n?/g,'\n');
  const body=$('detail').querySelector('.bodytext');
  body.innerHTML=h(raw.slice(0,a.start))+'<mark>'+h(a.quote)+'</mark>'+h(raw.slice(a.start+a.quote.length));
  const mark=body.querySelector('mark');
  $('detail').scrollTop+=mark.getBoundingClientRect().top-$('detail').getBoundingClientRect().top-170;
}
function citationLink(i,label) {
  const a=first(i.id).replyTo;
  if(a.stepId)label+=' › '+version(a.itemId,a.versionId).journey.steps.find(s=>s.id===a.stepId).title;
  return `<button type="button" class="textlink" data-act="citation" data-id="${h(i.id)}">${h(label)} ↗</button>`;
}
function graph(refs){const ns=refs.filter(r=>item(r.itemId)&&(!filter||`${title(r.itemId)} ${currentV(r.itemId)?.body}`.toLowerCase().includes(filter.toLowerCase())));if(!ns.length)return '<div class="empty">暂无可呈现的记录。</div>';const nodes=ns.slice(0,60);const W=680,H=Math.max(290,Math.ceil(nodes.length/3)*100+35),cols=Math.min(3,nodes.length);const pos=new Map(nodes.map((r,i)=>[r.itemId,{x:(i%cols+.5)*W/cols,y:52+Math.floor(i/cols)*100}]));const edges=state.relations.filter(r=>pos.has(r.from)&&pos.has(r.to));return `<div class="network"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="当前空间的记录关系"><defs><marker id="arr" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#81998a"/></marker></defs>${edges.map(r=>{const a=pos.get(r.from),b=pos.get(r.to),dx=b.x-a.x,dy=b.y-a.y,d=Math.max(Math.abs(dx)/91,Math.abs(dy)/28,1),sx=a.x+dx/d,sy=a.y+dy/d,ex=b.x-dx/d,ey=b.y-dy/d;return `<path d="M${sx} ${sy} L${ex} ${ey}" stroke="#9aaa9e" stroke-width="1.3" fill="none" marker-end="url(#arr)"/>`}).join('')}${nodes.map(r=>{const p=pos.get(r.itemId),i=item(r.itemId),v=version(r.itemId,r.versionId);return `<g class="node" tabindex="0" role="button" aria-label="${h(v.title)}" data-act="select" data-id="${h(i.id)}" data-ver="${h(v.id)}"><rect x="${p.x-90}" y="${p.y-26}" width="180" height="52" rx="9" fill="${selected===i.id?'#e6eee8':'#f8faf7'}" stroke="${selected===i.id?'#71947e':'#d7e1d8'}"/><text x="${p.x}" y="${p.y-6}" font-size="10" fill="#64806b" text-anchor="middle">${h(klabel(i.kind))}</text><text x="${p.x}" y="${p.y+12}" font-size="12" font-weight="600" fill="#273c2e" text-anchor="middle">${h(short(v.title,13))}</text></g>`}).join('')}</svg></div><div class="statusbar">${edges.length} 条显式关系 · 图中最多呈现 60 条记录。线不代表工作顺序。</div><div class="rel-list">${edges.map(r=>`<div class="rel"><button class="flat small" data-act="select" data-id="${h(r.from)}">${h(title(r.from))}</button><span class="tag">${h(r.type)} →</span><button class="flat small" data-act="select" data-id="${h(r.to)}">${h(title(r.to))}</button></div>`).join('')||'<div class="subtitle">当前没有内部关系，可在记录详情中添加。</div>'}</div>`}
function simulation(){if(!ref(space(current),'econ-model'))return '<div class="empty">这个空间没有可用的演示模型。</div>';return `<div class="simulation"><div class="eyebrow">可交互工具 · 演示</div><h2>简单支出乘数</h2><p class="desc">ΔY = ΔG / (1 − c)。仅为简化教学模型，并非现实预测。</p><div class="sim-fields"><div class="field"><label for="mpc">边际消费倾向 c <span id="mpcLabel">${state.sim.mpc.toFixed(2)}</span></label><input id="mpc" type="range" min="0" max=".95" step=".05" value="${state.sim.mpc}"></div><div class="field"><label for="spend">额外支出 ΔG <span id="spendLabel">${state.sim.spend}</span> 单位</label><input id="spend" type="range" min="0" max="100" step="1" value="${state.sim.spend}"></div></div><div class="sim-stat"><div><span class="subtitle">模型推算的产出变化</span><div class="sim-num" id="simResult">—</div></div><span class="subtitle" id="multiplier"></span></div><svg class="sim-chart" viewBox="0 0 500 154" role="img" aria-label="额外支出与产出变化比较"><text x="8" y="34" fill="#657368" font-size="12">支出变化</text><rect x="100" y="17" width="360" height="25" rx="4" fill="#edf1ed"/><rect id="barG" x="100" y="17" width="0" height="25" rx="4" fill="#a2b6a7"/><text x="8" y="87" fill="#657368" font-size="12">产出变化</text><rect x="100" y="70" width="360" height="25" rx="4" fill="#edf1ed"/><rect id="barY" x="100" y="70" width="0" height="25" rx="4" fill="#315e4b"/><text x="100" y="125" font-size="11" fill="#68746c">相对比例（随参数变化重新缩放）</text></svg><button class="primary" data-act="save-sim">将本次结果保存为研究记录</button><div class="notice">模型假设：价格固定、存在闲置产能、无税收、无进口、无利率反应。计算结果不是现实观测。此工具为原型内置示例，并非通用代码运行器。</div></div>`}
function updateSim(){if(!$('simResult'))return;let {mpc,spend}=state.sim,y=spend/(1-mpc);$('mpcLabel').textContent=mpc.toFixed(2);$('spendLabel').textContent=spend;$('simResult').textContent=y.toFixed(2)+' 单位';$('multiplier').textContent='乘数 '+(1/(1-mpc)).toFixed(2);const max=Math.max(y,spend,1);$('barG').setAttribute('width',360*spend/max);$('barY').setAttribute('width',360*y/max)}
function events(){const ev=state.events.filter(e=>current==='all'||e.spaceId===current||e.spaceId===null);const shown=ev.slice(0,200);return ev.length?`${ev.length>200?`<p class="subtitle">共 ${ev.length} 条历史记录，展示最近 200 条。</p>`:''}<div class="panel">${shown.map(e=>`<div class="event"><time>${fmt(e.at)}</time><div><strong>${h(e.author)}</strong><br>${h(e.text)}</div></div>`).join('')}</div>`:'<div class="empty">暂无历史记录。</div>'}
function renderMain(){renderMainContent();
 if(['home','objects','inquiry'].includes(tab)){
  const us=state.spaces.find(isUsEconomySpace)
  if(us){
   const link=document.createElement('a')
   link.href='#read='+encodeURIComponent(us.id)+'&atlas=0'
   link.textContent='美国经济 · 全国导读 →'
   $('main').prepend(link)
  }
 }
 if($("main").querySelector(".econ-reader"))return;const s=space(current);if(s&&["read","overview","objects","structure"].includes(tab)){const panel=systemLens(s,tab==="read"?readPosition?.focus:null);if(panel)$("main").prepend(panel)}} function renderMainContent(){
 document.querySelector('.layout').classList.toggle('is-reading',tab==='read');

 const econSpace=space(current)
 if(tab==='read'&&isUsEconomySpace(econSpace)){
   const args=new URLSearchParams(location.hash.slice(1))
   if(!['classic','focus','part','chart','year'].some(k=>args.get(k))){
     $('main').replaceChildren(economicReader(econSpace))
     return
   }
   $('main').innerHTML=readPage()
   const entry=document.createElement('a')
   entry.href='#read='+encodeURIComponent(current)+'&atlas=0'
   entry.textContent='← 美国经济 · 全国导读'
   $('main').prepend(entry)
   return
 }
 if(tab==='read'){$('main').innerHTML=readPage();return}
 if(tab==='journey'){$('main').innerHTML=renderJourney();return}if(tab==='home'){$('main').innerHTML=renderHome();return}if(tab==='objects'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderObjects(vxCtx());return}if(tab==='inquiry'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderInquiry(vxCtx());return}if(tab==='models'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderModels(vxCtx());return}if(tab==='bridges'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderBridges(vxCtx());return}const s=space(current),all=current==='all'||!s,rs=getRefs(),view=s?.view||'cards',pnum=state.proposals.filter(p=>p.status==='open'&&(all||p.spaceId===current)).length+(all?state.spaces.reduce((n,x)=>n+pendingStructures(x),0):pendingStructures(s));let html=`<div class="eyebrow">${all?'ALL RECORDS':'OBJECT SPACE'} · CONCRESCO</div><div class="spacehead"><div><h1>${all?'全部记录':h(s.name)}</h1><p class="desc">${all?'默认展示初版。搜索会查找所有版本的标题、正文、作者、提议理由、发展脉络和回应引文。':h(s.description||'一个可以继续形成、组织和发展的空间。')}</p></div><div class="actions">${all?'':`${hasGuide(s)?readLink(s,'','回到导读'):''}<button class="small" data-act="link-item">引用记录</button><button class="small" data-act="edit-space">编辑空间</button>`}<button class="primary" data-act="new-item">＋ 创建记录</button><button data-act="new-table">＋ 数据表</button></div></div><div class="tabs" role="tablist">${[...(!all?[['structure','结构']]:[]),['overview','记录'],['research','研究'],['contributions','贡献'+(pnum?' · '+pnum:'')],['history','历史']].map(([id,label])=>`<button class="tab ${tab===id?'active':''}" role="tab" aria-selected="${tab===id}" data-act="tab" data-id="${id}">${label}</button>`).join('')}</div>`;
 if(tab==='structure'&&!all)html+=structureView(s);
 else if(tab==='overview'||tab==='research'){const list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;html+=`<div class="toolbar"><h2>${tab==='research'?'研究与探索':all?'记录':'空间中的记录'} <span class="muted" style="font-size:12px;font-weight:400">${list.length}</span></h2><input type="search" id="search" class="search-input" placeholder="搜索记录…" aria-label="搜索记录" value="${h(filter)}">${!all&&tab==='overview'?`<div class="seg" aria-label="视图选择">${[['cards','卡片'],['list','脉络'],['network','关系'],...(ref(s,'econ-model')?[['simulation','模拟']]:[])].map(([id,label])=>`<button data-act="view" data-id="${id}" class="${view===id?'active':''}">${label}</button>`).join('')}</div>`:''}</div><div id="recordArea">${tab==='overview'&&view==='network'?graph(list):tab==='overview'&&view==='simulation'?simulation():cards(list,view)}</div>`;if(tab==='overview'&&all){const un=state.items.filter(i=>!members(i.id).length).length;html+=`<div class="notice">${un} 条记录目前独立存在。可选中任意记录，从它形成一个新空间，或引用到已有空间。</div>`}}
 else if(tab==='contributions')html+=`<div class="toolbar"><h2>贡献与演化</h2><span class="subtitle">记录版本与空间结构分别采用</span></div>${structureContributions(all?null:s)}${proposals()}${relatedDiscussions(s)}`;
 else html+=`<div class="toolbar"><h2>变化历史</h2><span class="subtitle">本地记录 · 不代表外部现实变化</span></div>${events()}`;
 html+=`<footer>Concresco · ${workspace.enabled?'文件工作区':'单文件模式 · 浏览器本地数据'}</footer>`;$('main').innerHTML=html;updateSim();}
function renderDetail(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);$('detail').classList.toggle('open',detailOpen&&!!i);$('overlay').classList.toggle('show',detailOpen&&!!i);if(!i||!v){$('detail').innerHTML=tab==='journey'?overviewOfSteps():contextPanel();return}const active=ref(space(current),i.id);const ms=members(i.id),rel=state.relations.filter(r=>r.from===i.id||r.to===i.id);$('detail').innerHTML=`<div class="detail-top"><span class="eyebrow" style="margin:0">RECORD DETAIL</span><button class="flat small" data-act="close-detail" aria-label="关闭详情">✕</button></div>${kindHTML(i.kind)}<h2 class="title">${h(v.title)}</h2><div class="meta">v${i.versions.indexOf(v)+1} · ${h(v.author)} · ${fmt(v.at)}${active?.versionId===v.id?' · 当前采用':''}</div><div class="bodytext">${h(v.body||'暂无正文')}</div>${v.payload?.type==='table'?tableDetail(i,v):(globalThis.ConcrescoViews?ConcrescoViews.renderDetailPayloadSummary(vxCtx(),i,v):'')}${journeyLinks(i,v)}${replyContext(i,v)}<div class="actions">${dialogueButton(space(current),i.id,v)}${replyButton(i.id,v.id)}<button class="primary" data-act="${active&&active.versionId===v.id?'propose':'revise'}">${active&&active.versionId===v.id?'提出修改':'创建分支版本'}</button><button data-act="space-from-item">形成新空间</button><button data-act="link-to-space">引用到空间</button></div>${thread(i.id,v.id,true)}${state.proposals.filter(p=>p.kind!=='bundle'&&p.itemId===i.id&&p.next===v.id).map(discussionLinks).join('')}${proposalLinks(i,v)}<div class="detail-section"><h3>所属空间 · ${ms.length}</h3>${ms.length?ms.map(s=>`<div class="linkrow"><button class="flat small" data-act="follow-space" data-id="${h(s.id)}">◈ ${h(s.name)}</button><span class="tag">采用 v${i.versions.indexOf(version(i.id,ref(s,i.id).versionId))+1}</span></div>`).join(''):'<p class="subtitle">目前是一条独立记录。</p>'}${active?'<button class="flat small danger" data-act="unlink">移出当前空间（不删除记录）</button>':''}${active?`<div class="subtitle" style="margin-top:8px">当前结构位置：${h(structureHead(space(current)).parts.filter(p=>p.members.includes(i.id)).map(p=>p.name).join('、')||'尚未编入部分')}</div>`:''}</div><div class="detail-section"><h3>关系 · ${rel.length}</h3>${rel.map(r=>{const out=r.from===i.id,other=out?r.to:r.from;return `<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(other)}">${out?'→':'←'} ${h(title(other))}</button><span class="tag">${h(r.type)}</span></div>`}).join('')||'<p class="subtitle">尚未建立关系。</p>'}<button class="small" data-act="new-relation">＋ 建立关系</button></div><div class="detail-section"><h3>版本 · ${i.versions.length}</h3>${i.versions.slice().reverse().map(a=>`<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(i.id)}" data-ver="${h(a.id)}">v${i.versions.indexOf(a)+1} ${h(short(a.title,17))}</button>${a.id===v.id?'<span class="tag">正在查看</span>':a.id===active?.versionId?'<span class="tag">已采用</span>':''}</div>`).join('')}<div class="meta">记录 ID：${h(i.id)}</div></div>`}
let checkedLanding;
function render(){
 if(!checkedLanding&&state.spaces.length){
  checkedLanding=true
  const us=state.spaces.find(isUsEconomySpace)
  if(us&&!location.hash&&tab==='home'&&workspace.enabled){
   history.replaceState(history.state,'','#read='+encodeURIComponent(us.id)+'&atlas=0')
   applyInitialHash()
  }
 }
 renderSidebar();renderMain();renderDetail();workspaceStatus()}
function modal(title,content,foot='',submit){const d=$('dialog');d.returnToDiscussion=null;d.hasChanges=null;d.scrollTop=0;d.classList.toggle('wide',['并排对照','贡献比较','复合提案包','提出另一份方案'].includes(title));d.innerHTML=`<form id="modalForm"><div class="modal-head"><h2 id="modalTitle">${h(title)}</h2><button type="button" class="flat" data-act="close-modal" aria-label="关闭">✕</button></div><div class="modal-content">${content}<div id="modalError" role="alert" style="color:#9b443b;font-size:13px"></div></div><div class="modal-foot">${foot||'<button type="button" data-act="close-modal">关闭</button>'}</div></form>`;if(!d.open)d.showModal();let submitting=false;$('modalForm').onsubmit=async e=>{e.preventDefault();if(!submit||submitting)return;submitting=true;const submitBtn=e.target.querySelector('button[type="submit"]');if(submitBtn)submitBtn.disabled=true;try{await submit(new FormData(e.target))}catch(err){const error=$('modalError');if(error)error.textContent=err.message||'操作失败'}finally{submitting=false;if(submitBtn?.isConnected)submitBtn.disabled=false}};}
function closeModal(){if($('dialog').open)$('dialog').close()}
const field=(label,name,value='',type='input',extra='')=>`<div class="field"><label for="f-${h(name)}">${h(label)}</label>${type==='textarea'?`<textarea id="f-${h(name)}" name="${h(name)}" ${extra}>${h(value)}</textarea>`:`<input id="f-${h(name)}" name="${h(name)}" value="${h(value)}" ${extra}>`}</div>`;
const selectField=(label,name,options,chosen='',extra='')=>`<div class="field"><label for="f-${h(name)}">${h(label)}</label><select id="f-${h(name)}" name="${h(name)}" ${extra}>${options.map(([id,label])=>`<option value="${h(id)}" ${id===chosen?'selected':''}>${h(label)}</option>`).join('')}</select></div>`;
const submitFoot=label=>`<button type="button" data-act="close-modal">取消</button><button class="primary" type="submit">${h(label)}</button>`;
function createItem({kind,title,body,spaceId,author,payload}){const id=uid(),v=uid();state.items.push({id,kind,versions:[{id:v,parent:null,title,body,author,at:now(),...(payload?{payload}: {})}]});if(spaceId)space(spaceId).refs.push({itemId:id,versionId:v});event(`创建${klabel(kind)}「${title}」${spaceId?'并纳入空间':'（独立记录）'}`,spaceId||null);return{id,v}}
function newItem(){modal('创建新起点',`<p class="desc">可以从任何性质的记录开始。不需要先定义对象或目标。</p>${selectField('性质','kind',Object.entries(kinds).filter(([k])=>k!=='dataset').map(([k,a])=>[k,a[0]]),'question')}${field('标题','title','','input','required maxlength="160"')}${field('内容','body','','textarea','maxlength="50000" placeholder="观察、问题、想法、材料说明……"')}${selectField('初始所在空间','space',[['','暂不加入空间'],...state.spaces.map(s=>[s.id,s.name])],space(current)?.id||'')}`,submitFoot('创建记录'),f=>{const title=trim(f.get('title'));if(!title)throw Error('请输入标题。');const sp=String(f.get('space'));const r=createItem({kind:String(f.get('kind')),title,body:trim(f.get('body')),spaceId:sp,author:state.author});closeModal();current=sp||'all';tab='overview';filter='';selected=r.id;selectedVersion=r.v;detailOpen=true;persistRender('新起点已创建。')})}
function newSpace(from=false){const i=from?item(selected):null,v=from?(version(selected,selectedVersion)||currentV(selected)):null;modal(from?'从记录形成新空间':'新建空间',`${from?`<p class="notice">引用「${h(v.title)}」的当前所选版本，不复制原件。</p>`:'<p class="desc">空间可以从明确对象开始，也可以暂时为空。</p>'}${field('名称','name',v?.title||'','input','required maxlength="100"')}${field('说明','description','','textarea','maxlength="5000"')}`,submitFoot('建立空间'),f=>{let name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');let s={id:uid(),name,description:trim(f.get('description')),refs:i?[{itemId:i.id,versionId:v.id}]:[],view:'cards',createdAt:now()};s.structure=initialStructure(s);state.spaces.push(s);event(`形成空间「${name}」${i?'，引用「'+v.title+'」':''}`,s.id);closeModal();current=s.id;tab='overview';filter='';selected=i?.id||null;selectedVersion=v?.id||null;detailOpen=!!i;persistRender('空间已建立。')})}
function editSpace(){const s=space(current);if(!s)return;modal('编辑空间',field('名称','name',s.name,'input','required maxlength="100"')+field('说明','description',s.description,'textarea','maxlength="5000"'),submitFoot('保存'),f=>{const name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');const old=s.name;s.name=name;s.description=trim(f.get('description'));event(`更新空间「${old}」的名称或说明`,s.id);closeModal();persistRender('空间说明已更新。')})}
function linkItem(){const s=space(current);if(!s)return;const available=state.items.filter(i=>!ref(s,i.id));if(!available.length){toast('所有记录都已引用到此空间。');return}const opts=available.flatMap(i=>i.versions.map((v,j)=>[JSON.stringify([i.id,v.id]),`${v.title} · v${j+1}`]));modal('引用已有记录',`<p class="desc">选择确切版本。记录本身仍保持独立，其他空间的采用状态不会改变。</p>${selectField('记录及版本','record',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const [id,v]=JSON.parse(String(f.get('record')));if(ref(s,id)||!version(id,v))throw Error('引用已存在或版本无效。');if(workspace.enabled){const next=await workspace.reference(s.id,id,v);closeModal();selected=id;selectedVersion=v;detailOpen=true;setWorkspaceState(next);toast('已引用原记录。');return}s.refs.push({itemId:id,versionId:v});event(`引用「${version(id,v).title}」`,s.id);closeModal();selected=id;selectedVersion=v;detailOpen=true;persistRender('已引用原记录。')})}
function linkToSpace(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);const opts=state.spaces.filter(s=>!ref(s,i.id)).map(s=>[s.id,s.name]);if(!opts.length){toast('所有现有空间都已引用此记录；可以形成新空间。');return}modal('引用到已有空间',`<p class="desc">引用「${h(v.title)}」v${i.versions.indexOf(v)+1}，不复制原件。</p>${selectField('目标空间','space',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const s=space(String(f.get('space')));if(!s||ref(s,i.id))throw Error('目标空间或引用无效。');if(workspace.enabled){const next=await workspace.reference(s.id,i.id,v.id);closeModal();setWorkspaceState(next);toast('引用已建立。');return}s.refs.push({itemId:i.id,versionId:v.id});event(`引用「${v.title}」`,s.id);closeModal();persistRender('引用已建立。')})}
function relation(){const i=item(selected);const opts=state.items.filter(a=>a.id!==i.id).map(a=>[a.id,title(a.id)]);if(!opts.length){toast('至少需要两条记录。');return}modal('建立关系',`<p class="desc">从「${h(title(i.id))}」指向另一条记录。关系类型由参与者决定。</p>${selectField('目标记录','to',opts,opts[0][0])}${field('关系类型','type','相关','input','required maxlength="50"')}`,submitFoot('建立关系'),f=>{const to=String(f.get('to')),type=trim(f.get('type'));if(!item(to)||!type)throw Error('请选择目标并填写关系类型。');if(state.relations.some(r=>r.from===i.id&&r.to===to&&r.type===type))throw Error('同样的关系已存在。');state.relations.push({id:uid(),from:i.id,to,type});event(`建立关系「${title(i.id)}」—${type}→「${title(to)}」`,space(current)?.id||null);closeModal();persistRender('关系已建立。')})}
function propose(mode){const i=item(selected),v=version(i.id,selectedVersion)||currentV(i.id),s=space(current),isProposal=mode==='propose'&&ref(s,i.id)?.versionId===v.id;if(v.payload?.type==='table'){editTable(i,v,isProposal);return}modal(isProposal?'提出修改':'创建分支版本',`<p class="desc">基于 v${i.versions.indexOf(v)+1} 创建新的不可覆盖版本。${v.journey?'将原样保留发展脉络。修改转折内容请通过 MCP 提交。':''}${isProposal?'提议待讨论，当前空间的采用版本保持不变。':'此操作不自动改变任何空间的采用版本。可引用至新空间作为独立发展方向。'}</p>${field('标题','title',v.title,'input','required maxlength="160"')}${field('新内容','body',v.body,'textarea','maxlength="50000" style="min-height:230px"')}${field(isProposal?'为什么提出这一改变？':'版本说明','reason','','textarea','maxlength="3000" style="min-height:74px" placeholder="改变了什么、依据是什么（可选）"')}`,submitFoot(isProposal?'提交提议':'创建版本'),f=>{const t=trim(f.get('title')),body=String(f.get('body')),reason=trim(f.get('reason'));if(!t)throw Error('请输入标题。');if(t===v.title&&body===v.body)throw Error('内容没有发生改变。');const n={id:uid(),parent:v.id,title:t,body,...(v.composition&&{composition:v.composition}),...(v.payload&&{payload:structuredClone(v.payload)}),...(v.journey&&{journey:v.journey}),author:state.author,at:now(),note:reason};i.versions.push(n);if(isProposal){state.proposals.push({id:uid(),spaceId:s.id,itemId:i.id,base:v.id,next:n.id,reason,status:'open',author:state.author,at:now()});event(`提出对「${v.title}」的修改：v${i.versions.length}（尚未采用）`,s.id)}else event(`从「${v.title}」创建分支版本 v${i.versions.length}`,s?.id||null);selectedVersion=n.id;closeModal();if(isProposal)tab='contributions';persistRender(isProposal?'提议已提交，原版本不变。':'分支版本已创建。')})}
function diffLines(a,b){
 let A=a.split('\n'),B=b.split('\n');
 let pre=0;while(pre<A.length&&pre<B.length&&A[pre]===B[pre])pre++;
 let suf=0;while(suf<A.length-pre&&suf<B.length-pre&&A[A.length-1-suf]===B[B.length-1-suf])suf++;
 const midA=A.slice(pre,A.length-suf),midB=B.slice(pre,B.length-suf);
 if(midA.length*midB.length>1000000)return {a:A.map(l=>[l,'']),b:B.map(l=>[l,'']),limited:true};
 let dp=Array.from({length:midA.length+1},()=>new Uint32Array(midB.length+1));
 for(let i=midA.length-1;i>=0;i--)for(let j=midB.length-1;j>=0;j--)dp[i][j]=midA[i]===midB[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
 const aa=A.slice(0,pre).map(l=>[l,'']),bb=B.slice(0,pre).map(l=>[l,'']);
 let x=0,y=0;while(x<midA.length||y<midB.length){if(x<midA.length&&y<midB.length&&midA[x]===midB[y]){aa.push([midA[x++],'']);bb.push([midB[y++],''])}else if(y<midB.length&&(x===midA.length||dp[x][y+1]>=dp[x+1][y])){bb.push([midB[y++],'add'])}else aa.push([midA[x++],'del'])}
 for(let i=A.length-suf;i<A.length;i++)aa.push([A[i],'']);
 for(let i=B.length-suf;i<B.length;i++)bb.push([B[i],'']);
 return {a:aa,b:bb,limited:false};
}
function publicationLink(proposal){
 const url=proposal.source?.url;
 if(proposal.source?.type!=='github-pull-request')return '';
 if(proposal.source?.verified!==true)return '<p class="subtitle">外部来源声明（未验证）：'+h(String(url||proposal.source?.type||''))+'</p>';
 if(typeof url!=='string'||!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9][0-9]*$/.test(url))return '';
 return '<p class="subtitle"><a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">GitHub PR 来源</a> · 已验证</p>';
}
function compareBundle(p){
  const s=space(p.spaceId), b=p.bundle||{}, stale=bundleStale(p);
  const head=structureHead(s);
  const refTitle=new Map((b.records||[]).filter(r=>r.ref).flatMap(r=>[[r.ref,r.title],['ref:'+r.ref,r.title]]));
  const nameOf=raw=>refTitle.get(raw)||title(raw)||raw;
  const fmtBundlePayload=pl=>pl?.type==='table'?tabMarkup(pl,50):pl?`<pre class="meta">${h(globalThis.ConcrescoModels?.formatPayloadForDiff?.(pl)||JSON.stringify(pl,null,2))}</pre>`:'';
  const recordsHtml=(b.records||[]).length?`<section class="bundle-section"><h3>新建原子记录 · ${b.records.length}</h3>${b.records.map(r=>`<div class="bundle-item">
    <div class="meta">${kindHTML(r.kind)}${r.ref?` <span class="tag">临时引用 ${h(r.ref)}</span>`:''}</div>
    <strong>${h(r.title)}</strong>
    <div class="bodytext">${h(r.body||'')}</div>
    ${fmtBundlePayload(r.payload)}
  </div>`).join('')}</section>`:'';
  const updatesHtml=(b.updates||[]).length?`<section class="bundle-section"><h3>更新已有记录 · ${b.updates.length}</h3>${b.updates.map(u=>{
    const a=version(u.itemId,u.base), isStale=ref(s,u.itemId)?.versionId!==u.base;
    const cand={title:u.title,body:u.body,payload:u.payload!==undefined?u.payload:a?.payload,journey:u.journey};
    const d=a?diffLines(journeyDiff(a),journeyDiff(cand)):null;
    return `<div class="bundle-item">
      <div class="meta"><strong>${h(a?.title||u.itemId)}</strong> · 基于 ${a?numberOf(u.itemId,u.base):u.base} ${isStale?'<span class="tag open">基线已变</span>':''}</div>
      ${u.payload?.type==='table'?tabMarkup(u.payload,50):''}
      ${d?`<div class="diff-grid"><div class="diff-col"><h4>原基线</h4>${d.a.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div><div class="diff-col"><h4>新候选</h4>${d.b.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div></div>${d.limited?'<p class="subtitle">内容过长，显示并排原文，未进行行级标记。</p>':''}`:''}
    </div>`;
  }).join('')}</section>`:'';
  const relationsHtml=(b.relations||[]).length?`<section class="bundle-section"><h3>拟建关系 · ${b.relations.length}</h3><div class="bundle-item">${b.relations.map(r=>`<div class="linkrow"><span>${h(nameOf(r.from))}</span><span class="tag">${h(r.type)} →</span><span>${h(nameOf(r.to))}</span></div>`).join('')}</div></section>`:'';
  const relationUpdatesHtml=(b.relationUpdates||[]).length?`<section class="bundle-section"><h3>关系上下文更新 · ${b.relationUpdates.length}</h3><div class="bundle-item">${b.relationUpdates.map(ru=>{
    const rel=state.relations.find(r=>r.id===ru.relationId);
    const ruStale=!rel||Object.entries(ru.base||{}).some(([k,expected])=>(rel[k]??null)!==expected);
    const label=rel?`${nameOf(rel.from)} —${rel.type}→ ${nameOf(rel.to)}`:ru.relationId;
    const patchText=Object.entries(ru.set||{}).map(([k,v])=>`${k}=${v===null?'（清除）':JSON.stringify(v)}`).join(' · ');
    return `<div class="linkrow"><span>${h(label)} ${ruStale?'<span class="tag open">基线已变</span>':''}</span><span class="meta">${h(patchText)}</span></div>`;
  }).join('')}</div></section>`:'';
  const placementsHtml=(b.placements||[]).length?`<section class="bundle-section"><h3>拟归位结构 · ${b.placements.length}</h3><div class="bundle-item">${b.placements.map(pl=>{
    const existing=head?.parts?.find(pt=>pt.id===pl.partId);
    const partLabel=existing?existing.name:`新部分：${pl.partName||pl.partId}`;
    return `<div class="linkrow"><span>◈ ${h(partLabel)} ${existing?'':'<span class="tag">新建部分</span>'}</span><span>${h(nameOf(pl.member))} ${pl.entry?'<span class="tag adopted">入口</span>':''}</span></div>`;
  }).join('')}</div></section>`:'';
  const partLinksHtml=(b.partLinks||[]).length?`<section class="bundle-section"><h3>结构分区连边 · ${b.partLinks.length}</h3><div class="bundle-item">${b.partLinks.map(lk=>`<div class="linkrow"><span>◈ ${h(head?.parts?.find(pt=>pt.id===lk.parentPartId)?.name||lk.parentPartId)}</span><span class="tag">包含 →</span><span>◈ ${h(head?.parts?.find(pt=>pt.id===lk.childPartId)?.name||lk.childPartId)}</span></div>`).join('')}</div></section>`:'';
  const checksHtml=(b.checks||[]).length?`<section class="bundle-section"><h3>预注册冷入口验收问题 · ${b.checks.length}</h3><ol class="bundle-checks">${b.checks.map(c=>`<li>${h(c)}</li>`).join('')}</ol></section>`:'';
  modal('复合提案包',`<div class="actions"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span><span class="tag">复合提案</span><span class="subtitle">${h(s.name)} · ${h(p.author)} · ${fmt(p.at)}</span></div>
    <h3 style="margin-top:12px">${h(p.title)}</h3>
    <div class="subtitle">${h(bundleSummaryText(p))}</div>
    <p class="proposal-note" style="margin-top:10px">${h(p.reason||'未填写说明')}</p>
    ${stale&&p.status==='open'?'<div class="notice warn">此提案包中部分更新或关系基线已在空间内变化，不能直接整体采用。可保留分支并从当前版本重新提出。</div>':''}
    ${recordsHtml}${updatesHtml}${relationsHtml}${relationUpdatesHtml}${placementsHtml}${partLinksHtml}${checksHtml}`,
    `<button type="button" data-act="close-modal">关闭</button>${p.status==='open'?`<button type="button" data-act="decide" data-id="${h(p.id)}" data-value="kept">保留分支</button><button type="button" class="primary" data-act="decide" data-id="${h(p.id)}" data-value="adopted" ${stale?'disabled':''}>在本空间采用整个提案包</button>`:''}`);
  $('dialog').returnToDiscussion=()=>compare(p.id);
}
function compare(id){const p=state.proposals.find(p=>p.id===id);if(!p)return;bookmark({proposal:p.id});if(p.kind==='bundle'){compareBundle(p);return;}const i=item(p.itemId),a=version(i.id,p.base),b=version(i.id,p.next),s=space(p.spaceId),r=ref(s,i.id),stale=r?.versionId!==p.base,d=diffLines(journeyDiff(a),journeyDiff(b));modal('贡献比较',`<div class="actions"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span><span class="subtitle">${h(s.name)} · ${h(p.author)} · ${fmt(p.at)}</span></div><p class="proposal-note" style="margin-top:12px">${h(p.reason||'未填写说明')}</p>${publicationLink(p)}${a.journey?journeyButton(i.id,a.id,'阅读原脉络'):''} ${b.journey?journeyButton(i.id,b.id):a.journey?'<div class="notice warn">新版本不含原有发展脉络。</div>':''}${discussionLinks(p)}${stale&&p.status==='open'?'<div class="notice warn">当前空间采用的版本已改变，或引用已移除。不能覆盖采用此旧基线提议；可保留分支，并从当前版本重新提出修改。</div>':''}<div class="diff-grid"><div class="diff-col"><h3>原基线 · v${i.versions.indexOf(a)+1}</h3>${d.a.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div><div class="diff-col"><h3>新版本 · v${i.versions.indexOf(b)+1}</h3>${d.b.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div></div><p class="subtitle" style="margin-top:10px">${d.limited?'内容过长，显示并排原文，未进行行级标记。':'绿色为新增行，红色为删除行。这是文本与结构化行差异，不是语义裁决。'}</p>${thread(i.id,b.id)}`,`<button type="button" data-act="close-modal">关闭</button>${replyButton(i.id,b.id)}${state.proposals.some(a=>a!==p&&a.itemId===p.itemId&&a.base===p.base&&a.spaceId===p.spaceId)?`<button type="button" data-act="parallel" data-id="${h(p.id)}">并排对照</button>`:""}${p.status==='open'?`<button type="button" data-act="decide" data-id="${h(p.id)}" data-value="kept">保留分支</button><button type="button" class="primary" data-act="decide" data-id="${h(p.id)}" data-value="adopted" ${stale?'disabled':''}>在本空间采用</button>`:''}`);$('dialog').returnToDiscussion=()=>compare(id)}
async function decide(id,value){
  const p=state.proposals.find(p=>p.id===id),s=space(p?.spaceId);
  if(!p||p.status!=='open'||!['adopted','kept'].includes(value))return;
  if(workspace.enabled){
    if(workspace.busy)return;
    workspace.busy=true;workspaceStatus();
    try{
      const next=await workspace.decide(id,value);
      closeModal();setWorkspaceState(next);
      toast(value==='adopted'?(p.kind==='bundle'?'已采用整个提案包，记录、关系与结构已同步更新。':'已采用新版本，其他空间不受影响。'):'分支已保留。');
    }catch(e){
      if(e.status===409){try{setWorkspaceState(await workspace.read())}catch{}}
      toast(e.message||'处理提议失败。');
    }finally{workspace.busy=false;workspaceStatus();}
    return;
  }
  if(p.kind==='bundle'){
    if(value==='adopted'){toast('单文件模式暂不支持原子采用复合提案包，请在文件工作区服务中使用。');return;}
    p.status=value;p.decidedAt=now();p.decidedBy=state.author;
    event(`保留复合贡献分支「${p.title}」`,s.id);
    closeModal();persistRender('分支已保留。');return;
  }
  const r=ref(s,p.itemId);
  if(value==='adopted'){if(r?.versionId!==p.base){toast('基线已变化，不能直接采用。');return}r.versionId=p.next}
  p.status=value;p.decidedAt=now();
  event(`${value==='adopted'?'采用':'保留分支'}「${version(p.itemId,p.next).title}」；${value==='adopted'?'仅改变此空间所选版本':'当前采用版本保持不变'}`,s.id);
  if(value==='adopted'&&selected===p.itemId&&current===s.id)selectedVersion=p.next;
  closeModal();persistRender(value==='adopted'?'已采用新版本，其他空间不受影响。':'分支已保留。');
}
function saveSim(){const s=space(current),{mpc,spend}=state.sim;if(!s)return;const result=spend/(1-mpc);const r=createItem({kind:'research',title:`乘数模拟结果 · c=${mpc.toFixed(2)}`,body:`演示模型：ΔY = ΔG / (1 − c)\n边际消费倾向 c = ${mpc.toFixed(2)}\n额外政府支出 ΔG = ${spend} 单位\n模型产出变化 ΔY = ${result.toFixed(2)} 单位\n\n这是一项简化模型计算结果，不是现实观察。假设见「简单支出乘数 · 演示模型」。`,spaceId:s.id,author:state.author});state.relations.push({id:uid(),from:r.id,to:'econ-model',type:'模型计算结果'});selected=r.id;selectedVersion=r.v;detailOpen=true;persistRender('模拟结果已保存为独立研究记录。')}
function exportData(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Concresco-data-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('已生成本地数据备份。')}
function about(){modal('关于 Concresco',`<p><strong>Concresco v0.5 · 文件持久化工作区与多协议协作环境。</strong></p><p>保留独立记录、跨空间引用、版本、关系、贡献与模拟工具。空间内部结构可独立编辑、提交、比较、采用、保留分支并继续发展任意历史版本。</p><p>支持版本化原生数据表、受控表格计算、精确输入版本引用与 v0.1–v0.3 数据导入。</p><div class="notice">服务模式使用文件工作区，可通过浏览器、HTTP API、CLI 和 MCP 访问。单文件模式使用当前浏览器保存原型数据。</div>${field('本地参与者名称','author',state.author,'input','required maxlength="80"')}<p class="subtitle">${workspace.enabled?'服务模式下导入会先显示新增与冲突预览，不会静默覆盖现有记录。':'单文件模式下导入数据将替换当前浏览器本地数据；请先导出备份。'}初始资料是对讨论的摘要或明确标注的示例，并非正式采纳结果。</p>`,submitFoot('保存设置'),f=>{let name=trim(f.get('author'));if(!name)throw Error('参与者名称不能为空。');state.author=name;closeModal();persistRender('本地参与者名称已更新。')})}
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el||el.disabled)return;const {act,id,ver,value}=el.dataset;if(workspaceAction(act))return;if(globalThis.ConcrescoViews?.handleAction(vxCtx(),act,id,ver,el))return;switch(act){
case'agent-dialogue':openDialogue(id,ver);break;
case'journey':openJourney(id,ver,value);break;
case'turn':person=basis='';renderMain();focusStep(id);break;
case'person':case'basis':{
  if(act==='person')person=id;else basis=id;
  renderMain();
  [...document.querySelectorAll('.filters button')].find(b=>b.dataset.act===act&&b.dataset.id===id)?.focus();
  break;
}
case'evidence':{
  markTurn(id);
  const panel=el.closest('.turn').querySelector('.sources');
  panel.hidden=!panel.hidden;
  el.setAttribute('aria-expanded',String(!panel.hidden));
  el.textContent=el.textContent.replace(panel.hidden?'收起':'查看',panel.hidden?'查看':'收起');
  break;
}
case'turn-reply':{
  const r=account();
  const step=version(r.itemId,r.versionId).journey.steps.find(s=>s.id===id);
  respond(r.itemId,r.versionId,()=>focusStep(id),step);
  break;
}
case'compose-view':ObjectReading.edit(id);break;
case'read-space':navigate(id,'structure');break;
case'home':navigate('all','home');break;
case'all-history':navigate('all','history');break;
case'go-contributions':navigate(id,'contributions');break;
case'search-all':navigate('all');$('search').focus();break;
case'parallel':parallel(id,ver);break;
case'citation':followCitation(id);break;
case'respond':respond(id,ver,el.closest('dialog')?.returnToDiscussion);break;
case'struct-edit':startStructDraft();break;case'struct-continue':startStructDraft(id,ver,'continue');break;case'struct-reapply':startStructDraft(id,ver,'reapply');break;case'draft-add':case'draft-part':case'draft-remove':case'draft-move':editStructDraft(act,id,value);break;case'struct-compare':compareStructure(id,ver);break;case'struct-decide':decideStructure(id,ver,value);break;case'struct-focus':{const target=document.getElementById('part-'+id);if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.classList.add('flash');setTimeout(()=>target.classList.remove('flash'),1000)}break}case'new-table':editTable();break;case'table-full':showTable(id,ver);break;case'table-run':runTableDialog(id,ver);break;case'input-ref':{closeModal();choose(id,ver);break}case'nav':navigate(id);break;
case'follow-space':{const record=selected;navigate(id,'overview');choose(record);break}case'new-item':newItem();break;case'new-space':newSpace();break;case'edit-space':editSpace();break;case'space-from-item':newSpace(true);break;case'select':choose(id,ver);break;case'close-detail':closeDetail();break;case'tab':tab=id;filter='';renderMain();break;case'view':{const s=space(current);if(s){s.view=id;save();renderMain()}break}case'link-item':linkItem();break;case'link-to-space':linkToSpace();break;case'new-relation':relation();break;case'propose':propose('propose');break;case'revise':propose('revise');break;case'compare':compare(id);break;case'decide':decide(id,value);break;case'save-sim':saveSim();break;case'close-modal':dismissDialog();break;case'export':exportData();break;case'import':$('importFile').click();break;case'about':about();break;case'unlink':{const s=space(current),i=item(selected);if(!s||!i)break;if(structureHead(s).parts.some(p=>p.members.includes(i.id))){toast('这条记录仍在当前采用的结构中。请先采用移除此记录位置的结构变更，再移出空间。');break}modal('移出当前空间',`<p>移出「${h(title(i.id))}」的引用？原记录、所有版本、关系及其他空间不受影响。</p>`,`<button type="button" data-act="close-modal">取消</button><button type="submit" class="danger">移出引用</button>`,async()=>{if(workspace.enabled){const next=await workspace.unreference(s.id,i.id);closeModal();selected=null;selectedVersion=null;detailOpen=false;setWorkspaceState(next);toast('已移出引用。');return}s.refs=s.refs.filter(r=>r.itemId!==i.id);event(`移出「${title(i.id)}」的空间引用，保留原件`,s.id);closeModal();selected=null;detailOpen=false;persistRender('已移出引用。')});break}}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('svg [data-act]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});
let searchTimer=null,offlineSaveTimer=null;
const runSearchRender=()=>{const area=$('recordArea');if(!area)return;const s=space(current),rs=getRefs(),list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;if(s?.view==='simulation'&&tab==='overview')return;area.innerHTML=tab==='overview'&&s?.view==='network'?graph(list):cards(list,s?.view||'cards')};
const scheduleOfflineSave=()=>{clearTimeout(offlineSaveTimer);offlineSaveTimer=setTimeout(()=>void save(),250)};
document.addEventListener('input',e=>{if(globalThis.ConcrescoViews)ConcrescoViews.handleInput(vxCtx(),e);if(e.target.id==='search'){filter=e.target.value;clearTimeout(searchTimer);if(state.items.length>150)searchTimer=setTimeout(runSearchRender,80);else runSearchRender()}else if(e.target.id==='mpc'||e.target.id==='spend'){state.sim[e.target.id]=Number(e.target.value);updateSim();if(!workspace.enabled)scheduleOfflineSave()}});
$('dialog').addEventListener('cancel',e=>{e.preventDefault();dismissDialog()});
$('importFile').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(/\.(md|markdown|mdown|mkd|txt)$/i.test(file.name)||(!/\.json$/i.test(file.name)&&(file.type==='text/markdown'||file.type==='text/plain')))return await importMarkdown(file);if(!/\.json$/i.test(file.name)&&file.type!=='application/json')throw Error('请选择 Markdown（.md/.markdown）、文本（.txt）或工作区 JSON 文件。');if(file.size>15*1024*1024)throw Error('文件过大。');const incoming=JSON.parse(await file.text());if(workspace.enabled){await previewImport(incoming);return}validate(incoming);modal('导入本地备份',`<p>将用备份中的 ${incoming.spaces.length} 个空间和 ${incoming.items.length} 条记录替换当前本地内容。</p><div class="notice warn">请确认已导出需要保留的当前数据。此操作不是合并。</div>`,submitFoot('确认替换'),()=>{state=incoming;current=state.spaces[0]?.id||'all';tab=state.spaces.length?'structure':'overview';selected=null;selectedVersion=null;detailOpen=false;filter='';closeModal();persistRender('备份已导入。')})}catch(err){toast(err.message||'导入失败。')}});
function applyInitialHash(){
 const raw=location.hash.slice(1);
 selected=null;selectedVersion=null;detailOpen=false;
 if(!raw){current='all';tab='home';return}
 if(raw.startsWith('read=')){
  const q=new URLSearchParams(raw);
  current=q.get('read');
  readPosition={id:current,focus:q.get('focus')||'',part:q.get('part')||'',year:q.get('year')||'',chart:q.get('chart')||''};
  tab='read';window.scrollTo(0,0);return;
 }
 current='all';
 if(raw==='objects')ConcrescoViews.ui.inspectRecord=false;
 if(['objects','inquiry','models','bridges'].includes(raw)){tab=raw;return;}
 const params=new URLSearchParams(raw);
 if(params.get('tab')==='structure'&&params.get('space')){
  current=params.get('space');tab='structure';
 }else if(params.has('record')&&globalThis.ConcrescoViews){
  ConcrescoViews.ui.inquiryId=params.get('record')||'';
  ConcrescoViews.ui.inquiryVersionId=params.get('version')||'';
  ConcrescoViews.ui.inquirySpaceId=params.get('space')||'';
  tab='inquiry';
 }else if(params.get('tab')&&['objects','inquiry','models','bridges','home','journey'].includes(params.get('tab'))){
  tab=params.get('tab');
 }
}
applyInitialHash();
window.addEventListener('hashchange', () => {
 if (workspace.busy || workspace.dirty) { toast('当前有未保存改动，请先保存后再切换视图。'); return; }
 const oldChart=document.querySelector('.depth-chart');
 const next=new URLSearchParams(location.hash.slice(1));
 const chartY=oldChart && next.has('chart') && next.get('read')===current &&
   oldChart.dataset.focus===next.get('focus') && oldChart.dataset.part===next.get('part')
   ? oldChart.getBoundingClientRect().top : null;
 applyInitialHash();
 render();
 const chart=document.querySelector('.depth-chart');
 if(chart && chartY!==null)window.scrollBy(0,chart.getBoundingClientRect().top-chartY);
});
render();
document.addEventListener('change', event=>{
 if(globalThis.ConcrescoViews)ConcrescoViews.handleChange(vxCtx(),event);
 if(event.target.id==='jump-to-turn'&&event.target.value){
   const id=event.target.value;
   person=basis='';renderMain();focusStep(id);
   return;
 }
 if(event.target.id==='accounts'){
   const r=accounts()[event.target.value];
   if(r)openJourney(r.itemId,r.versionId);
   return;
 }
 if(workspace.enabled&&(event.target.id==='mpc'||event.target.id==='spend')&&!workspace.busy&&!workspace.dirty)void save();
});
if(workspace.enabled){
 workspace.read().then(setWorkspaceState).catch(error=>{
  if(error.status===401)connectWorkspace();
  else{connectionLost=true;workspaceStatus();toast(error.message)}
 });
 let pollInFlight=false,pollFailures=0,nextPollAt=0;
 setInterval(async()=>{
  if(workspace.busy||document.hidden||pollInFlight||Date.now()<nextPollAt)return;
  pollInFlight=true;
  try{
   if(!workspace.revision){
    if(connectionLost&&!workspace.dirty)setWorkspaceState(await workspace.read());
    pollFailures=0;nextPollAt=0;return;
   }
   const result=await workspace.head();
   pollFailures=0;nextPollAt=0;
   const hasUpdate=result.revision!==workspace.revision;
   if(connectionLost||hasUpdate!==newerRevision){connectionLost=false;newerRevision=hasUpdate;workspaceStatus()}
  }catch{
   pollFailures=Math.min(pollFailures+1,5);
   nextPollAt=Date.now()+Math.min(30000,4000*2**pollFailures);
   if(!connectionLost){connectionLost=true;workspaceStatus()}
  }finally{pollInFlight=false}
 },4000);
}else void save();


// The panel lives outside the re-rendered reading surface. No page text leaves on navigation.
if(workspace.enabled&&location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)){
  import('./space-panel.js').then(({mountSpaceChat})=>mountSpaceChat({
    css:'/src/space-panel.css',request:b=>workspace.spaceChat(b),
    async onCommit(){
      const revision=workspace.revision
      const ready=()=>!workspace.busy&&!workspace.dirty&&!$('dialog').open&&workspace.revision===revision&&
        !document.querySelector('main [contenteditable=true]:focus, main textarea:focus, main input:focus')
      if(ready()){
        const next=await workspace.previewLatest()
        if(ready()){
          workspace.revision=next.revision
          setWorkspaceState(next.state)
          return '研究库已更新，已同步到当前页面。'
        }
      }
      newerRevision=true
      workspaceStatus()
      return '研究库已更新，保留当前编辑。保存后请刷新。'
    },
    meta(){
      const q=new URLSearchParams(location.hash.slice(1))
      const s=space(q.get('read'))||space(current)
      const id=detailOpen&&selected||q.get('chart')||q.get('focus')||q.get('record')
      const v=id&&(detailOpen&&selected===id&&version(id,selectedVersion)||currentV(id,s))
      const label=s?.name||'主空间'
      const title=v?.title||$('main')?.querySelector('h1,h2')?.textContent||''
      const source=[label,title,q.get('year'),v?.id].filter(Boolean).join(' · ')
      return {scope:s?.id||'',label,source}
    },
    context(){
      const q=new URLSearchParams(location.hash.slice(1))
      const s=space(q.get('read'))||space(current)
      const id=detailOpen&&selected||q.get('chart')||q.get('focus')||q.get('record')
      const v=id&&(detailOpen&&selected===id&&version(id,selectedVersion)||currentV(id,s))
      const label=s?.name||'主空间'
      const title=v?.title||$('main')?.querySelector('h1,h2')?.textContent||''
      const source=[label,title,q.get('year'),v?.id].filter(Boolean).join(' · ')
      const pick=window.getSelection()
      const evidence=[pick?.anchorNode&&($('main').contains(pick.anchorNode)||$('detail').contains(pick.anchorNode))?pick.toString().slice(0,2200):'',v?.body,v?.payload&&JSON.stringify(v.payload).slice(0,14000),$('main')?.innerText].filter(Boolean).join('\n').slice(0,14000)
      return {scope:s?.id||'',label,source,evidence}
    },
    draft(row){
      if($('dialog').open)return
      newItem()
      $('f-title').value=row.question.slice(0,150)
      $('f-body').value=row.answer+'\n\n来自空间对话 · '+row.source
      if([...$('f-kind').options].some(o=>o.value==='research'))$('f-kind').value='research'
    }
  })).catch(e=>console.warn('空间对话未加载',e.message))
}

// Read-only projection. A record can participate in many sections.
function systemLens(s,focus){
 const parts=structureHead(s)?.parts||[]
 if(!parts.length)return ''
 const records=new Map(s.refs.map(r=>[r.itemId,version(r.itemId,r.versionId)]).filter(x=>x[1]))
 const edges=state.relations.filter(e=>records.has(e.from)&&records.has(e.to))
 const memberships=id=>parts.filter(p=>p.members.includes(id))
 const anchors=[...records.keys()].filter(id=>memberships(id).length>1)
 const title=id=>records.get(id)?.title||id
 const root=document.createElement('details')
 root.className='system-lens'
 root.innerHTML='<summary>系统全貌 · '+parts.length+' 个分区 · '+records.size+' 条记录 · '+edges.length+' 条空间内关系</summary><section></section>'
 const body=root.lastChild
 const trail=[]
 let part='',target='',family='',peer='',q=''
 const button=(label,key,value='',active=false)=>'<button type="button" data-lens="'+key+'" data-value="'+h(value)+'" aria-pressed="'+active+'">'+h(label)+'</button>'
 const familyOf=e=>e.framework?'框架 · '+e.framework:e.type.includes(':')?'类型前缀 · '+e.type.split(':')[0]:'未标框架'
 function draw(){
 systemLens.last={s,focus,part,target,family,peer,q,trail,open:root.open}
 const p=parts.find(x=>x.id===part)
 const ids=[...records.keys()].filter(id=>(part==='*'?!memberships(id).length:!p||p.members.includes(id))&&(!q||[title(id),records.get(id).body].join(' ').toLowerCase().includes(q.toLowerCase())))
 const buttons=list=>list.map(id=>button(title(id),'focus',id,id===target)).join('')
 const links=edges.filter(e=>target?e.from===target||e.to===target:ids.includes(e.from)||ids.includes(e.to))
 const peers=target?[...new Set(links.map(e=>e.from===target?e.to:e.from))]:[]
 const pairs=peer?links.filter(e=>e.from===peer||e.to===peer):links
 const groups=[...new Set(pairs.map(familyOf))]
 const filtered=pairs.filter(e=>!family||familyOf(e)===family)
 const v=records.get(target)
 body.innerHTML='<strong>'+h(s.name)+'</strong><p>'+h(s.description||'')+'</p><div>'+button('全部','part','',!part)+parts.map(a=>button(a.name,'part',a.id,part===a.id)).join('')+button('未归位','part','*',part==='*')+'</div>'+
 (anchors.length?'<h3>跨分区的共同对象</h3>'+buttons(anchors):'')+
 '<h3>'+h(p?.name||(part?'未归位':'全部记录'))+' · '+ids.length+'</h3><form><input aria-label="在当前范围查找" placeholder="查标题或正文" value="'+h(q)+'"><button>查找</button></form>'+
 '<div class="lens-list">'+buttons(ids)+'</div>'+
 '<section class="lens-focus">'+(trail.length?button('← 返回上一步','back'):'')+
 (v?'<h2>'+h(v.title)+'</h2>'+memberships(target).map(a=>button(a.name,'part',a.id)).join('')+'<p>'+h(v.body.slice(0,420))+(v.body.length>420?'…':'')+'</p>'+button('打开原记录','open',target)+' <small>'+h(v.id)+'</small>':'<p>选一条记录，追踪它在不同分区中的作用。</p>')+
 (v?'<h3>和谁发生联系？</h3>'+button('全部对象','peer','',!peer)+peers.map(id=>button(title(id),'peer',id,peer===id)).join(''):'')+
 '<h3>'+(v?'与该记录相连':'与当前范围相连')+' · '+filtered.length+' / '+links.length+'</h3>'+button('所有关系','family','',!family)+groups.map(g=>button(g,'family',g,g===family)).join('')+
 '<p>箭头沿原记录方向。类型前缀只用于分组。点击另一端可继续追踪。</p>'+
 (!v&&!family&&!part&&!q?'<p>选择分区、对象或关系类型后展开明细。</p>':filtered.slice(0,200).map(e=>'<article>'+button(title(e.from),'focus',e.from)+' → <b>'+h(e.type)+'</b> → '+button(title(e.to),'focus',e.to)+'<small>'+h(familyOf(e))+' · 条件 '+h(e.conditions||'未填')+' · 依据 '+h(e.basis||'未填')+' · '+h(e.id)+'</small></article>').join('')+(filtered.length>200?'<p>已展示前 200 条关系，请缩小筛选范围。</p>':''))+'</section>'
 }
 root.onsubmit=e=>{e.preventDefault();q=e.target.querySelector('input').value;target=peer=family='';draw()}
 root.onclick=e=>{
 const b=e.target.closest('[data-lens]');if(!b)return
 e.stopPropagation()
 const {lens,value}=b.dataset
 if(lens==='open'){choose(value,records.get(value).id);return}
 if(lens==='back'){[part,target,family,peer,q]=trail.pop()}
 else{
 trail.push([part,target,family,peer,q])
 if(lens==='part'){part=value;target=peer=family=q=''}
 if(lens==='focus'){target=value;peer=family=''}
 if(lens==='peer'){peer=value;family=''}
 if(lens==='family')family=value
 }
 draw()
 body.querySelector(lens==='part'?'form':'.lens-focus').scrollIntoView({block:'start'})
 }
 const last=systemLens.last
 if(last?.s===s&&last.focus===focus&&last.open){({part,target,family,peer,q}=last);trail.push(...last.trail);root.open=true;draw()}
 root.ontoggle=()=>{if(!root.open&&root.isConnected)systemLens.last=null;if(root.open&&!body.childElementCount){if(records.has(focus))target=focus;draw()}}
 return root
}

function economicReader(s){
const src=[
['BEA · 国内生产总值 1.1.5','https://fred.stlouisfed.org/release/tables?eid=41047&rid=53'],
['BEA · 消费明细 2.4.5','https://fred.stlouisfed.org/release/tables?eid=44183&rid=53'],
['BEA · 收入分配 1.10','https://fred.stlouisfed.org/release/tables?eid=42185&rid=53'],
['美联储 · 家庭资产负债 B.101.h（2026 年 3 月版）','https://www.federalreserve.gov/releases/z1/20260319/html/b101h.htm'],
['BLS · 劳动力调查年均值','https://www.bls.gov/cps/cpsaat01.htm'],
['EIA · 发电结构','https://www.eia.gov/energyexplained/electricity/electricity-in-the-us-generation-capacity-and-sales.php'],
['BEA · 住房服务核算','https://bea.gov/resources/methodologies/housing-services'],
['BEA · 生产和库存','https://www.bea.gov/sites/default/files/methodologies/nipa_primer.pdf'],
['英格兰银行 · 银行存款与信贷','https://www.bankofengland.co.uk/paper/2021/new-forms-of-digital-money']];
const db={},num={};
const raw=`
全国|境内生产总值 GDP|29380.991|30861.292|0
家庭|个人消费支出|19822.499|20870.15|0
工作|就业人数|16134.6|16349.3|4|万人
劳动力|劳动力人口|16810.6|17080.7|4|万人
失业|失业率|4|4.3|4|%
工资|工资与薪金|12433.077|12999.012|2
收入|境内总收入 GDI|29296.315|30907.713|2
劳动报酬|雇员报酬|15064.163|15718.937|2
住房|住房服务消费|3148.553|3326.284|1
自住|非农自住房估算租金|2383.327|2521.87|1
租房|非农出租住房租金|734.384|771.628|1
建房|住宅固定投资|1180.429|1184.772|0
房产|家庭房产等市值|46928.3|47915.6|3
房贷|1–4 户住宅抵押贷款|13381.2|13767.1|3
金融|家庭金融资产|125435.1|138640.8|3
债务|家庭负债|19387.6|19955.1|3
财富|家庭净资产|161087|175254.8|3
总资产|家庭总资产|180474.6|195209.9|3
股票|家庭股票和基金份额|48370|57673.8|3
养老|家庭养老金权益|32620.7|34591.6|3
信贷|家庭消费信贷|4948.1|5106.6|3
产业|私人国内总投资|5306.069|5557.215|0
厂房|非住宅建筑固定投资|968.495|957.385|0
设备|非住宅设备投资|1510.976|1681.44|0
技术|知识产权产品投资|1611.852|1727.095|0
库存|私人库存变动|34.318|6.524|0
企业利润|企业利润（经调整）|3299.403|3512.629|2
折旧|固定资本消耗|4804.982|5055.456|2
政府|政府消费与总投资|5133.878|5355.138|0
联邦|联邦消费与投资|1887.052|1942.82|0
地方|州与地方消费及投资|3246.826|3412.318|0
国防|联邦国防消费与投资|1073.539|1124.946|0
税收|生产和进口税|1973.009|2233.06|2
补贴|补贴|96.054|121.98|2
贸易|净出口|-881.456|-921.211|0
出口|商品与服务出口|3219.262|3341.084|0
进口|商品与服务进口|4100.717|4262.295|0
商品进口|商品进口|3265.714|3346.504|0
服务出口|服务出口|1161.308|1243.061|0
生活服务|服务消费|13559.089|14380.931|1
医疗|医疗服务消费|3327.162|3569.081|1
医院|医院服务消费|1505.777|1612.004|1
门诊|门诊服务消费|1572.669|1689.65|1
交通|交通服务消费|662.564|703.254|1
汽车|机动车及零部件消费|736.531|765.504|1
新车|新机动车消费|394.544|412.659|1
二手车|二手机动车净购入|215.686|222.315|1
维修|机动车保养与维修|261.015|283.802|1
能源|家庭电费支出|252.275|269.938|1
天然气|家庭天然气支出|63.485|77.973|1
供水|供水和卫生服务支出|134.758|139.774|1
电网|公用事业规模净发电量||44290|5|亿千瓦时
农业|农业及相关行业就业人数|225.4|222.5|4|万人
`;
raw.trim().split('\n').forEach(l=>{let [k,t,a,b,s,u]=l.split('|');num[k]={t,v:[a?+a:null,+b],s:+s,u:u||'十亿美元'}})

const topics=`
全国|一年的生产如何进入生活，又留下了什么？|家庭提供劳动、购买产品。企业组织生产并投资，政府提供公共服务，金融体系连接今天与未来。进口补充国内供给，出口把产出送往海外。|家庭 产业 政府 贸易 收入 财富
家庭|一个家庭靠什么维持生活？|有人用工资支付房租，有人靠养老金，有人动用存款。消费支出还包括由第三方代付的服务，不能直接当成家庭现金支出。|工作 工资 住房 医疗 交通 财富 债务 生活服务
工作|有多少人在工作？|一个人兼两份工，在家庭调查中仍是一个就业者。沿着岗位可以看生产，沿着工资则进入家庭预算。|劳动力 失业 工资 农业 产业
劳动力|谁算在劳动力里面？|就业者和失业者构成劳动力。退休后不再求职的人通常在这个范围之外。|工作 失业 养老
失业|失业率下降就代表找到了工作吗？|也可能有人停止找工作，退出劳动力市场。需要一起观察就业人数和劳动参与。|劳动力 工作 家庭
收入|生产形成的收入去了哪里？|从报酬、经营盈余、生产和进口税减补贴以及折旧估计。它和 GDP 衡量同一生产活动，两套统计会有差额。|劳动报酬 企业利润 税收 补贴 折旧 全国
劳动报酬|企业用工成本都进了工资单吗？|报酬还包括雇主负担的养老金、保险等补充项目。|工资 养老 医疗
工资|劳动者拿到的钱和工资总额差多远？|工资薪金还要经过税费和扣款才成为到手收入。总额也无法显示不同人之间的差异。|工作 劳动报酬 家庭 税收
住房|一套房子同时出现在哪里？|建成时形成住宅投资。住进去以后持续提供服务。年末留下房产，融资买入还留下债务。|租房 自住 建房 房产 房贷
租房|房租交给了谁？|租户获得居住服务，房东收到租金，还要负担维修、税费或利息。毛租金不能直接当成净收益。|自住 房产 家庭
自住|不交租，住房服务还在吗？|按类似出租房的租金估算自住房服务，使同一栋房从出租转为自住后仍可比较。估算租金不进入银行账户。|住房 租房 房贷
建房|新房和旧房交易的区别在哪？|新建、改造和部分交易服务形成当期投资。现有住宅转手的全部价款不能重复计入生产。|住房 产业 工作 房贷
房产|房价上涨就多了一套房吗？|市值会受价格和数量共同影响。本表含自住房、未出租的第二住宅、待售空房和闲置土地等。|财富 房贷 建房 自住
房贷|利率变化会先影响谁？|新借款人与准备再融资者会面对新报价。存量固定利率贷款的合同月供可以维持原样。|利率 银行 房产 债务
金融|把未来的收入带到今天|家庭持有存款、基金和养老金权益，也可能欠下贷款。换到金融机构一侧，存款成为负债，贷款成为资产。|银行 利率 股票 养老 信贷 债务 财富
银行|一笔贷款怎样改变两张账？|银行发放新贷款时可以同时形成存款。借款人付款后，存款会转到卖方，跨行还需要结算。|信贷 房贷 利率 金融
利率|一次利率变化如何传开？|政策利率影响短期资金价格。长期借款还受期限、预期和信用风险影响。贷款报价不会机械地等幅变化。|银行 房贷 企业利润 政府
债务|债务余额能说明还款压力吗？|还要看期限、利率和家庭收入。一笔长期固定利率贷款与短期循环信用有不同的支付路径。|房贷 信贷 工资 财富
信贷|一辆新车怎样进入家庭预算？|分期付款改变支付时间。消费信贷还涉及信用卡、学生贷款等，不能全部归为车贷。|新车 银行 债务
财富|这些年积累了什么？|从家庭总资产中扣除负债得到净资产。市场重估也能改变财富，不能把全部变化当成当年储蓄。|总资产 债务 股票 房产
总资产|家庭拥有哪些东西？|家庭资产负债表按金融资产、房产等和耐用消费品归类。这里分离了非营利组织。|金融 房产 汽车 财富
股票|股价涨了，工厂多生产了吗？|持有人财富可能随市价上升。企业是否扩大生产，依然取决于需求、融资与产能。|企业利润 产业 金融
养老|未来的退休收入从哪里来？|这里统计家庭养老金权益，不包括社会保障。未来兑现的权利和当期现金收入要分别观察。|劳动报酬 金融 家庭
产业|企业今天为什么要投资？|厂房、设备、技术与库存把今天的支出和未来生产连接起来。图示采用私人投资衡量投入，住宅也在内，各行业产值需要另看。|制造 厂房 设备 技术 库存 企业利润 建房 农业
制造|一台机器怎样变成一辆车？|设备、零部件、劳动与电力进入装配过程。计算增加值时要扣除中间投入，避免把同一零件反复累计。|汽车 设备 商品进口 电网 工作 库存
厂房|建筑和产能一样吗？|竣工后还需设备、工人和供电才能投产。这里的非住宅建筑也包含其他类型的建筑与构筑物。|设备 制造 电网
设备|增购机器会带来多少产量？|先区分替换旧机器和新增产能，再检查订单、工时和实际利用率。|折旧 技术 制造
技术|知识怎样参与生产？|软件、研发和其他知识产权产品可以反复用于生产。投资金额说明投入，技术效果仍需从效率变化检验。|设备 服务出口 工作
库存|生产出来却没卖掉的车去了哪里？|当期完工入库会增加库存投资。下期卖出时消费增加、库存减少，同一辆车的生产只记一次。|新车 制造 产业
企业利润|利润都去了股东手里吗？|公司缴税、分红后可以留存利润。此处采用含存货计价和资本消耗调整的国民账户口径。|股票 税收 设备 收入
折旧|维持原来生产能力需要多少投入？|固定资产在使用中损耗或过时。总投资扣除相应的资本消耗才是净投资。|设备 厂房 收入
政府|公共部门怎样参与经济？|修路、提供教育和购买设备会使用资源。向家庭发放转移支付与直接购买产品分开记录。|联邦 地方 税收 补贴 国债
联邦|哪些支出直接形成政府需求？|联邦消费与投资包含国防和非国防活动。这个数不等于联邦预算支出总额。|国防 政府 国债
国防|政府订单落到哪些生产者？|采购装备会连接制造商和供应商，军人报酬则连接到家庭。这里包含消费和投资。|制造 工作 联邦
地方|公共服务如何进入社区？|学校、道路和供水让地方政府与住房、就业和投资直接相连。要判断某地的负担还需要当地税基和人口。|供水 住房 税收 工作
税收|税收落在哪个环节？|这里包括生产和进口环节的税，不包含全部个人和企业所得税。与补贴一起观察才能理解其在收入核算中的作用。|补贴 进口 政府 收入
补贴|补贴怎样影响企业选择？|如果补贴随产量变化，边际成本可能改变。固定补助则可能主要改善现金流。效果取决于规则。|税收 农业 产业
国债|政府借款的另一面是什么？|政府的债务也是持有人的金融资产。利率变动逐步影响新发债和到期再融资，旧债的票息可以不变。|利率 金融 联邦
贸易|美国和世界交换了什么？|净出口是出口减进口。进口已可能含在消费和投资中，扣除后才留下境内生产。贸易余额仍无法说明谁提供了融资。|出口 进口 商品进口 服务出口 金融
出口|外国的需求怎样进入美国？|从海外买家的采购向上追踪，可以找到境内生产者以及其依赖的国内外投入。|服务出口 农业 制造
进口|进口增加会让国内生产减少吗？|进口设备可以用于扩大境内生产。单看核算中的减号，无法确定替代和扩产哪一种作用更大。|商品进口 设备 家庭
商品进口|进口零件最终去了哪里？|零件可能进入美国组装线，也可能成为维修备件。要量化依赖还需按行业识别中间投入。|制造 维修 进口
服务出口|没有货轮也能出口吗？|海外客户购买美国企业提供的软件服务，可能形成跨境服务收入。需要确认实际提供服务的主体。|技术 出口
生活服务|家庭一天使用了哪些服务？|从住房、看病到通勤，服务往往在提供时就被使用。付款人可能是家庭，也可能是保险机构等第三方。|住房 医疗 交通 家庭
医疗|谁使用医疗，谁支付费用？|患者接受诊治，家庭、保险和公共项目可能分担支付。医疗服务消费与个人自付费用差别很大。|医院 门诊 政府 劳动报酬
医院|病床就是医疗能力吗？|人员、设备和排班共同限制能够接收的患者数。支出上升也可能来自价格变化。|工作 设备 门诊
门诊|医疗活动如何分布？|普通医师、牙科和其他专业人员提供不同服务。门诊支出和就诊人次需要分开。|医院 医疗 家庭
交通|出行需求怎样连接不同行业？|购买车辆、维修、乘坐公共交通和购买燃料分别落在不同统计项目。此处只显示交通服务。|汽车 维修 能源 地方
汽车|沿着一辆车看经济|从生产线追到零件和进口，从交易追到库存和消费，再从使用追到维修与家庭负债。|制造 新车 二手车 维修 信贷
新车|车款算在哪一年？|如果车已在去年入库，今年成交会同时影响消费和库存。贷款只改变融资安排。|库存 信贷 制造
二手车|同一辆车可以卖很多次吗？|转手改变归属，交易服务可能形成新增产出。这里是净购入，不能用它代表所有二手车成交额。|新车 维修 家庭
维修|维修和换新如何选择？|旧车维修延长使用期。家庭要比较预期维修费、新车报价与借款成本。|汽车 信贷 工作
能源|电力怎样连接家庭与工厂？|家庭电费取决于用量和电价。工厂也要使用同一套供电基础设施，家庭账单只呈现其中一面。|电网 天然气 供水 制造
电网|电从哪里来？|2025 年美国公用事业规模发电约 58% 来自化石燃料、18% 来自核能、24% 来自可再生能源。不含另估的小规模光伏。|天然气 厂房 能源
天然气|同一种资源有几种去向？|天然气可以进入电厂，也可以直接供家庭取暖。这里显示家庭直接购买的支出。|电网 住房 能源
供水|基础设施如何进入日常生活？|供水和污水处理需要管网、维护人员和能源。服务支出与管网建设投资属于不同观察范围。|地方 能源 住房
农业|一份农产品连接了谁？|土地、用水、机械和劳动参与生产，成品可以在境内加工或出口。就业人数无法替代产量指标。|设备 工作 出口 供水 补贴
`;
topics.trim().split('\n').forEach(l=>{let [k,q,p,r]=l.split('|');db[k]={q,p,r:r.split(' ')}});
const papers=[
['BEA · 全美汽车制造增加值','https://fred.stlouisfed.org/data/USMVEHMANNGSP'],
['BEA · 密歇根州汽车制造增加值','https://fred.stlouisfed.org/data/MIMVEHMANNGSP'],
['福特 · 各地工厂及产品','https://corporate.ford.com/operations/locations/global-plants/dearborn-truck-plant/'],
['亨利福特博物馆 · 移动装配线','https://www.thehenryford.org/collections/explore/artifact/36020'],
['亨利福特博物馆 · Rouge 工业区','https://askus.thehenryford.org/K12/faq/405833'],
['福特 · 2014 年迪尔伯恩改造资料','https://media.lincoln.com/content/dam/fordmedia/North%20America/US/2014/11/11/dearborn-truck-plant-fact-sheet.pdf'],
['ASSEMBLY · 2015 年车身工艺','https://www.assemblymag.com/articles/92764-video-how-the-new-f-150-is-assembled'],
['Novelis · 铝板与回收，第 11 页','https://novelis.com/wp-content/uploads/2026/02/Novelis-Recycled-Content-Whitepaper.pdf#page=11'],
['Novelis · 奥斯威戈工厂','https://novelis.com/locations/oswego-new-york-usa/'],
['Novelis · 2026 年三季度 10-Q，2025 Oswego Fires','https://www.sec.gov/Archives/edgar/data/1304280/000130428026000042/nvl-20260930.htm'],
['福特 · 2025 年 10-K，Novelis、经销商与信贷','https://www.sec.gov/Archives/edgar/data/37996/000003799626000015/f-20251231.htm'],
['福特 · 2025 美国销量','https://www.fromtheroad.ford.com/us/en/articles/2026/ford-2025-full-year-us-sales-results'],
['丰田 · 乔治敦第九代凯美瑞投产','https://pressroom.toyota.com/building-on-greatness-redesigned-toyota-camry-goes-all-hybrid-at-kentucky-plant/'],
['丰田 · 北卡罗来纳电池基地','https://pressroom.toyota.com/facility/toyota-battery-manufacturing-north-carolina/'],
['芝加哥联储 · 北美电动车生产地理','https://www.chicagofed.org/publications/economic-perspectives/2024/4'],
['纽约联储 · 汽车政策、销售和库存','https://fraser.stlouisfed.org/files/docs/publications/frbnysr/frbny_sr503.pdf'],
['BEA · 生产和库存的核算','https://www.bea.gov/sites/default/files/methodologies/nipa_primer.pdf'],
['BEA · 个人消费明细','https://fred.stlouisfed.org/release/tables?eid=44183&rid=53'],
['BEA · 国民账户','https://fred.stlouisfed.org/release/tables?eid=41047&rid=53'],
['BEA · 投入产出表使用指南','https://www.bea.gov/resources/guide-interactive-industry-input-output-accounts-tables'],
['博物馆 · 迪尔伯恩总装线','https://www.thehenryford.org/collections/explore/articles/detail/articles/2023/09/05/food-fellowship-and-fun']];
const flowStages=[
['铝卷','轧制与交付','诺贝丽斯把铝加工为车用板卷，运送到福特 F-150 生产设施。奥斯威戈是它的生产地点之一。公开信息没有给出某批铝卷的装车编号。','奥斯威戈轧厂 铝板',8],
['冲压','把材料分成两条路','模具把板材压成车身件。合格零件向下一站移动，边角料按合金分流。运来铝卷的专用卡车可以在返程时带走前批次余料。','冲压 诺贝丽斯',7],
['车身','改变连接方式','2015 款 F-150 把铝材广泛用于车身和货箱。自冲铆接与结构胶等工艺让板件接合。工厂资料记录了车身车间新增的 500 台机器人，这是当年的改造量。','迪尔伯恩卡车厂 设备',6],
['涂装','表面缺陷变成返工','前处理、涂装、检查之间必须配合。迪尔伯恩在这次改造中采用污染物检测与机器人喷涂。返工会挤占可交付的生产时间。','技术 工作',5],
['总装','让部件按时汇合','车身、动力系统、底盘和座舱件需要按车型配置匹配。某种便宜的零部件耗尽时，已经投入的昂贵部件也可能暂时无法变成可交付的车。','总装 库存',20],
['交车','从厂门走到家庭','工厂向经销商发运、经销商持有车辆、家庭签约提车是三个时点。若只看制造商已确认的批发收入，就会漏掉经销商的库存压力。','经销商 福特信贷',10]];
const parts=[
['美国家庭','一个买车决定，牵动多少人的工作？','一户人家决定更换皮卡。对他们来说，最先遇到的也许是月供，对车行来说是能不能把车卖出去。密歇根州的工厂关心下一轮排产，几百公里之外，轧厂得决定下一批铝材用什么规格。','把这几个决定放到同一年里，先分清三种数字。2025 年美国个人新机动车消费约 4,126.59 亿美元。这个数从购买者一侧观察，包含进口。境内机动车、车身、挂车和零部件制造增加值为 1,850.76 亿美元，涵盖的产品包括出口和企业用车。福特报告美国 F 系列当年销量 828,832 辆，统计的是一组车型的销售数量。','三个数字都与车有关，彼此却不能直接相除来算利润率、国产比例或单价。我们先沿着生产的一侧往回走。','家庭 新车 信贷 汽车',[0,11,17]],
['产业与地区','为什么一张美国制造业地图还不够？','如果只看行政区，纽约的铝板厂和密歇根的装配厂相隔很远。若追问一辆车能否按时交付，两地可能处在同一条供应链里。反过来，同在一州的两座工厂也未必有任何买卖关系。','2025 年，密歇根州整个制造业增加值约 1,132.23 亿美元，其中机动车相关制造约 407.88 亿美元。把全部制造业当成汽车业，第一步就多算了六成多。而汽车用铝的轧制又归在别的行业，单看汽车业会把它漏掉。','试着在地图上换州。再想想，研究的是车辆制造的所在地，还是维持生产所依赖的地方？这两个范围会逐渐分开。','制造 产业 贸易',[0,1,19]],
['工厂的来历','从一座工业区到一张供应网','1913 至 1914 年，福特在海兰帕克引入移动装配线。让工件按顺序经过工位，改变了人、设备和时间的组合。每道工序可以反复练习，整个系统也开始受最慢工位和供料节奏制约。','1917 年起，福特在 Rouge 建设大型综合工业区。到 1927 年，制造 Model A 所需的过程可以从矿石一路追到整车。把更多环节纳入企业，换来对原料与时序的控制，也需要承担厂房和设备的长期成本。','今天的迪尔伯恩卡车厂于 2004 年开设。它与早年的工业区共享地理历史，却不等于那座老厂。现在福特既自己装配，也与独立材料企业协作。F-150 还在密苏里州的堪萨斯城装配厂生产。两地都能造同一款车，不代表其中一处停工，另一处明天就能接下所有订单。','福特 迪尔伯恩卡车厂 堪萨斯城装配厂 厂房',[2,3,4]],
['一线生产','把一卷铝板放进生产线','为生产 2015 款 F-150，福特在迪尔伯恩更新了车身与涂装设施。铝材变化牵动连接工艺、工具、物流和返料。把“技术进步”拆开，才会看到它如何变成今天的设备投资和明天的工人技能。','切到冲压这一步，留意一辆卡车的往返。按 Novelis 的说明，专用卡车送来车用板卷，再把先前冲压产生的余料带走。材料按合金分开，下一轮还可以成为汽车板原料。既有送货，也有回流。','以下按公开材料和通用工艺整理。它解释工序如何衔接，并不记录某一辆车的工位日志或物料清单。','铝板 冲压 总装 设备',[5,6,7,20]],
['供应冲击','纽约州的一场火，为什么会影响福特？','2025 年 9 月 16 日，Novelis 纽约州奥斯威戈工厂热轧区域起火。11 月 20 日第二次火灾涉及精轧机和电机室。Novelis 后来披露，热轧机于 2026 年 6 月初重启。热轧机恢复与所有客户恢复正常交付仍是两个时间点。','把两家公司的报告放在一起。供应商披露哪台设备停了，福特披露 2025 年第四季度减产，在年报展望中将事件对 2025 年业绩的不利影响估为 20 亿美元。这个数字不能直接当成美国 GDP 损失，也不能全部摊给迪尔伯恩工厂。','我们知道 Novelis 向 F-150 生产体系供应铝板，也知道奥斯威戈事故影响了福特。公开证据还不足以把某卷铝板配到一辆特定皮卡。下面换成一座假设工厂，检验库存怎样改变停产的时间。','奥斯威戈轧厂 诺贝丽斯 库存 工作',[7,8,9,10]],
['经销与信用','车出了厂，谁在等下一笔钱？','福特披露，多数相关批发交易在发运给经销商时确认收入。此时客户甚至可能还没来试车。经销商要占用场地，还可能通过 Ford Credit 为库存融资。等买家签下分期合同，又有一笔面向消费者的债权。','批发量可以先增加，零售却没有同步增加。车还留在店里，经销商的资金占用和利息压力会上升。车厂会参考零售与经销商库存安排生产，于是家庭预算又通过订货影响了工人下一轮排班。','现在把销售日推迟一个月。假设一辆价值 4 万美元的车于 12 月在美国完工，全部投入均来自本期国内生产，次年 1 月按原价售出。忽略贸易加价及其他服务。改变买家，看看它在支出账户中移到了哪里。','经销商 福特信贷 信贷 利率 二手车 维修',[10,16]],
['产业变迁','换一条动力路线，工厂会跟着搬吗？','2024 年 5 月，丰田在肯塔基州乔治敦宣布第九代凯美瑞下线，美国市场这一代采用混合动力。丰田北卡罗来纳州电池基地则在 2025 年 6 月开始发货。这样的时间差很重要，不能用后来投产的工厂解释更早下线车辆的电池来源。','芝加哥联储对 2023 年北美装配活动的研究发现，美国汽车走廊生产了北美燃油车的 51.4%、普通混动车的 72.8%，却只占纯电动车的 28.8%。这组数字按辆计，研究边界跨越国界，也和按州核算增加值不同。','技术变化会改变所需部件与技能，而原有的交通、供应商和熟练工人又影响新厂选址。要判断究竟是旧基地转型还是产能迁移，还要追踪新增工厂、停产产线和当地就业。','丰田 乔治敦工厂 北卡电池厂 技术 劳动力',[12,13,14]],
['回到美国经济','这辆车最后留在了哪些地方？','在家庭里，它留下出行能力、维修费用和可能持续多年的债务。在企业里，它留下销售回款、对上游的下一张订单和一套仍在折旧的设备。在城市里，工资、通勤与土地使用把工厂和周围的服务业联系起来。','拉远到全国，2025 年美国 GDP 约 30.86 万亿美元，机动车相关制造增加值约占 0.60%。这只是本行业直接创造的价值。铝材、运输、金融与零售另有归属。要计算整个产业链的国内贡献，需要沿投入产出表识别中间品、进口和最终需求，避免重复。','换一个问题，边界还会变。要判断一场火灾会让谁失去工时，应追查班次和替代产线；要研究高利率如何影响家庭，则要沿贷款、收入和还款计划展开。你可以从下面的入口带着这个区别，回到美国经济的其他部分。','全国 收入 家庭 政府 贸易 金融 财富',[0,18,19]]];
const sectors=['全部行业','农林渔猎','采矿与油气开采','公用事业','建筑','制造','批发','零售','运输与仓储','信息','金融与保险','房地产与租赁','专业、科学与技术服务','公司管理','行政支持与废弃物管理','教育服务','医疗与社会援助','艺术娱乐与休闲','住宿与餐饮','其他服务','政府与政府企业'];
const panel={"US":[[23745848,26059709,27825886,29380991,30861292],[230681,293470,269201,248060,255926],[337022,466847,425074,411637,398662],[393068,440197,478757,477342,507741],[1012165,1112714,1213431,1310461,1340017],[2417675,2668223,2797562,2882537,2930097],[1415242,1594728,1702621,1757491,1952420],[1538166,1648557,1715605,1766010,1810361],[779847,912238,934336,975082,1008931],[1312785,1382623,1515510,1652042,1766412],[1868554,1981884,2264677,2433826,2687634],[3152861,3472404,3747106,4002999,4234142],[1887033,2057145,2200531,2336776,2465150],[445699,480145,505119,541453,558559],[740219,837213,863368,891692,919944],[269911,296765,317644,339733,353221],[1734408,1863223,2019386,2184965,2327196],[215968,264282,282010,302325,321256],[696382,806004,892725,934638,965347],[484630,549792,574785,615849,629714],[2813532,2931256,3106439,3316072,3428566]],"AL":[[260176.2,286770.7,308591.9,323404.8,339035.1],[2877.9,4222.1,3231.9,3289.3,3291.7],[2002.5,2801.8,2546,2795.9,3161.7],[7466,8402,9016.4,9061.9,9878.6],[11854.4,12980.1,14375.6,15737.5,16294.5],[40407.2,45164.5,47756.8,48662.2,49534.1],[16404.2,17857.8,19055.5,19930.3,21802.2],[20323.4,21552.5,22584.2,23010,23655.3],[7801.9,8835.5,8757.4,8636.7,8752.7],[5477.2,6148.6,6934.2,7118.6,7410.3],[14342.3,16344.4,19130.7,21525,22450.1],[29249.3,32005.2,36352.7,38484.7,41324.3],[16256.3,17985.2,20063.7,21197,22318.5],[2299.5,2462.2,2619.5,2777.9,2888.1],[7154.6,7978.2,8402.7,8384.7,8706.6],[1290.2,1412.5,1526.9,1560.1,1622.1],[19010.7,20029.8,21677.1,22850.4,23683.5],[919.7,1156.5,1218.6,1256.5,1382.3],[7484,8320.7,9172.5,9568.3,10062.5],[6306.9,7279.8,7551.2,7881.5,8154.6],[41248,43831.5,46618.1,49676.3,52661.4]],"AK":[[59364.2,66384.4,66922.7,69130.8,73634.8],[386.2,534.9,555.8,504.2,488.1],[10332.5,13088.8,9365.5,8777.2,10574.2],[1076.4,1158,1279.6,1317.3,1387.7],[2715.6,2822.7,3250.4,3836.6,4071],[1448.5,1546.1,1517.7,1423.5,1462.5],[1598.4,1732.1,1691.9,1631.4,2107.1],[3020.8,3211,3343.2,3455.4,3551.4],[7454.6,8823.8,9407,9819.5,10142],[1421.5,1437.6,1643.1,1717.6,1703.7],[1301.5,1439.4,1589.4,1672.8,1822.9],[5819.8,6203.6,6798.7,6952.1,7184.6],[1934.1,2094.3,2327.1,2496.4,2575],[null,null,null,null,570.5],[1064.5,1184.2,1274.7,1405.5,1484.7],[null,null,null,null,236.6],[4839.8,5137.6,5496,5915.5,6310.4],[299.9,386,430.4,489.5,515.4],[1591.8,1945.9,2402.2,2466.4,2520.9],[1012.3,1126.7,1195.5,1303.9,1317],[11449.2,11850.3,12655.3,13193.2,13609.1]],"AZ":[[439485,488142,529571.2,566779.2,592103],[1967.9,3215.5,2769.3,2648.9,2848.3],[7294.2,6879.9,6161.4,6037.2,6669.8],[9620.4,9889,10573.3,10342.6,10833.3],[23678.5,28290.2,32934.3,37267.5,37331.5],[40195.4,42258.1,41746.6,43227.5,44048.4],[23018.5,26326.8,29775,31493.4,33355.3],[34022.2,37064.5,38417.8,40548.6,42318.9],[14644.6,17945.3,17844.7,18605.9,19087.2],[15971.1,16623.6,18833.1,19722.1,19775.9],[32074.3,34501.1,44502.4,53228.4,58066.4],[69501.1,80643.4,88670.1,93260.6,99974.7],[24989.4,27996.3,29634.8,31620.9,33679.3],[5628,6715.7,7696.3,7964,8343.2],[19464.6,21752.5,22907.1,23924.2,24110],[4725.8,5365.9,5733.2,6125.9,6378.3],[35822.5,39156,43547.4,47477.8,50257.2],[2967.6,3886.4,4718.2,5328.2,5515.3],[15179.6,17612.8,19246.7,20109.8,20711.3],[8574.1,9592,10216.6,10955.5,11070.2],[50145.3,52426.9,53642.9,56890.4,57728.5]],"AR":[[153329.7,167035.4,177583.1,188650.1,195988.2],[3714.5,5542.9,4499.7,4972.9,4128.8],[872.6,1037.4,947,864.8,791.7],[4154.3,4574.3,4924,4985,5427],[5947.5,6652.6,7641,8502.3,8457.5],[23183.8,23531.6,24668.4,25180.6,25140.5],[12060.2,13437,14790.7,15459.2,15591.3],[12428.2,13352.5,14025,14657,14894.9],[7085.9,8165,7817.2,8033.3,8375.7],[2898.3,3305.9,3688,3865.4,3939],[7601.7,8476.9,9906.8,10800.1,12295.4],[15785.1,16966,18867.2,20484.1,21661.6],[5481.4,6144.5,6700.9,7262.7,7726.2],[6351.3,6979.7,7366,8752.8,10631.9],[4503.2,5080.2,5316.3,5725.7,6012.2],[869,965.4,1061.2,1116.4,1170.1],[12769.6,13783.3,14890.5,15936.7,16773.5],[753.2,968.7,1068.3,1145.7,1185.9],[4642.8,5041,5346,5510.8,5715.2],[3486.6,3869.4,4077.4,4336.1,4516.2],[18740.4,19161.2,19981.5,21058.4,21553.7]],"CA":[[3435095.5,3623524.5,3820394.5,4054078,4297449.8],[44168.2,49568.4,48116.4,50698.7,50665.9],[10030.1,12260.3,11008.5,10333.3,9422.5],[47361,53431.2,60281,62045.8,63584.1],[131450.1,142017.2,148797.5,153642,152893.5],[360353.4,361595.6,369073.9,376748.2,390527.9],[183886.9,202903.9,206561.6,211879.3,263056.1],[199692.9,214912.4,217758.9,224643,230750.1],[107782.5,122414.2,122678.4,124606.3,123504.4],[364977.9,365981.8,401177.9,457524.7,508404.7],[193163.5,180391.3,195782.9,195033.8,219085.5],[469661.2,504010.5,543016.3,575617,598938.5],[339208.6,352583.5,367084.2,392705.4,420946.3],[57929.7,64449.7,69597,84743.5,87267.2],[104306.3,117788.4,116471.5,116951.5,118802.5],[33959.8,38218.4,41099.5,44415.1,45967],[221030.4,235258.3,254917.4,280694.7,300252.9],[38881,50292.9,49519.5,52284.4,53156.4],[98499,106734.6,117283.1,123102.6,126929],[58771.7,67240.7,71315.5,76447.1,77313.5],[369981.5,381471.1,408853.3,439961.7,455981.8]],"CO":[[444363.7,498483.4,528959,551744.9,574863.9],[3077.1,3461.5,3401.2,2792.6,2982.7],[16032.3,22120.9,19324.2,17972.8,17411.3],[6244.3,6234.7,6742,6365.9,6430.4],[26296.1,29122.6,30866.8,32571,32657.1],[25942.7,28541.2,27865.6,28645.8,29074.4],[25069.4,28051.3,30517.3,31559.4,31851.3],[26715.6,29396.5,30661.4,31247.7,31756.5],[13611.5,17040.1,18211.8,19174.8,19809],[27509.9,30190.8,32683.8,35116.2,36605],[24396,26352.2,28229.8,29425.7,33097.9],[68096,75901.6,81419.9,85932.9,90823.8],[46114.9,51930.5,57666.5,60981.8,65638.5],[9209.3,9484.5,9878.3,10831.4,10980.4],[13139.7,14947.6,15429,15941.3,16220.2],[3702.3,4218,4547.5,4668.2,4783.1],[26797.8,28955.9,31597,33513.1,36666.4],[5551.7,7108,7877.1,8223.4,8900.4],[15335.7,19492.4,20761.3,20432,20959.6],[9987.4,11275.6,11932.4,12972.3,13220.6],[51534.1,54657.6,59345.9,63376.4,64995.5]],"CT":[[298045.7,322657.9,342876.2,362149.6,382595.5],[398.9,536.2,435.5,390.4,341.8],[145.6,142.5,180.3,240,168.7],[4966.2,5185.2,5757.2,5804.4,6218.4],[8195.4,9028.4,9753.6,10577.9,10647.8],[35642.5,38771.2,38082,38402.6,40154],[16008,18261.9,19354.6,20039.1,20368.2],[17915.5,18899.1,19891.3,20089.9,20768.4],[6492.8,7227.2,7560.2,7947.5,8010.3],[16790.4,17259.7,18630.9,19687.9,20459.6],[39828.3,43669.2,52986.6,56089.4,62755.4],[40314,42821.6,43148.4,47786.1,50237.3],[21026,23020,24299.9,25918.9,27638.1],[6287.6,7109.9,7248.2,8049.8,8328.9],[8267,9258.8,9639.2,10177.3,10931.1],[6880.1,7505.2,8021.7,8607.9,9128.1],[24802.3,26670.1,28518.1,30380.7,32494.8],[3198.3,3544.5,3356.2,3440.2,3657.6],[7086.1,7970.8,8411.1,9034,9459],[5505,6123.2,6302.5,6951.7,7147.8],[28295.8,29653.1,31298.8,32533.7,33680.2]],"DE":[[87237.4,101841.1,109426.5,111868.6,121940],[648.4,1234,787.8,857.5,741.1],[null,null,null,null,8.4],[1284.1,1450.6,1602.4,1610.7,1704.5],[3167.2,3353.6,3676.7,3980.9,3999.7],[5645.5,6841.2,7527,8433.7,8457.4],[2370.7,2813.6,2984.2,3177.4,3323.1],[3788.6,4071.9,4324.6,4427,4549.9],[1697.1,2123.1,2120.3,2134.2,2276.4],[1171.2,1288.5,1357.6,1525.2,1568],[21607,27222,32620.7,35258.8,41915.4],[17769.6,20950.8,20745.7,16311.3,17228],[5638.7,5962.9,6213,6773.1,7376.3],[1835.4,2073.6,1959.4,2032.2,2088.1],[2277.7,2689,2688,2811.2,2872.5],[null,null,null,null,575.9],[6221.4,6738,7297.6,8027.5,8764.8],[null,null,null,null,576.4],[1917.9,2145.4,2284.8,2368.5,2428],[1138.4,1272.8,1344.8,1471.1,1481.3],[8195.2,8595.7,8834.8,9567.6,10004.8]],"DC":[[157539.2,166191.9,174768.4,186529.1,192975.4],[null,null,null,null,2],[null,null,null,null,0],[1682.8,1712.7,1572.9,1688.6,1867.2],[1834.7,1897.7,1991.8,1993,1970.4],[357.8,383.9,360.5,355,349.2],[1662.7,1892.9,2086,2355.6,2627.3],[1770.6,1940.5,2109.7,2247.9,2313.5],[null,null,null,null,867.3],[10757.8,10737.7,11396.6,12676.7,14143.3],[7076.4,7472.7,7836.7,8916.2,10616.3],[14502.6,15493.8,15987.2,17265.3,17211.1],[32810.3,34539.4,36584.5,38884.6,39664.8],[996.7,1153,1094.6,1180.8,1225.1],[3837.5,4400.1,4780.8,4949.5,5331.7],[4640.6,4990.7,5508.2,5964.1,6186],[7183.1,7524.6,8098.7,8697.2,9161.1],[1073.8,1291.3,1516,1644.8,1697.7],[4266.5,5671.2,6319.2,6709.2,6804.3],[11224.4,11666.6,12176.8,12761.2,12810.5],[51343.9,52772.2,54596.6,57429.8,58126.6]],"FL":[[1299105.6,1471841.8,1610290.6,1706233.9,1805620.2],[7232.5,7878.8,9002.6,7555.6,8330.6],[1209.1,1339.6,1359.8,1662.9,1664],[24158.5,27450.6,32931.4,30203.7,31970.2],[71598.2,78947.1,88235.7,96711.9,99130],[62117.3,72217.2,79096.5,83562,87429.9],[90026.3,100111.6,111056,115805.1,122469.6],[106137.6,118060.1,124734,127946.3,131883.5],[43687.1,57496.8,59946.9,61832.9,64382.7],[46908.2,52611.1,58049.8,63070.3,66175.2],[80428.4,85649.6,99668,106580.5,116902.6],[243306.3,280213.7,320425,345283.9,372864.1],[102473.6,117505,127509.9,136498.3,145948.8],[20399.5,23001.1,25344.1,26188.5,28170.5],[52052.2,60760.8,64343.3,66928.2,69564.5],[11701.4,13326.4,14717.6,15377.2,16117.6],[103240.8,113484.7,125311.5,135169.3,145515.9],[17132.6,21504.2,23961.6,25603.1,27765.8],[55229,65695.5,71626,74886.5,78817.8],[31555.5,36448.6,37403,40134.1,40817.9],[128511.7,138139.4,135568,145233.7,149699]],"GA":[[709126.6,789974.9,841414.9,884844.7,936086.7],[4146.5,6493,4924.4,5600.6,4528.6],[1942.8,2281.4,1801,1862.6,1855.4],[12895.7,14479.1,14484.2,14515.7,15737.4],[34683.6,39047.8,42395.8,45954,47478.9],[70658,76252.8,84028.2,86686.4,87862.5],[54022.2,61947.3,64012.6,65916.8,77641.1],[45496.9,49746.5,52329.9,53026.9,54002.2],[26006.6,33690.9,35924.1,36087.4,36997.6],[53607.3,53151.7,52330.1,56621.3,56545.7],[55515.5,63673.6,74201.3,79340.8,91801.7],[96844.6,108676.3,115946.3,123596,132219.5],[48795.9,55475.9,59773.4,63826.4,67189.8],[14461.9,16580.3,17174.2,17918.7,17730.8],[25804.9,29558,29390.1,28747.8,29227.4],[7248,8172,8851.7,9570.9,10089.9],[44859.7,49035.9,54093,59239.8,64476.2],[3840.8,4723,5596.8,6614.3,6933.3],[19190.3,23425.3,25888.2,24991.8,25754.7],[11928.4,14076.5,14724.7,15594.6,15959.1],[77176.7,79487.8,83545,89131.9,92055]],"HI":[[93815.5,104388.9,111463,117563,123163.8],[479.3,619.2,566.2,573.8,553.9],[81.2,84.5,81.3,92.6,96.2],[2069.8,2531.2,2697,2608.5,2609.9],[5627.8,5782.3,6358,7141.2,7344.6],[1522.7,1798.4,2120.9,2302.3,2237.4],[2986.6,3331.9,3478.3,3672.1,3923.7],[6767.2,8048.7,8392.1,8518,8777.7],[4252.2,5605.4,6128.5,6288.1,7029.9],[2347.5,2616.6,2762.4,2858.4,2770.2],[3962.3,4319.6,4777.5,5373.5,5825.6],[17206.1,18350.3,19408.7,19926.2,20595.8],[4263.3,4639.1,4988.1,5294,5579.5],[1114.3,1264,1320.6,1338.2,1390],[2646.5,3031.7,3258.6,3424.5,3587.6],[1015.6,1104.7,1139,1232.7,1311.9],[7152.6,7552.7,8137.5,8647.1,9084.2],[984.7,1303.7,1331.7,1388.2,1486.1],[7547,9876.9,10696.6,11253.3,11798.7],[2215.7,2508.1,2624.4,2796.1,2897.7],[19573.2,20020,21195.6,22834.5,24263.3]],"ID":[[101587,113675.8,121697.5,129692.6,137401.9],[3996.8,5818.5,5200.5,5010.6,5412.5],[988.1,833.3,1212.9,1551.5,1955],[1639.4,1799.4,1920.5,1894.5,2021.9],[6070.9,7039.9,7602.4,8479.7,9126.1],[9570.4,10565.4,11847.2,12789.9,13311.3],[7372.1,8002.7,8704.5,9289,9418.7],[10408,10705.3,10296.9,10467.3,10692.8],[3193.6,3638.1,3576.9,3709.4,3820],[2036.9,2640.3,3075.8,3273.7,3373.9],[5087.3,5567.1,6087.5,6465.1,7470.5],[13500.6,15508.5,17263.8,18696.9,20337.6],[6036.4,6801.9,7661.3,8293.5,8856.1],[1141.1,1263.2,1443.9,1595.2,1733.8],[3807.1,4264.2,4303.1,4544,4735.9],[829,964.9,1034.3,1094.7,1133],[8022.5,8834.3,9596,10968.2,11783.9],[798,916.7,1014.1,1061.3,1106.4],[3398.9,3897.9,4194.1,4133.4,4249.7],[2020,2321.5,2323.8,2550.6,2628.3],[11670.1,12292.9,13337.8,13824.2,14234.5]],"IL":[[960015.2,1047918.8,1118158.2,1175753.7,1240982.7],[11441.3,14294.8,11915.9,10190.2,9522.2],[1490.5,1898.8,2108.5,1826,1702.4],[17116.2,20761.5,21861.5,21283.2,22858.7],[33166.9,35439.1,38543.5,41749.6,42521.5],[115274.6,127706.9,135502.5,139399.2,140264.2],[77412.8,86789.8,91321,92934.4,105017.8],[56417.2,61044.4,63205.4,63947.1,65823.6],[39158.3,46438.8,46187.9,47732.3,49276.1],[35634.6,39336.3,43699.3,47740.2,52106.9],[87634.6,91584.7,109654.6,120387,136822.1],[126620.8,134062.6,142177.2,151203.4,158956.3],[83327.8,90096,94822.3,98898.9,103470.7],[15904.9,15597.6,16061.5,17117.2,16853.5],[33925.3,38402,38951.1,39716.6,40606.3],[12863.2,14065.9,14907,15904.5,16662.4],[67917.4,73298.9,78731.8,85539,91344.2],[8755.1,10439.9,12173.9,13017.6,13937.6],[25833.8,30837.3,33520.3,35892.8,36919],[20210.7,23227.5,24368.1,25779,26470.5],[89909.4,92596,98445.1,105495.6,109846.5]],"IN":[[427141.8,467210.6,492828.3,520817.5,542457.6],[6891,8656.8,7685.3,6166.7,7129.4],[1352,1792.9,1876.7,1878.8,1823.7],[7876.3,8681.9,8558,8477.7,8681.6],[19795.2,21931.5,24319.6,26914.8,28305.2],[108284.1,117201.4,119965.3,126256.2,129367.3],[25213,28517.6,30841.7,32144.9,34532.2],[27064.7,29103.6,29982.7,30703.9,31344.5],[17142.7,19305.6,19285.3,19830.7,20250.2],[6715.9,6980.2,7834.7,8407.4,8694.2],[23209.8,25450.8,30074.8,31681.1,33828.8],[43806.7,47441.7,50938.4,55257.6,58641.5],[19837.6,22364.8,24614.9,27223.1,27860.3],[5295,5749.7,5783.4,5935.6,6188.7],[12904.4,14413.7,14556.8,14185,14496.2],[3918.1,4319.1,4586.4,5005,5269.1],[35385.1,38240.4,40311.5,43402,45646.9],[4196.1,4782.1,5198.4,5656.9,6071.5],[11146.1,12459,14069.7,15506.6,15929.2],[9307.7,10409.3,10896.2,11779.6,12139],[37791.8,39415.9,40955.6,43862.9,44815]],"IA":[[220807.3,242872.4,255527.9,265087.3,271937.2],[13577.2,19536.4,14655.3,13489.4,14104.3],[585.4,468.1,486.7,392.4,441.7],[3889.7,4166.2,4279.4,4231.6,4265.1],[9462.2,10394.1,11253.4,12123,12342.3],[37068.4,41402,43965.7,46043.1,45661.9],[13350.8,14692.8,16018.1,16336.6,16238.3],[13239.2,14164.4,14556.8,14998.6,15359.1],[7799.3,8505.4,8358.3,8531.7,8642.8],[5093.2,5563.6,6299.9,6697,6866.8],[32264,33412,39113.3,40644.7,42731.1],[19547.7,20958.9,22383.3,23030.6,23859.5],[7424.6,8108.3,8959.8,9472.9,9955.2],[3104.4,3589.1,3780.3,4033.9,4261.3],[4528.5,5111.6,5248.7,5449,5463.4],[1751.6,1854.4,1881.9,1954.1,2040.3],[13637,14454.8,15311,16120.1,16972.9],[1740.7,1889.6,1965.8,2159.8,2272.2],[4733.4,5294.9,5692.3,5924.9,6083.6],[4353.3,4839.5,4983.5,5378.4,5552.5],[23656.7,24466.5,26334.5,28075.3,28822.8]],"KS":[[188005.6,213840.7,217691.4,224122.1,232106.7],[6918.5,6774.8,8307,7033.8,7023.3],[1326.2,1621,1346.3,1234.4,1137.3],[3310.8,3768.6,4099.1,4068.2,4244.7],[7695.7,8155.2,9135,10295.1,10692.5],[26491.2,33628.8,34646.9,34499.4,35138.6],[12499.7,13514.5,14034.4,14474.5,16047.8],[12669,13430.8,13957.9,14091.4,14442.1],[8178.5,9014.3,9144.4,9322.1,9585.6],[6734.3,10878.6,6885.8,6149,6150.7],[10664.7,10608.1,12202.3,12657.9,14315.2],[22303,28345.9,23332.7,24901.2,26419.3],[10253.7,11274,12553.4,13452.8,13963.8],[3591.7,4051.1,4188.1,4205.1,4272.2],[5873,6645.1,6672.1,7047,7206.2],[1128.8,1158.2,1192.9,1356.5,1426.8],[14512.5,15517.2,16698.5,17902.6,19015.4],[830.1,1020.7,1119.4,1202,1293.6],[4608.9,5073.2,6175.2,6317.8,6448.9],[4344,4691.4,4944,5291.1,5552.6],[23997.2,24563.2,26343.5,27959.5,28643.8]],"KY":[[238136.6,261985.2,284546.9,296708.8,313566.3],[3922.7,4950.7,4249.5,3577,3746.6],[1877.3,2612.7,2673.4,2480.8,2451.7],[4534.4,5199.2,5253.2,5193,5292.1],[9044.3,10106.1,11361.5,12626.7,12392.8],[38423,43035.1,47761.5,49792,49307.9],[17607.9,19783.1,21546.5,22588.4,25329.7],[16484.9,17591.7,18705.7,19210.9,19797.9],[13890.6,15543.9,15514.4,15756.5,16024.5],[5673.1,6157.7,6632.6,6759.7,7008.5],[13148.7,13942.6,16259.2,16732,23483.2],[25572.4,28147.3,31431,33158.8,35203.5],[null,null,null,null,null],[3095,3314.5,3614.7,3463.4,3466.1],[7593.2,8470.7,8764.6,9042.1,9388.7],[1472.9,1572.1,1641.1,1721,1787.6],[21545.9,23300.3,25137.2,26582.2,28327.6],[1209.9,1504.9,1644.7,1735,1802.9],[7822.7,8532.7,9754.5,10280.9,10518],[5155.9,5767.4,6088.7,6564.6,6629.1],[30014.8,31267.6,34120.5,36441.8,38002.5]],"LA":[[272353.6,306666.9,319425.4,330443.7,342321.2],[2134.1,2099.4,2185.7,2341.7,2417.6],[10059.1,14302.5,13448.9,11982.9,11477.2],[5837.8,6796.6,6823.5,6628.6,7450.6],[15801.1,16406.9,18342,20797.5,20700.4],[50707.4,63228.3,61503.2,61866.5,62325.2],[14452.4,16477.3,17024.5,17447.9,18848.2],[20635.7,21749.1,21881.7,22185.3,23076.1],[10811.8,11610.9,12692.3,13684.9,14407.5],[5004,5996.1,5500.3,6045.2,5868.4],[12312.3,13727.2,16022.6,16391.6,18001.5],[30850.4,32689.3,34542.9,35594.5,37415.6],[12218.6,13747.3,14978.5,16137.9,16927.3],[2767.1,2956.4,3050.2,3356.4,3605.9],[7618.6,8470.5,8441.3,9266.4,9605.8],[2870.3,3141.7,3372.7,3550.9,3715.4],[21286,22964.9,24707.2,26074.8,27533.2],[2634.9,2982.8,3297.2,3419.4,3675.9],[8180.5,9478.8,10949.4,10807.2,11225.8],[5480.3,6283.2,6544.6,6830.9,7038.8],[30691.4,31557.6,34116.8,36033.2,37005.2]],"ME":[[78551.8,85418.5,92208.9,97406.2,101726.2],[1004.6,1207.7,1107.9,1189.3,1198.3],[61.8,45.7,51.1,83,78.1],[1187.9,1447,1714.9,1626.3,1828.8],[2748.1,3004.5,3342.1,3728.3,3803.4],[7801.9,8091.4,7928.7,7983.3,8252.2],[4114.6,4466.3,4669.4,4799.1,5166.1],[7256.4,7791.8,8197.6,8458.5,8666.3],[1741.1,1922.7,1872.4,1914.2,1986.2],[1447.1,1596.9,1914.6,2172.9,2249.9],[4980,5393.4,6702,7195.3,7670.2],[11998,13042.7,14224.6,14852.3,15610.5],[4597.2,5128.1,5772.2,6302.8,6504.5],[2045.7,2234.6,2473.8,2750.2,2947.9],[2263.8,2719.6,2632.6,2716.5,2712.6],[1127.9,1204.5,1316.9,1438.6,1515.2],[8841.8,9322.8,9940.8,10772.9,11425.1],[760.3,947.8,985.8,1049.1,1131.5],[3339.6,3883.3,4729,4822.3,4951.8],[1673.2,1877.5,1955.4,2156.5,2223],[9561.1,10090.1,10676.9,11394.9,11804.6]],"MD":[[448753.1,482565.9,512044.8,545117.5,567018.5],[1274.3,1957.8,1279.4,1106.4,1313.7],[296.6,294.7,323.8,355.6,388.6],[6829.9,7351.2,8270.2,8410.1,9184.6],[26600.8,28758.9,30478.1,32721,33232.6],[24591.3,25913.6,27980.4,28909.4,30158.7],[20174.5,22678,24195.2,24824.3,29537.2],[25391.8,27043.8,28934.7,30031.9,30792],[10539.6,11934.6,11590.2,12355.8,12824.4],[18131.3,19439.8,21641.9,21388.3,22699],[22339.7,21682.8,22744.5,24795.6,26168.5],[68257,73640.9,77577.6,84483.4,88713.7],[47085,49687.5,52624.5,55387.5,56363.4],[4739.2,5040.7,5313.7,5707.8,5691.7],[14249.3,15938.1,16093.5,17242,17303],[6717.2,7238.5,7589.7,8049.7,8330.2],[33293.5,35261,38069.5,41522.2,43895],[4099.7,4705,5805.1,6315.7,6964.9],[11522.8,13607.8,14996.4,15964.2,16251.8],[9931.1,11147,11931.6,12794.2,13284.7],[92688.4,99244,104604.8,112752.5,113920.9]],"MA":[[649927.9,696836.9,736568.9,781331.8,813590.5],[952.6,1131.8,944.8,893,869.6],[136,126.1,189.3,425.7,438.4],[13193.6,13732.6,13137.5,10624,11448.7],[24995.2,26853.6,28376.9,29746.5,29567.2],[53834.9,59561.1,62336.7,65634.2,67984.9],[31620.8,34706.8,36354.3,36740.9,37285.8],[30564.1,31658.4,32914.3,33820.8,34207.8],[12608.7,13674.2,14698.3,15803.3,17858.8],[37502.4,40596.6,45553.5,50124.1,54565.8],[57145.3,58791.3,63086.3,69703.1,74722.5],[88952.6,96987.3,103703.7,109671.4,114659.7],[96672.9,101697.2,105255,110047.4,112656.7],[13527.5,13724,14266,16357.7,17485],[18131.5,20435,20660,22427.2,22049.8],[17906,19566.2,20864.9,22167.4,22581],[59120.4,62324.2,66369.7,70897.2,74701.2],[5682,6530.6,7046.5,7344.6,7840.1],[16745.4,20907.7,23666,25563,26384.8],[11988.2,13580,14053.5,15162.4,15474.7],[58648,60252.4,63091.8,68177.9,70808]],"MI":[[571663,623922.9,676422.3,702412.7,733887.1],[4978.9,6016.8,6119.6,5016.4,6018.8],[1734.8,1827.8,2059.6,1628.3,1493.6],[11859.5,12563,13101.1,12831.8,13768],[21327.9,23911.8,26591.1,29418.2,30594.2],[92939.2,103894.1,114156,115600,113223],[39395.2,42954.9,46798.7,48260.5,55645.5],[41714.1,44944.5,47002.9,47509.9,49226.8],[16921.1,19778.1,20529.3,20726.1,21249.9],[14951.5,16741.2,18678.4,19525.6,20266.3],[31278.9,32179.6,37280.3,38063.8,42366.6],[77888,84132.8,92709.7,97272.2,101082],[45430.7,50204.4,54102.1,56395.7,57960.3],[12386.4,13116.1,13339.6,13127.1,13430.6],[18893.8,20964.9,21558.5,21979.6,22022.7],[4092.1,4496.3,4802.2,5142.8,5401.1],[48085.6,51101.7,54338.5,58261.5,61826],[4163.4,5005.3,5446.9,5905.9,6640.7],[14453,17265.2,20172.7,20435.3,21279.8],[13019.7,14872.4,15537.1,16672.2,17410],[58862.6,60845.9,66120.1,70371.1,73497.6]],"MN":[[413512.3,453724.8,479586.8,497205.9,515116.4],[8326.2,12080.4,9114.1,7339,8010.3],[1895.5,2089.5,2878.3,2367.3,1623.2],[6737.8,7285.7,8025.7,8094.9,8477.2],[20031.2,21350.9,23484.4,25272.8,25996.3],[48316.1,54042.7,56559.3,57778.3,58003.1],[30430.5,34312.6,37156.2,37413.6,39091.5],[24688.9,26543.1,27750,28813.3,29160.5],[12533.9,15268.7,15730.4,15964,16523.2],[14751.3,14463.5,15700.4,15842.4,16262.7],[35737.6,38074.8,43436.7,44656,46831.6],[50241.4,55963.4,58222,61670.2,64950.5],[28793.4,31343.6,33320.2,34862.6,36636.2],[16021.3,16539,16493.7,16726.4,16974.6],[10489.3,11602.8,11776.7,11758.8,12072.4],[3919.5,4201.2,4377.5,4539.1,4662.8],[39522.3,41840.3,44877.1,48373.8,51851.5],[3495.2,4211.3,4476,5193.6,5654.1],[9376,11056.9,12139.8,12751.1,13120],[8692.6,9774.9,10191.5,10938.4,11203],[39466.9,41675.1,44170.1,47429,49170.3]],"MS":[[130574.8,141226,151254.3,156405.5,162824.8],[2974.7,3812.8,3255.6,3279.6,2993.9],[822.9,1015.7,1007.9,878.2,805.7],[3772.7,4185.3,4586.4,4608.1,5022.2],[4351.6,4635.6,5272.7,5732.9,6076.2],[20631.4,22032.4,24784.1,24275.5,24198.4],[6888.1,7495.2,8006.4,8399.9,8582.4],[11880.8,12441.3,12677,12946,13370.5],[5489.8,6202.5,6210.1,6328.5,6562.3],[2773.5,2706.4,2732.3,2760.2,2813.2],[6185.6,6607,7856.2,8511.1,9579.6],[14188.8,15840,17476.3,18892.9,20027.5],[4097.4,4689.3,5201.4,5620.1,6080.9],[1501.5,1690.9,1661.5,1649.1,1772.4],[3759.8,4021,4175.9,4313.8,4505.7],[797.3,893.8,946.6,997.5,1050.8],[9622.9,10408.7,11040.5,11746.8,12453.3],[null,null,null,null,932.3],[5331.5,5959.2,6250.4,6168.6,6339.2],[2883,3318.7,3378.5,3474.2,3625.8],[21896.5,22405.8,23892,24958.4,26032.6]],"MO":[[366537.7,397959.3,432264.7,455774.8,475377.3],[4839.2,6987.2,6558.7,5533.2,5709.6],[1253.8,1095.1,1074.5,1072.7,1143.8],[6159.7,6759.1,7169.8,7230.5,7697.7],[16769.1,18128.3,20102.6,21980.9,22640.3],[40931.5,43975.8,48710.3,50126.1,50887.2],[25963.5,29078.8,30694.8,31847.7,33163.1],[25440.6,27122.6,29138.3,30226.6,30883.7],[13613.6,15562.3,15347.2,15378.4,15640.7],[12125.7,12904.3,15106.4,17156.6,17794.8],[28267.4,29526.2,35768.2,39252.8,43656.7],[42925.1,48877.5,52790.9,56949,60264.9],[27220.7,28849,30154.6,31074.6,32473.9],[9291.3,9837,10452.8,10350.9,10695],[11124.5,12361.4,13007.3,13407.7,13708.7],[4539.1,4935.7,5010.5,5248.8,5438.6],[32422.6,34656.3,38569.7,41767.1,44201.1],[3791.1,4503.8,4785.7,5100,5313.9],[10615.3,12004.9,13441.1,13911.7,14337.4],[8489.9,9469.6,9927.7,10730.9,10968.1],[40754.1,41324.6,44453.6,47428.4,48758.2]],"MT":[[60000.3,68643,74189.6,77191.2,80945.2],[1444,2910.4,2946.9,2308.5,2486.2],[2213.3,2633.8,2641.7,2261.8,2307.6],[1212.6,1321.8,1496.1,1495.7,1570.8],[3605.5,4284.7,4609.6,5034,5111],[3148.4,4367.6,4584.5,4467.8,4070.2],[3455.4,3835.5,4206.1,4454.8,4583.5],[4618.7,5041.8,5337.3,5577.9,5782.2],[2693.4,3027.6,3032.2,3166.6,3153.1],[1508.2,1614.3,1925.5,2027.6,2494.8],[3151.9,3563.4,3958.8,4175.9,4895.4],[8377,9336.2,10346.6,10935.8,11793.4],[3363,3928.4,4481,4945.7,5267.8],[null,null,null,null,340.1],[1437.1,1724.9,1818.4,1987.9,2134.6],[null,null,null,null,430.1],[5986.8,6441.1,6989.6,7480.1,7920],[865.2,842.1,872.7,962.9,1021.5],[2533.3,2962.4,3440,3579.1,3712.6],[1349,1543.6,1602.7,1802.3,1813.8],[8421.7,8618.9,9220.9,9787.2,10056.3]],"NE":[[151621.6,167252.7,188815,197609.9,206616.2],[10465.7,10178.7,12157.2,9955,10597.2],[265,287.5,284.1,181.6,189.9],[3105,4609.7,7268.1,6717.7,6839.5],[6548.8,7296.8,8471.1,9390.9,9635],[17768.5,18644.1,18733.6,19310.9,19079],[9027,10772.1,12657.1,13149.5,13093.7],[8624.4,9273.4,9602.6,9906.8,10127.3],[10430.7,11263.5,10662.8,10535,10350.5],[4539.3,4994,5681.6,6281,6770],[17880.3,22041.4,31033.3,34810.1,39530.5],[13541.4,14395.5,15306.5,16771.9,17572.5],[6480.2,7105.9,7499.9,7863.8,8492.8],[null,null,null,null,null],[3854,4428.2,4927,4923.4,4732],[1021,1060,1108.3,1182.8,1215.2],[10778.3,11633,12409,13411.1,14298.2],[733.5,859.6,959.5,1049.9,1131],[3190,3610.6,3987.9,4345.5,4580.9],[3083,3349.6,3485.2,3795.3,3938.9],[17409.2,18267.1,19232.8,20600.8,21111.1]],"NV":[[201406.7,231901.8,252431.7,267804,281376.7],[427.7,666.7,455.1,485.4,551.2],[5158,4655.4,4614.2,5299.5,6389.2],[2634.7,3546.6,3937.5,3560.8,3304.5],[16010.7,17975.7,20421.5,20683,21733.4],[8730.4,10222.3,11105.8,11870.7,12290.4],[8697.1,9984.9,10942,11346.3,11944.3],[15883.1,17576.7,17986.7,18177.5,18453.4],[8676.8,10853.4,11327.2,11889.4,12134.6],[6232,6121.4,7418.3,9139.7,9944.6],[11387.5,12787.8,15228.4,15806.8,18164.2],[30163.2,34575,37104.2,40209.5,42596.7],[10191.7,11538.9,12826.8,13939.5,15070.8],[5659.3,6480.2,6772.4,7348.9,8095.2],[6602.7,7999.9,8444.5,8781.3,9133.4],[1131,1321.3,1449.7,1535.5,1583.7],[12317.1,13455,14581.2,15647.7,16643.6],[5127.4,5938.2,6681.5,7504.4,8054.1],[22373,30114.3,33716.4,34271.4,34276.4],[3451.8,4256.6,4363.6,4607.5,4581.7],[20551.4,21831.3,23054.9,25699.3,26431.4]],"NH":[[100022.6,107866.5,115980.4,122576.4,128278.6],[234.5,351.2,289.2,315.3,320.1],[120.7,157.3,251.1,292.9,253.5],[1450.3,1657.3,1860.9,1741.8,1803.7],[3133.7,3459.2,3809.5,4181.2,4133.3],[9411.4,10565.9,11396.8,11664.3,12048],[7024.8,8010.1,8433.4,8464.6,8350.3],[7744.3,8262.5,8498.5,8765.1,8923.5],[1674.5,1854.1,1817.2,1915.3,2028.2],[3783.3,4180.3,4476.6,5107.4,5406.7],[8154,8385.9,10013.6,10870.7,12102.1],[13366.1,15562.3,16039.4,17034,17985.6],[8553.4,9552.2,10528.2,11009.1,11769.9],[4246.8,1815,1849.1,1963.6,2055.7],[3484.9,4196.5,4703.1,5060.5,5198.9],[2154.9,2372.2,2544.7,2700.5,2827.1],[8769.9,9342.4,9929.3,10731.5,11494.5],[1234.9,1340.2,1255.7,1305.2,1455.8],[3664.3,4439,5115,5448.3,5636.3],[2200.6,2558.3,2661.5,2890.5,2959.3],[9615.5,9804.7,10507.5,11114.5,11526]],"NJ":[[694516.1,759526.8,797925.3,846566.9,887793.1],[1253.5,1608.1,1339.8,1297.6,1266.8],[450.4,452.3,515.9,742.1,772.8],[11158.8,11394.6,12002,13244.6,13970.5],[23842.6,25707.6,28148.9,29839.4,29935.9],[57834.2,67911,69203.1,73080.2,75398.6],[57217.6,65329.1,65661.4,67720.3,81663.1],[46892.9,47277.8,48948.2,50143.3,51154],[26985.2,30692.5,31677.4,32138.8,33254.5],[31945.9,33961.3,37863.1,40672.7,42432.1],[45190.7,48119.2,49859,58319.4,56572.7],[109178.4,119966.6,126353.8,133082.3,139971.4],[68005.7,75699.6,79667,83217.6,87113.7],[20108.1,20732.2,20564.6,21389.2,21780.2],[27251.2,30324.4,31377.7,32505.1,33529.6],[8039.9,8814.8,9468.3,10146.4,10405.7],[55722,60440.9,65617.1,70984.6,76441.6],[5079.1,6754.2,7705.8,8489.5,8902.6],[16612.9,18455.5,21220,23607.1,24214.8],[13373.3,15652.8,16338.7,17557.9,17926.6],[68373.7,70232.5,74393.5,78388.9,81086]],"NM":[[112928,129209.6,138936.2,147202,152120],[1367.9,2146.2,1823.8,1683.9,1703.8],[11023.4,16817.7,17676.1,18620.5,18747.5],[2017.9,2319.2,2366.5,2344.7,2440.5],[4556,4991.1,5906,6475,6689.8],[4384.6,4729.3,4452.2,4464.2,4474.7],[3618.8,4022.3,4257.8,4426.9,4937.5],[7643,8242.9,8932.4,9333.9,9664.5],[3225.4,3842.5,3947.5,4100.3,4144],[2600.4,3034.9,3143.1,3677.4,3259.2],[3687.3,4330.5,5156.8,5454.1,5866.4],[12977.2,14397.8,15867.3,17067.5,18099.7],[8836.9,9690.4,11084.2,11949.1,12333],[null,null,null,null,693.9],[3363.3,3861.2,4064.5,4376.5,4510.4],[null,null,null,null,820.1],[8327.3,8950.6,9598.7,10367.7,11135.7],[796.9,966.3,1040.5,1108.6,1159.5],[4160.8,4564.5,5321.8,5474.8,5553.8],[2434.6,2750.2,2933.7,3182.1,3239.9],[26632.9,28051.1,29964.8,31629.3,32646]],"NY":[[1914824.6,2040484.6,2160935.3,2328212.1,2465749.3],[3731.2,5228.5,3798.2,3573.9,3549.3],[860.7,843.4,901.6,1114.7,1154.8],[29592.9,30711.4,30231.6,30678.1,33346.6],[56692.6,60102.1,64298.6,67971.7,68345.4],[76629.8,79397.2,81046.2,83397.2,84760.4],[75640.3,84267.3,88150.3,91906.3,100331.1],[91757.3,98306.1,102864.6,104716.2,106166.4],[35333.2,43956.2,47111,61281.4,67260.5],[162648.8,172665.1,183702.5,193054.8,204141.8],[382072.8,395813.6,428287.8,475207.7,521107.3],[277337.9,293953.3,309118,336605.1,351829.5],[168965.5,179817.6,188721.6,202434.9,212933],[31159.3,32605.3,33497.9,33884.4,36841.8],[45815.6,52914.6,56144.5,60150.6,63964.8],[36873.2,39610.1,42150.6,45935,47901.3],[137264.4,146797.9,159556.1,172157.3,183164.8],[24046.7,28893,28694.1,30360,33005],[48335.4,57259.2,61018.7,64711.8,67545.9],[34092.3,37934.2,39628.9,41877.4,42463.7],[195974.6,199408.3,212012.5,227193.6,235935.7]],"NC":[[659417.8,731652.6,801373,855121.6,895919.2],[5839.4,8136.3,6339.6,6122.4,5547.2],[1061,1038.3,1332.3,1445.4,1410.2],[12250.1,13478.4,15362.8,15167.3,15609.9],[29871.3,33782.1,37682.2,41725.3,42875.8],[88909.9,96078.6,103364.4,107530.9,111526.2],[40097.3,44778.3,49164.3,50805.6,52674.8],[43148.1,47290.6,50285.9,52416.5,54134.2],[17482.3,20602.1,20928.8,21498.1,22096.3],[24610.3,27138,31838.4,35791.9,38903.8],[62318.4,68732,86424.1,92007.5,97466.1],[78064.5,88405.9,97437.7,105755.2,113656],[47373.6,52824.6,57608.4,61627.6,65268.9],[13879.6,16281.6,17084.9,17347.7,17644.2],[22561.7,26532.8,28640.3,30190.4,31756.2],[8029.9,8857.6,9800,10828.8,11329],[44255.5,47532,51405,56170.7,60168],[4703.3,5904.5,6494.9,6854.5,7192.5],[18964.3,20403.9,22831.1,25875.5,26720],[14065.5,15994,16714.7,17903.9,18469.9],[81931.6,87860.9,90633.4,98056.2,101469.9]],"ND":[[64838.2,76494.5,79027,81571.8,82349.8],[4346.9,7016.9,5924.4,4840.3,4710.6],[10114.4,14782,12795.5,12354.4,11450.6],[1535.9,1666.5,1840.5,1824,1951.2],[3104.3,3306.5,3802.4,4392,4595.7],[4870.1,6069.7,7285,7092.7,6850.6],[4925.4,5470.8,6061.3,6280.9,6658.5],[3892.7,3987.3,4261.3,4550,4695.1],[3141,3366.6,3398.2,3450.4,3469.2],[1473.8,1515.4,1783.6,1893.2,1896.1],[3364.9,3638.2,4231.9,4615.8,4780],[5536.1,5802.6,6658.7,7170.6,7594.4],[1847,2047.9,2251.5,2481.4,2547.2],[null,null,null,null,801.4],[927.1,1091.3,1155.9,1205.4,1224.3],[null,null,null,null,258.3],[5237.8,5452.3,5736.3,6144.4,6596.1],[null,null,null,null,375.5],[1539.1,1673.9,1882,1951.4,1962.1],[1099.4,1232.9,1326.7,1463.1,1472.2],[6849.1,7183.2,7719.9,8530.4,8524.2]],"OH":[[764213.9,834003.7,885855.3,927784.8,976871.7],[6090.4,6911.8,7412.6,5217.4,6996.6],[2721.7,3380.7,2939.8,2906.4,3122.3],[12341.7,13245,14538,14640.6,16197.4],[29226.5,31903.3,34385.4,38868.7,40876.4],[112497.1,123837.7,128310.3,132416.2,132782.8],[48372.7,53590.9,56265.1,58142.2,62033.5],[51748.3,54142.4,55330,55759.6,57363.9],[27612.5,29855.6,29432.7,30550.1,31582.8],[18733.5,19406.3,21237.2,23893.5,25118.5],[87509.1,101943.4,110810.4,113277.7,130016.5],[87758.9,94641.9,104804.8,112783,119059.4],[41005,45152.6,48945.8,51292.2,53836],[23466.8,24299.2,25532.4,27836.1,28239.9],[23211.1,26047.1,26638.2,26686.9,27503.3],[6065.6,6645.5,6938.9,7477.9,7769.7],[64179.7,68601.9,73586.2,79268.9,82861.7],[6759.2,7547.2,8146.9,8543,9215.2],[19860.3,21575.1,23415.8,23991.9,24683.2],[15674.4,17545.9,18178.4,19555.7,20057.3],[79379.3,83730.5,89006.5,94676.7,97555.4]],"OK":[[219233.8,246833.3,254474,263575.6,274292.2],[3187.6,3820.6,4222.5,3956.5,4259.3],[22633.6,33580.3,26247,23179.5,23847.3],[4359.8,5198.2,5655.6,5902.8,5834.3],[8309.3,8830.4,9533.8,10263.3,10809.7],[18985.2,20720.2,23915.9,24649.4,24841.7],[10965.4,12345.2,13367.9,13820.4,14137.7],[15582,16478.6,17071.7,17508.8,17931],[11980,13070.5,12516.5,12766.4,13243.3],[5900.5,5559.7,5893.5,6126.6,6252.2],[9081.1,10388.5,11891,12918.4,15323.9],[22703.4,24461.3,26733.1,28175.1,29196.8],[9245.6,10005.3,10986.7,11961.3,12466.3],[3186,3647.2,3860.4,4272.3,4450.5],[6976,8108.1,8481.5,8721,9113.6],[1414.4,1480.8,1593.7,1692.7,1762],[15861.4,17201.2,18670.3,20450.5,21828.2],[1318,1407.4,1619.1,1705.8,1881.7],[7293,7324.2,7558.2,7789.1,8081.6],[4783.8,5369,5549.1,5900.3,6080.7],[35467.9,37836.5,39106.4,41815.4,42950.5]],"OR":[[275928.9,295172.2,312414.7,329599.7,343240.2],[4879.4,5834.3,5714.9,5797.5,6181.5],[365.4,401.7,360.2,380.7,393.2],[4002.1,4329.1,4834.5,5373.6,5750.3],[13337.6,15091.3,16036,16813.7,16587.8],[34229.9,35903.6,33797.6,35097.8,34792.6],[15621,16810.9,17725.5,18635.3,19925.4],[17035.4,18048.7,18596.8,18910.5,19418],[8643.4,9612.6,9716.5,9993.2,10385.9],[11360.2,12917.7,14458.2,15038.4,16080.4],[13581.2,13041.4,15418.8,17280.9,18126.2],[38643.3,42038,46125.7,48768.7,51680.7],[16908.2,18289,19687,20821.7,21649.5],[10531.8,9462.1,10434.7,9966.6,9707.5],[8029.2,9319.4,9348,9408.4,9748.2],[2123,2367.5,2532.8,2631.1,2698.4],[23752.2,25377,27716.7,30819.4,33460.4],[2224.7,2707,2643.2,2729.8,2987.1],[9078.7,9757,10540.3,10874.4,11206.8],[6122.7,6876.5,7268.6,7685.2,8177.6],[35459.5,36987.4,39458.8,42572.8,44282.8]],"PA":[[845834.9,914645.7,964922.1,1009145.1,1056488.2],[4247.6,6062.2,4543.6,4240.8,4972.7],[13787.7,19193.7,16547.7,13043.8,14795.6],[13213,14892.1,16132.5,16176.8,16986.6],[33315.4,36160.9,38928.6,41486.4,42393.8],[93379.7,97905.7,103172,105282.6,107217.7],[48714.3,53444.3,57293.8,60055.7,64390.8],[53094.3,56405.1,58293.2,59409.7,60569.1],[32941.2,36680.4,34051.2,36039.8,37617.1],[44588.5,43517.6,42224.7,44308.7,46774.4],[59271.3,66218.2,78735.7,81311,88800.5],[103794.4,112692.9,120372.8,128794.6,135007.6],[67590,74208.5,77392.5,82317.4,86835.7],[26909.6,28310.2,30344.4,31968.5,32202.2],[22282.3,24967.4,25711.7,26505.5,27608.7],[19970.9,21595.3,23014.4,24311.9,25241.1],[84110.3,90394.6,97386.5,104664.2,110811.2],[7720.5,9591.2,10750.7,11792.4,12672],[20096.8,22333.9,24827.7,26286.4,27228.2],[18386.8,20728.5,21582.2,23283.5,23922.7],[78420.4,79342.9,83616.1,87865.3,90440.3]],"RI":[[67947.9,72774.8,77915,83216.5,88240.6],[130.9,161,160,162.6,164.2],[null,null,null,null,107.1],[1129.2,1275.9,1424.5,1475.8,1545.1],[2554.6,2756.7,3035.1,3259.5,3334.7],[5389.1,5521.7,5745.9,5953.6,6165.3],[3622.3,3989.2,4132.5,4268.5,5222.4],[4511.4,4754,4796.7,5059,5028.8],[1172.6,1403.8,1391.5,1472.5,1781.6],[1614.2,1713.6,1886.5,2071.9,2153.4],[7078.5,7398.9,8898.5,9904.3,11222.8],[9366.7,10263,10864.4,11743.7,12253.6],[4350.1,4828.7,5162.9,5643.6,6138.2],[2345.5,2275.2,2012.8,1896.6,1806.6],[2205.2,2449.1,2556,2703.8,2791.2],[2028.6,2244.3,2365,2534.2,2642.2],[6575.7,7099.9,7733.7,8369.4,8848.5],[null,null,null,null,873.4],[2826.9,3256.5,3441.2,3696.5,3835.9],[1381,1569,1653.4,1810.9,1860.7],[9049.1,9078.5,9845.3,10253.5,10465.2]],"SC":[[270261.8,303397.5,331227.4,356567.9,378383],[1523,1940.6,1630.1,1727.7,1631.6],[596.7,574,918.3,881.4,954.6],[6127.5,6934.1,6885.9,6748.6,6692.8],[14070.1,15840.4,17492.7,19571.4,20938.3],[35737.3,41927.8,45906.8,47981.9,48670.3],[17362.4,20547.4,21670.5,22578,27644.1],[21384.7,23505.4,25414.3,27491.3,28013.6],[7567.9,8776.6,8567.5,8748.1,9029.2],[7581.5,8560.5,9229.3,10137.7,10628],[12710.4,14296.8,16933.7,18534.1,19650.2],[38547.3,43910.4,49942.3,54565.4,59045.3],[15116.7,17895.9,20424.1,22364.9,24139.9],[3194.4,3469.9,3462.2,3548.3,3800.1],[10799.9,11415.3,11874.4,12611.9,13306.9],[1866.1,2157.5,2299.1,2473.7,2558.2],[17262.5,19094.2,20634.4,22553.2,24030.7],[1621.8,2022.2,2268.7,2412.2,2515.8],[11180.5,12610.7,14859.5,16144.7,16558.9],[6289.9,7257.9,7636.3,8320.6,8602.5],[39705.9,40670.3,43119.9,46471.8,48856.4]],"SD":[[62671,70095.2,75398.5,77969.2,82001.9],[5623.6,7356.6,7420.1,6142.4,7078.1],[186.4,183.1,205,194.4,187.7],[1100.3,1168.6,1264.5,1276.8,1375.4],[2575.6,2877.7,3217.8,3479.4,3540.3],[5136.9,4947.5,5247.1,5402.1,5361.8],[4213.8,4692.6,5139.8,5370.3,5395.9],[4667.3,5042.2,5274.3,5348.6,5465.5],[1487.4,1636.3,1671.9,1721.3,1784.8],[1395.6,1457.7,1646.4,1732.2,1762.8],[10036.8,11763.7,13046.8,13553.5,15011.1],[5709.2,6481.4,6803.5,7460.4,7950.5],[2124,2485,2725.5,2961.3,3137.8],[null,null,null,null,869.4],[1040.5,1189.4,1190.5,1228.2,1285.1],[null,null,null,null,438.4],[6028.9,6338.5,6755.3,7357,7825.2],[null,null,null,null,544],[1817.9,2296.3,2979.7,3061.6,3140.7],[1312.5,1504.8,1569.8,1695.5,1759.5],[6597.5,6903.4,7503.6,8170.7,8087.9]],"TN":[[440705.6,485658.7,528546.3,558792.4,586210.1],[2209.6,2639.1,2460.5,1864.5,2007.6],[1156.2,1330,1312.6,1393.6,1578.6],[5530.6,6429.4,6765.3,6727.9,7461.8],[16323.1,19252.5,21929.9,24153.2,24261.6],[58373.7,59977.8,66404,68158.6,68030.5],[30215.4,33820.7,36812.7,38573.1,43294.1],[35980.3,38435.7,39935.3,41322.4,42300],[23052.4,25837.9,25034.4,26649.5,26864.9],[14653.4,16334,19846.5,21091.5,22463.1],[26249.1,28379.7,31666.9,33733.8,37287.7],[50558.9,56636.2,63872.1,68716.1,74106.8],[26827.4,30480.9,32940.7,35919.7,37801.2],[7958.5,8693.6,9064.5,9472.8,9289.6],[17110.4,19467.8,20337.2,20069.5,21190.5],[4412.1,4979.1,5346.7,5686,5816.4],[40607.8,42417.3,47426.6,51136.5,53658.9],[7927.1,9462.4,9725.5,11669.4,12009],[16107.1,19828.5,24107.1,24550.7,25238.1],[11013.2,12509.7,12925.2,13898.1,14111.5],[44439.3,48746.2,50632.3,54005.5,57438.1]],"TX":[[2131224.7,2494083,2678582.1,2806089.2,2932343.6],[12383.9,17058,18786,16414.8,16948.2],[164420.7,239369.2,220608,219884.7,201735.2],[33764.4,40721.9,45048.9,47441.8,51908.5],[101252.4,113882.1,125065.9,136542.4,142793.2],[243038.3,310523.8,318273.4,330921.6,332089.2],[165010.6,197649.6,220922.3,224155.3,253206.1],[134136.8,148723.1,157051.4,160981.5,166824.9],[80516.8,96068.7,105347.8,108255,113121.1],[85304.8,97344.6,110596.8,113911.4,116103.4],[133056.1,144731.2,176009.6,193491.6,216500.1],[265367.8,302664.4,326329.2,347609.3,373122.8],[152304.1,175035.9,194712.1,206483.3,219258.7],[29607.9,34858.6,37729,36995.2,37713.4],[73362.8,82244.7,85535.7,89561.4,93390.6],[15188.5,17168.7,18862.2,20071.2,20933.6],[122254.4,132289.3,144620.5,154778.9,164392],[11117.6,13962.1,16276.5,16999.9,18065.6],[56527.7,65569.6,70311.2,74849.7,77219.8],[39952.6,46100.8,48242.1,51617.2,52932.9],[212656.5,218116.9,238253.6,255122.8,264084.2]],"UT":[[233623.9,262445.3,282093.8,302630.2,319178.6],[1082.2,1622.3,1311.5,1258.6,1591.5],[4570.1,4757.4,4305.7,5014.4,4924.2],[5179,6074.4,7353,6863.5,7326.7],[17457.5,20152.4,21917.2,24044.9,24994.6],[24211.2,27206,28076.8,29165,29650.4],[11600.8,13188.4,14267.2,15019.7,16009.4],[18588,19998.1,20384.9,20879.3,21025.5],[7493.4,9197.7,9394.2,9673.4,10238.7],[11728.8,13266,14089.9,15772.6,17510.9],[22791.7,24200.7,26678.9,29034.8,31519.1],[29256.6,33735.7,37034.1,40599.9,44771.6],[16544,19278.4,21455.5,22954.5,24074.7],[2664.3,2965,3185.7,3339.9,3695],[6353.2,7229.6,7598.2,8346.4,8827.6],[3244.2,3467.4,3587.8,3852.2,4137.2],[12220.5,13815.3,15243.8,16532.3,17396.1],[1726.2,2202.4,2312,2544.7,2804.9],[5732.5,6650.8,7510.2,7900.5,8194.4],[5975.1,6496.2,6728.6,7541.5,7409.7],[25204.4,26941.2,29658.7,32292.1,33076.6]],"VT":[[37775.6,41809.8,44875.3,47334.1,49657.5],[null,null,null,null,536.1],[null,null,null,null,226.3],[760.8,932.9,1124.9,1164.6,1197.7],[1302.4,1430.1,1588.6,1758.9,1787.8],[2950.9,3400.9,3662.1,3726.1,3857.7],[1891.8,2088.2,2195.5,2300.6,2402.7],[3178.5,3405.4,3610.2,3793.9,3903.4],[null,null,null,null,781.1],[946.4,1091,1279.3,1366.9,1482.6],[2082.5,2386.6,2826.3,2991.2,3382.5],[5549.9,5859.5,6395.4,6680.5,7274.7],[2879,3166.4,3429,3682.5,3706.9],[null,null,null,null,360.9],[1173.3,1409.5,1484.5,1590.8,1664.9],[843,920.9,957.6,994.4,1023.9],[4008.4,4302.3,4551.2,4971.9,5271.5],[426.9,518.6,499.2,539.9,583],[2057.8,2480,2762.7,2863.7,2978.7],[853.7,953.6,988.6,1082,1107.8],[5279.6,5461,5756.8,5901.8,6127.2]],"VA":[[616366.8,667313.1,727119.4,768692.4,807925],[2064.7,3312.1,2200.7,1820.4,2368],[1901.3,2507.8,2227.9,2010.2,2315.7],[8635.6,10361.3,11087,11373.8,12580.6],[28660.6,31753.5,34662.4,37257.4,39347.9],[46078.7,47845.2,55910.2,56789.6,58864.8],[28669,31940.1,34074.3,35543.6,39135.7],[36959.5,39647.4,41494.9,42569.1,44141.2],[16011.7,18964.5,19744.7,20793.2,21870.4],[25328.9,27334,32617,35204.9,36205.2],[36581.5,37952.5,44621.3,46510.2,51550.9],[82646.9,90412.3,99340.5,106902.9,113884.6],[82005.7,86716.9,92632.5,97723,100203.7],[14974.8,16601.6,17737.1,19417.9,20707.1],[22339.4,23476.7,24562.6,25267.6,26132.8],[5571.2,5815.6,6264.3,6394.2,6581.1],[38309.9,41715.6,46072.1,50143.2,53274.1],[3952.7,4965.3,5260.7,5585.7,6005.6],[15828.5,18326.2,20902.2,21995.1,22879],[14973.3,16740.8,17431.3,18728.9,19122.4],[104871.2,110911.2,118226.5,126543.5,130685.1]],"WA":[[683338.1,738724,795921.9,846353.5,892254.8],[8029.4,9504.2,8608.5,8488,8052.3],[465.1,521.6,450.7,522.3,494.4],[5965.6,6720.8,7392.8,7484.2,7865.5],[29586.7,32228.4,33812.7,35298.9,35156.8],[50607.2,55643.8,58266.6,59564.8,62431.3],[34703.7,40031.2,41213.9,43345.9,47972.1],[75585,73278.6,76393.6,83888.8,84115.5],[17929.1,22371.3,24792.2,25935,27502.4],[109785.8,113129.9,131987.3,146447,159965.9],[25621.9,27458.8,29055.3,29902.6,31760.9],[88654.1,98033.3,103672.8,109637.7,114697.7],[51329.4,57016.6,63318.8,64818.1,71747],[7734.5,9708.9,10301.2,13004.8,12214.5],[18361.8,20786.2,21654.3,22489.5,23239.7],[3430,3909.7,4067,4235.5,4296.1],[39890.2,42928.6,46206.7,50732.9,54394.2],[4811.4,5597.2,5814.8,5659.5,6095.2],[17337.7,20603.2,23720.8,23504.2,24404.6],[12748.6,14654.6,15456.8,16361,16839.8],[80760.9,84597.1,89735.1,95032.7,99009]],"WV":[[86870,98935.9,102887.7,105815.6,111302.3],[376.8,668.3,464.8,498.1,561.8],[11505.5,17514.5,15565.9,13438.6,15511.8],[2402.8,2687.9,2932.1,3022.8,3086.5],[3419.4,3519.5,4076.1,4422.6,4723],[8103.3,8894,8610.3,9085.3,9268.7],[4029.1,4431.4,4829.1,5103.7,5151.2],[6516.1,6898.3,7188.6,7454.1,7672.3],[2547.4,2798.6,2793.1,2834.3,2825.8],[1592.6,1743.1,1881.3,2040.2,2088.4],[3089.9,3448.7,4230.8,4474,4741],[8491.8,9228.8,10275.7,10757.5,11207.5],[3293.3,3687.9,4087.8,4495.9,4850.1],[null,null,null,null,997.4],[2240,2667.4,2803.8,2805.8,2881.3],[null,null,null,null,564.3],[9208.1,9807.1,10940,11993.9,12763.6],[null,null,null,null,619.2],[2675.7,2905.4,3111.3,3224,3330.2],[1696,1960.3,2055.9,2198,2236.3],[13917.4,14200.3,15100.9,15852.7,16221.8]],"WI":[[369569.8,404616.7,438270.3,462235.6,478781.2],[6245.5,7904.6,6777.2,6511.9,6580.7],[572.3,1038.8,722.9,745.3,931.9],[5590.1,6366.8,7202.7,6642.1,7168.7],[16111.5,17536.4,19240.4,20755.8,21858.1],[61829.7,68162.9,75282.5,76611.4,77166.7],[23403.6,25780.9,27965.4,29036.5,29228.3],[24387.5,26004.8,27215.2,27711.5,28223.4],[12390.2,13753.9,13582.7,13981.2,14497.5],[13738,15874.8,17221.9,18801.6,19412.1],[29685.4,33257.8,40420.8,43456.6,45948.2],[40694.9,44578.4,48967.2,54081.8,57080.3],[18331.3,19934.9,21300.5,22569.9,23845.3],[10001.8,10150.8,10548,11359.6,11661.9],[9121.7,10371.3,10717.5,10977.3,11340.5],[3837.4,4099.4,4374.3,4776.7,5140.4],[32679.6,34961.2,36733.8,39453.8,41863.7],[2810.5,3451.2,3560.2,3704.5,4098.9],[9861.2,10884.2,13149.4,13652.5,14013.5],[8356.1,9392,9647.3,10467.1,10775.7],[39921.6,41111.3,43640.4,46938.5,47945.4]],"WY":[[42316.6,48865.9,50472.2,51455.4,52491.2],[697.3,1025.9,1027.9,786,888.5],[6829.2,8506.9,7847.7,6540.1,6075.8],[1074.1,1162.5,1302.2,1384.6,1478.6],[2387.7,2534,2875.9,3289.5,3289.7],[3095.5,4637.6,4312.6,4271.8,4044.4],[1459.5,1662,1770.2,1906.4,1927.4],[2671.7,2938.4,3062.4,3105.8,3198.6],[3550.2,3610.6,3804.4,3941.1,4027.3],[778.1,792.8,836.9,905.3,939.1],[1364.4,1545.4,1716.9,1799.8,2024],[4581.3,5390.4,5801,6286.9,6812.9],[1463.8,1710.9,1929.3,2116.1,2223],[null,null,null,null,266.1],[632.9,740.1,855.7,1069.6,1005.5],[null,null,null,null,197.7],[1852.8,1979.1,2076.4,2230.9,2348.9],[null,null,null,null,577.4],[1644.5,1927.4,2071.3,2054.2,2102.7],[null,null,null,null,945.4],[6706.9,7058.2,7432.7,7842.9,8118.1]]},states={"AL":"阿拉巴马","AK":"阿拉斯加","AZ":"亚利桑那","AR":"阿肯色","CA":"加利福尼亚","CO":"科罗拉多","CT":"康涅狄格","DE":"特拉华","DC":"华盛顿特区","FL":"佛罗里达","GA":"佐治亚","HI":"夏威夷","ID":"爱达荷","IL":"伊利诺伊","IN":"印第安纳","IA":"艾奥瓦","KS":"堪萨斯","KY":"肯塔基","LA":"路易斯安那","ME":"缅因","MD":"马里兰","MA":"马萨诸塞","MI":"密歇根","MN":"明尼苏达","MS":"密西西比","MO":"密苏里","MT":"蒙大拿","NE":"内布拉斯加","NV":"内华达","NH":"新罕布什尔","NJ":"新泽西","NM":"新墨西哥","NY":"纽约","NC":"北卡罗来纳","ND":"北达科他","OH":"俄亥俄","OK":"俄克拉何马","OR":"俄勒冈","PA":"宾夕法尼亚","RI":"罗得岛","SC":"南卡罗来纳","SD":"南达科他","TN":"田纳西","TX":"得克萨斯","UT":"犹他","VT":"佛蒙特","VA":"弗吉尼亚","WA":"华盛顿","WV":"西弗吉尼亚","WI":"威斯康星","WY":"怀俄明"},codes=["","AGR","MIN","UTIL","CONST","MAN","WHOLE","RETAIL","TRANSWARE","INFO","FININS","RERENTLEA","PROSCITCH","MNGCOENTPR","ADMINWAST","EDCAT","HLTHSOCASS","ARTENTREC","ACCFD","OTHSERVE","GOV"];

const v=(s,i,y)=>panel[s][i][y]
const A=(k,y=year)=>num[k].v[y],D=k=>A(k,1)-A(k,0),fmt=x=>x.toLocaleString('zh-CN',{maximumFractionDigits:2}),sign=x=>(x>0?'+':'')+fmt(x),pctOf=(x,y)=>(100*x/y).toFixed(1)+'%',yr=()=>2024+year
const paths=[
['全貌','美国境内创造的价值，最后由谁使用？','全国 家庭 产业 政府 出口 进口',
()=>`从一张订单看，美国企业既用本地零件，也用进口零件。从全国看，家庭消费、私人投资、政府购买和出口都可能含有外国生产的价值。扣掉进口，才回到境内生产总值。`,
()=>`2025 年名义 GDP 比上年增加 ${fmt(D('全国'))} 十亿美元，其中个人消费支出增加 ${fmt(D('家庭'))} 十亿美元。这个拆分说明支出记在哪一栏。要判断实际产量，还需剔除价格变化。`,'哪些行业创造了这些价值？'],
['生产','把供应链上的发票加起来，会重复算多少？','制造 设备 技术 厂房 库存 汽车',
()=>`假设面粉厂用进口小麦 20 美元制成面粉，卖给面包店 50 美元。面包店再卖出 90 美元的面包。两张发票合计 140 美元，其中面粉的 50 美元算了两次。境内新增价值只有 70 美元，分别来自磨粉的 30 和烘焙的 40。`,
()=>`把同样的方法推到全国，${yr()} 年制造业占境内增加值的 ${pctOf(v('US',5,year+3),v('US',0,year+3))}。房地产与租赁还包括自住房提供的服务，不能用当年新房成交额解释它的排名。选行业可以继续查看州内结构。`,'生产留下的价值，怎样成为收入？'],
['收入','工资之外，还有谁取得收入？','全国 收入 劳动报酬 工资 企业利润 折旧 税收 补贴',
()=>`面包店用增加值支付雇员报酬，承担生产税净额，剩下的是营业盈余等。总额里还留着烤箱耗损的价值。工资是雇员报酬的一部分，再把两行相加就会重复。`,
()=>`理论上境内总收入与 GDP 相等。${yr()} 年两套统计相差 ${fmt(Math.abs(A('全国')-A('收入')))} 十亿美元，GDP ${A('全国')>A('收入')?'较高':'较低'}。这个差额来自独立估算，不能当作尚未分配的利润。`,'收入增加，找工作也更容易吗？'],
['劳动','为什么就业人数和失业率能一起上升？','劳动力 工作 失业 工资',
()=>`把所有正在工作和正在求职且符合失业定义的人放在一起，才有了失业率的分母。${yr()} 年平均劳动力约 ${fmt(A('劳动力'))} 万人，减去就业人数，约有 ${fmt(A('劳动力')-A('工作'))} 万人失业。`,
()=>`两年年均值相比，劳动力增加 ${fmt(D('劳动力'))} 万人，就业增加 ${fmt(D('工作'))} 万人。后者较小，失业率从 4.0% 到 4.3%。2025 年缺 10 月且人口基准有调整，差值不能直接解释成净新增岗位。`,'家庭把收入花在哪里？'],
['家庭','住自己的房子，也算消费吗？','家庭 生活服务 住房 自住 租房 医疗 医院 门诊 汽车',
()=>`假设租客把住的房子买下，仍住同一间卧室。租金支付消失了，居住服务还在。国民账户按类似住房的租金估算自住房服务，避免产权变化让消费凭空缩小。`,
()=>`${yr()} 年非农自住房估算租金占住房服务消费的 ${pctOf(A('自住'),A('住房'))}。医疗服务支出也包含第三方代付。因此个人消费总额不能直接当作家庭从银行卡刷掉的钱。`,'那么买房和还贷又记在哪儿？'],
['资产','一套房子，为什么有三种金额？','建房 房产 房贷 总资产 金融 股票 债务 财富',
()=>`建造新房形成当年的住宅投资，住进去后每年享用住房服务，年底仍拥有一项资产。签下抵押贷款同时形成负债。按揭还本减少现金和负债，不能再算一次住房消费。`,
()=>`2024 年末到 2025 年末，家庭总资产增加 ${fmt(D('总资产'))} 十亿美元，负债增加 ${fmt(D('债务'))} 十亿美元。净资产增加 ${fmt(D('财富'))} 十亿美元。资产价格重估也能带来变化，单靠两张年末表推不出储蓄额。`,'扩大到公共部门，谁在购买？'],
['政府','政府修路和发补助，怎样进入经济？','政府 联邦 国防 地方 税收 补贴',
()=>`地方政府购买道路施工服务，支出计入政府投资。向居民发放现金转移支付时还没有购买最终产品，等居民拿它买面包时，才出现个人消费。`,
()=>`${yr()} 年州与地方占政府消费和总投资的 ${pctOf(A('地方'),A('政府'))}，国防属于联邦项。下方生产和进口税只覆盖部分税种。用它减政府购买算不出财政赤字。`,'如果设备从国外买呢？'],
['对外','出口增加，贸易逆差为什么反而扩大？','出口 服务出口 进口 商品进口 贸易 设备',
()=>`一家企业进口 100 美元的机器，暂不计本地运费和安装。投资增加 100，进口也增加 100，当期境内产出没有因此增加。以后用机器生产的新增价值，才会进入以后各期的 GDP。`,
()=>`2025 年出口增加 ${fmt(D('出口'))} 十亿美元，进口增加 ${fmt(D('进口'))} 十亿美元。净出口因此减少约 ${fmt(-D('贸易'))} 十亿美元。回到全国账目，试着把进口移出计算，就能看到境内生产和全部最终使用之间的距离。`,'回到起点，重新划定边界']
]
const root=document.createElement('section')
root.className='econ-reader'
const params=new URLSearchParams(location.hash.slice(1))
let i=Number(params.get('atlas'))||0,year=params.get('ey')==='2024'?0:1
if(!paths[i])i=0
let sector=5,topic='',target='',query='',boundary=new Set(),off=new Set(),stack=[]
const records=new Map(s.refs.map(r=>[r.itemId,version(r.itemId,r.versionId)]).filter(([,v])=>v))
const links=state.relations.filter(e=>records.has(e.from)&&records.has(e.to))
let before=null,relationOpen=false
const memoryKey='concresco.economic.scope.'+s.id
try{boundary=new Set(JSON.parse(sessionStorage.getItem(memoryKey)||'[]').filter(k=>records.has(k)))}catch{}
const terms=['总量|美国经济|国内生产|GDP|国民账户','生产|产业|制造|投资|汽车|企业','工资|收入|利润|分配','就业|失业|劳动力|工资|岗位','家庭|消费|住房|医疗','资产|金融|信贷|负债|银行|货币|房贷','财政|政府|税收|国防|联邦','进口|出口|贸易|美元|国际|海外'].map(t=>new RegExp(t,'i'))
const btn=(txt,op,val='',on=false)=>`<button type="button" data-econ="${op}" data-k="${h(val)}" class="small" aria-pressed="${on}">${h(txt)}</button>`
const cite=([name,url])=>`<a target="_blank" rel="noopener" href="${h(/^https?:\/\//i.test(url)?url:'#')}">${h(name)} ↗</a>`
function geographyBox(){
const y=year+3,areas=Object.keys(states).filter(k=>v(k,sector,y)!=null).sort((a,b)=>v(b,sector,y)-v(a,sector,y))
return `<div class="econ-box"><label>产业地理　<select aria-label="全国行业">${sectors.map((x,j)=>`<option value="${j}" ${sector===j?'selected':''}>${x}</option>`).join('')}</select></label><p>${yr()} 年全国增加值 ${fmt(v('US',sector,y)/1000)} 十亿美元 · 占 GDP ${pctOf(v('US',sector,y),v('US',0,y))}</p><details><summary>查看 ${areas.length} 个地区 · 按规模排序，缺值省略</summary>${areas.map(k=>`<div class="econ-line">${cite([states[k],'https://fred.stlouisfed.org/series/'+k+codes[sector]+'NGSP'])}<meter max="${v(areas[0],sector,y)}" value="${v(k,sector,y)}"></meter><span>${fmt(v(k,sector,y)/1000)} 十亿 · 本地 ${pctOf(v(k,sector,y),v(k,0,y))}</span></div>`).join('')}</details></div>`
}
function geography(){
return geographyBox()+`\n<details class="econ-box"><summary>深入一个行业 · 汽车从工厂到家庭 / 八节连读</summary>${parts.map(([t,q,a,b,c,k,refs],j)=>`<h3>${j+1}　${h(q)}</h3><p>${h(a)}</p><p>${h(b)}</p>${j===3?flowStages.map(([t,q,p,k,n])=>`<details><summary>${h(t)} · ${h(q)}</summary><p>${h(p)}</p>${cite(papers[n])}</details>`).join(''):''}<p>${h(c)}</p>${refs.map(n=>cite(papers[n])).join('　')}`).join('')}</details>`
}
function balance(){
const spec=({0:['家庭 产业 政府 出口 进口','GDP'],3:['劳动力 工作','失业人数 · 万人'],5:['总资产 债务','家庭净资产'],6:['联邦 地方','政府购买'],7:['出口 进口','净出口']})[i]
if(!spec)return ''
const ks=spec[0].split(' '),weight=k=>['进口','工作','债务'].includes(k)?-1:1
const full=ks.reduce((t,k)=>t+weight(k)*A(k),0),part=ks.reduce((t,k)=>t+(off.has(k)?0:weight(k)*A(k)),0)
return `<div class="econ-box">点分项改变计算范围 · ${i===3?'万人':'十亿美元'}<p>${ks.map(k=>btn((weight(k)>0?'+ ':'− ')+num[k].t,'cut',k,!off.has(k))).join('')}</p><strong>${off.size?'选中项合计':spec[1]}　${fmt(part)}</strong>　${off.size?'与完整计算相差 '+sign(Math.round((part-full)*1000)/1000)+btn('恢复','reset'):'按原始精度计算'}</div>`
}
function renderEvidence(){
let list=[...records].filter(([,v])=>query?[v.title,v.body].join(' ').toLowerCase().includes(query.toLowerCase()):terms[i].test(v.title))
const within=links.filter(e=>boundary.has(e.from)&&boundary.has(e.to)),cross=links.filter(e=>boundary.has(e.from)!==boundary.has(e.to))
const row=id=>btn(records.get(id).title,'focus',id,target===id)+btn(boundary.has(id)?'移出':'纳入','include',id,boundary.has(id))
const rel=e=>`<div>${btn(records.get(e.from).title,'focus',e.from)} → ${h(e.type)} ${h(e.framework||'')} → ${btn(records.get(e.to).title,'focus',e.to)}</div>`
const cur=records.get(target)
const shift=before?links.filter(e=>before.has(e.from)!==boundary.has(e.from)||before.has(e.to)!==boundary.has(e.to)):[]
const side=(set,e)=>['范围外','跨边界','内部'][Number(set.has(e.from))+Number(set.has(e.to))]
const changes=shift.filter(e=>side(before,e)!==side(boundary,e))
root.querySelector('.econ-results').innerHTML=`<p>${query?'全文命中':'按本节标题关键词匹配'} ${list.length} 条 · 全空间 ${records.size} 条</p>
<div class="econ-list">${list.map(([id])=>'<div>'+row(id)+'</div>').join('')||'未找到相符记录，可以换关键词。'}</div>
${cur?`<div class="econ-box">${btn('← 返回','back')} ${row(target)}<p class="econ-body">${h(cur.body)}</p>${btn('原记录及版本 ↗','record',target)}${links.filter(e=>[e.from,e.to].includes(target)).map(rel).join('')}</div>`:''}
<h3>我的研究边界 · ${boundary.size} 条记录</h3>
${[...boundary].map(row).join('')||'纳入记录后可以转到其他章节继续添加，范围保留在本标签页中。'}
<details class="econ-relations" ${relationOpen?'open':''}><summary>内部关系 ${within.length} 条 · 跨边界 ${cross.length} 条</summary><b>内部</b>${within.map(rel).join('')||'暂无'}<hr><b>跨边界</b>${cross.map(rel).join('')||'暂无'}</details>
${before?`<div class="econ-box"><strong>上次调整 · ${changes.length} 条关系改变归属</strong> ${btn('撤销调整','undo')}<div class="econ-list">${changes.sort((a,b)=>Number(within.includes(b))-Number(within.includes(a))).map(e=>'<small>'+side(before,e)+' → '+side(boundary,e)+'</small>'+rel(e)).join('')}</div></div>`:''}`
}
function draw(){
const [t,q,keys,p,n,next]=paths[i],ks=keys.split(' ').filter(k=>num[k])
root.innerHTML=`<div class="econ-top"><strong>美国经济　/　全国导读</strong><span>${btn('2024','year',0,!year)}${btn('2025','year',1,!!year)} ${btn('原空间导读','orig')}</span></div>
<div>${paths.map(([name],j)=>btn(name,'chapter',j,j===i)).join('')}</div>
${!i?`<div class="econ-summary">${[['全国',1],['收入',2],['工作',3],['财富',5]].map(([k,j])=>btn(num[k].t+'　'+(k==='工作'?fmt(A(k))+' 万人':(A(k)/1000).toFixed(2)+' 万亿美元'+(k==='财富'?' · 年末':'')),'chapter',j)).join('')}</div>`:''}
<h2>${h(q)}</h2><p>${p()}</p><p>${n()}</p>
<div class="econ-grid"><div>
<div class="econ-line"><small>指标 · 金额为十亿美元</small><b>2024</b><b>2025</b></div>
${ks.map(k=>`<div class="econ-line">${btn(num[k].t+(num[k].s===3?' · 年末':num[k].s===4?' · '+num[k].u:''),'topic',k,k===topic)}<span>${fmt(A(k,0))}</span><span>${fmt(A(k,1))}</span></div>`).join('')}
${topic?`<div class="econ-box"><b>${h(db[topic].q)}</b><p>${h(db[topic].p)}</p>${db[topic].r.filter(k=>db[k]).map(k=>btn(k,'topic',k)).join('')}${btn('收起','topic')}</div>`:''}
${[...new Set(ks.map(k=>num[k].s))].map(j=>cite(src[j])).join('　')}
<div class="econ-calc">${balance()}</div></div>
<div><strong>本空间 · 已采用的记录</strong><input type="search" aria-label="查找空间记录" placeholder="查标题或正文" value="${h(query)}"><div class="econ-results"></div></div></div>
${i===1?geography():''}
<div class="econ-top">${i?btn('← '+paths[i-1][0],'chapter',i-1):''}${btn(next+' →','chapter',(i+1)%8,true)}</div>`
renderEvidence()
}
root.addEventListener('input',e=>{if(e.target.type==='search'){query=e.target.value.trim();renderEvidence()}})
root.addEventListener('change',e=>{if(e.target.tagName==='SELECT'){sector=+e.target.value;const box=e.target.closest('.econ-box');box.outerHTML=geographyBox()}})
root.addEventListener('click',e=>{
const b=e.target.closest('[data-econ]');if(!b)return
const {econ:op,k}=b.dataset
if(op==='orig'){location.hash='read='+encodeURIComponent(s.id)+'&classic=1';return}
if(op==='record'){selected=k;selectedVersion=records.get(k).id;detailOpen=true;renderDetail();$('detail').scrollTop=0;return}
if(op==='cut'||op==='reset'){
if(op==='reset')off.clear();else if(off.has(k))off.delete(k);else off.add(k)
root.querySelector('.econ-calc').innerHTML=balance();return
}
if(op==='include'||op==='focus'||op==='back'||op==='undo'){
relationOpen=root.querySelector('.econ-relations').open
if(op==='undo'&&before){boundary=before;before=null;try{sessionStorage.setItem(memoryKey,JSON.stringify([...boundary]))}catch{}}
if(op==='include'){before=new Set(boundary);if(boundary.has(k))boundary.delete(k);else boundary.add(k);try{sessionStorage.setItem(memoryKey,JSON.stringify([...boundary]))}catch{}}
if(op==='focus'){stack.push(target);target=k}
if(op==='back')target=stack.pop()||''
const el=root.querySelector('.econ-list'),y=el.scrollTop
renderEvidence();root.querySelector('.econ-list').scrollTop=y
if(op==='focus')root.querySelector('.econ-body')?.parentNode.scrollIntoView({block:'nearest'})
return
}
if(op==='chapter'){i=+k;query=topic=target='';off.clear();stack=[]}
if(op==='year')year=+k
if(op==='topic'){topic=k;query=k;target='';stack=[]}
history.replaceState(history.state,'','#read='+encodeURIComponent(s.id)+'&atlas='+i+'&ey='+yr())
draw()
if(op==='chapter')root.scrollIntoView({block:'start'})
})
draw()
return root
}
