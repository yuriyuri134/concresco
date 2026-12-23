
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
function legacyWorkspace(){
 try{
  const raw=localStorage.getItem(KEY)||OLD_KEYS.map(k=>localStorage.getItem(k)).find(Boolean);
  return raw?validate(JSON.parse(raw)):null;
 }catch{return null}
}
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
  return (p.bundle?.updates||[]).some(u=>ref(s,u.itemId)?.versionId!==u.base);
}
function bundleSummaryText(p){
  const b=p.bundle||{};
  const parts=[];
  if(b.records?.length)parts.push(`新建 ${b.records.length}`);
  if(b.updates?.length)parts.push(`更新 ${b.updates.length}`);
  if(b.relations?.length)parts.push(`关系 ${b.relations.length}`);
  if(b.placements?.length)parts.push(`归位 ${b.placements.length}`);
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
  if(!results.length)return `<div class="empty">${query?'没有匹配的记录。':'这里还没有记录。可以直接创建起点，也可以引用已经存在的记录。'}</div>`;
  return (globalSearch?`<p class="subtitle">找到 ${results.length} 个匹配版本，包含未采用的候选。</p>`:'')+
    `<div class="${view==='list'?'listcards':'card-grid'}">${results.join('')}</div>`;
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
function events(){const ev=state.events.filter(e=>current==='all'||e.spaceId===current||e.spaceId===null);return ev.length?`<div class="panel">${ev.map(e=>`<div class="event"><time>${fmt(e.at)}</time><div><strong>${h(e.author)}</strong><br>${h(e.text)}</div></div>`).join('')}</div>`:'<div class="empty">暂无历史记录。</div>'}
function renderMain(){renderMainContent();const s=space(current);if(s&&["read","overview","objects","structure"].includes(tab)){const panel=systemLens(s,tab==="read"?readPosition?.focus:null);if(panel)$("main").prepend(panel)}} function renderMainContent(){
 document.querySelector('.layout').classList.toggle('is-reading',tab==='read');
 if(tab==='read'){$('main').innerHTML=readPage();return}
 if(tab==='journey'){$('main').innerHTML=renderJourney();return}if(tab==='home'){$('main').innerHTML=renderHome();return}if(tab==='objects'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderObjects(vxCtx());return}if(tab==='inquiry'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderInquiry(vxCtx());return}if(tab==='models'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderModels(vxCtx());return}if(tab==='bridges'&&globalThis.ConcrescoViews){$('main').innerHTML=ConcrescoViews.renderBridges(vxCtx());return}const s=space(current),all=current==='all'||!s,rs=getRefs(),view=s?.view||'cards',pnum=state.proposals.filter(p=>p.status==='open'&&(all||p.spaceId===current)).length+(all?state.spaces.reduce((n,x)=>n+pendingStructures(x),0):pendingStructures(s));let html=`<div class="eyebrow">${all?'ALL RECORDS':'OBJECT SPACE'} · CONCRESCO</div><div class="spacehead"><div><h1>${all?'全部记录':h(s.name)}</h1><p class="desc">${all?'默认展示初版。搜索会查找所有版本的标题、正文、作者、提议理由、发展脉络和回应引文。':h(s.description||'一个可以继续形成、组织和发展的空间。')}</p></div><div class="actions">${all?'':`${hasGuide(s)?readLink(s,'','回到导读'):''}<button class="small" data-act="link-item">引用记录</button><button class="small" data-act="edit-space">编辑空间</button>`}<button class="primary" data-act="new-item">＋ 创建记录</button><button data-act="new-table">＋ 数据表</button></div></div><div class="tabs">${[...(!all?[['structure','结构']]:[]),['overview','记录'],['research','研究'],['contributions','贡献'+(pnum?' · '+pnum:'')],['history','历史']].map(([id,label])=>`<button class="tab ${tab===id?'active':''}" data-act="tab" data-id="${id}">${label}</button>`).join('')}</div>`;
 if(tab==='structure'&&!all)html+=structureView(s);
 else if(tab==='overview'||tab==='research'){const list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;html+=`<div class="toolbar"><h2>${tab==='research'?'研究与探索':all?'记录':'空间中的记录'} <span class="muted" style="font-size:12px;font-weight:400">${list.length}</span></h2><input type="search" id="search" class="search-input" placeholder="搜索记录…" aria-label="搜索记录" value="${h(filter)}">${!all&&tab==='overview'?`<div class="seg" aria-label="视图选择">${[['cards','卡片'],['list','脉络'],['network','关系'],...(ref(s,'econ-model')?[['simulation','模拟']]:[])].map(([id,label])=>`<button data-act="view" data-id="${id}" class="${view===id?'active':''}">${label}</button>`).join('')}</div>`:''}</div><div id="recordArea">${tab==='overview'&&view==='network'?graph(list):tab==='overview'&&view==='simulation'?simulation():cards(list,view)}</div>`;if(tab==='overview'&&all){const un=state.items.filter(i=>!members(i.id).length).length;html+=`<div class="notice">${un} 条记录目前独立存在。可选中任意记录，从它形成一个新空间，或引用到已有空间。</div>`}}
 else if(tab==='contributions')html+=`<div class="toolbar"><h2>贡献与演化</h2><span class="subtitle">记录版本与空间结构分别采用</span></div>${structureContributions(all?null:s)}${proposals()}${relatedDiscussions(s)}`;
 else html+=`<div class="toolbar"><h2>变化历史</h2><span class="subtitle">本地记录 · 不代表外部现实变化</span></div>${events()}`;
 html+=`<footer>Concresco · ${workspace.enabled?'文件工作区':'单文件模式 · 浏览器本地数据'}</footer>`;$('main').innerHTML=html;updateSim();}
function renderDetail(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);$('detail').classList.toggle('open',detailOpen&&!!i);$('overlay').classList.toggle('show',detailOpen&&!!i);if(!i||!v){$('detail').innerHTML=tab==='journey'?overviewOfSteps():contextPanel();return}const active=ref(space(current),i.id);const ms=members(i.id),rel=state.relations.filter(r=>r.from===i.id||r.to===i.id);$('detail').innerHTML=`<div class="detail-top"><span class="eyebrow" style="margin:0">RECORD DETAIL</span><button class="flat small" data-act="close-detail" aria-label="关闭详情">✕</button></div>${kindHTML(i.kind)}<div class="title">${h(v.title)}</div><div class="meta">v${i.versions.indexOf(v)+1} · ${h(v.author)} · ${fmt(v.at)}${active?.versionId===v.id?' · 当前采用':''}</div><div class="bodytext">${h(v.body||'暂无正文')}</div>${v.payload?.type==='table'?tableDetail(i,v):(globalThis.ConcrescoViews?ConcrescoViews.renderDetailPayloadSummary(vxCtx(),i,v):'')}${journeyLinks(i,v)}${replyContext(i,v)}<div class="actions">${dialogueButton(space(current),i.id,v)}${replyButton(i.id,v.id)}<button class="primary" data-act="${active&&active.versionId===v.id?'propose':'revise'}">${active&&active.versionId===v.id?'提出修改':'创建分支版本'}</button><button data-act="space-from-item">形成新空间</button><button data-act="link-to-space">引用到空间</button></div>${thread(i.id,v.id,true)}${state.proposals.filter(p=>p.kind!=='bundle'&&p.itemId===i.id&&p.next===v.id).map(discussionLinks).join('')}${proposalLinks(i,v)}<div class="detail-section"><h3>所属空间 · ${ms.length}</h3>${ms.length?ms.map(s=>`<div class="linkrow"><button class="flat small" data-act="follow-space" data-id="${h(s.id)}">◈ ${h(s.name)}</button><span class="tag">采用 v${i.versions.indexOf(version(i.id,ref(s,i.id).versionId))+1}</span></div>`).join(''):'<p class="subtitle">目前是一条独立记录。</p>'}${active?'<button class="flat small danger" data-act="unlink">移出当前空间（不删除记录）</button>':''}${active?`<div class="subtitle" style="margin-top:8px">当前结构位置：${h(structureHead(space(current)).parts.filter(p=>p.members.includes(i.id)).map(p=>p.name).join('、')||'尚未编入部分')}</div>`:''}</div><div class="detail-section"><h3>关系 · ${rel.length}</h3>${rel.map(r=>{const out=r.from===i.id,other=out?r.to:r.from;return `<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(other)}">${out?'→':'←'} ${h(title(other))}</button><span class="tag">${h(r.type)}</span></div>`}).join('')||'<p class="subtitle">尚未建立关系。</p>'}<button class="small" data-act="new-relation">＋ 建立关系</button></div><div class="detail-section"><h3>版本 · ${i.versions.length}</h3>${i.versions.slice().reverse().map(a=>`<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(i.id)}" data-ver="${h(a.id)}">v${i.versions.indexOf(a)+1} ${h(short(a.title,17))}</button>${a.id===v.id?'<span class="tag">正在查看</span>':a.id===active?.versionId?'<span class="tag">已采用</span>':''}</div>`).join('')}<div class="meta">记录 ID：${h(i.id)}</div></div>`}
function render(){renderSidebar();renderMain();renderDetail();workspaceStatus()}
function modal(title,content,foot='',submit){const d=$('dialog');d.returnToDiscussion=null;d.hasChanges=null;d.scrollTop=0;d.classList.toggle('wide',['并排对照','贡献比较','复合提案包','提出另一份方案'].includes(title));d.innerHTML=`<form id="modalForm"><div class="modal-head"><h2 id="modalTitle">${h(title)}</h2><button type="button" class="flat" data-act="close-modal" aria-label="关闭">✕</button></div><div class="modal-content">${content}<div id="modalError" role="alert" style="color:#9b443b;font-size:13px"></div></div><div class="modal-foot">${foot||'<button type="button" data-act="close-modal">关闭</button>'}</div></form>`;if(!d.open)d.showModal();$('modalForm').onsubmit=async e=>{e.preventDefault();if(submit){try{await submit(new FormData(e.target))}catch(err){const error=$('modalError');if(error)error.textContent=err.message||'操作失败'}}};}
function closeModal(){if($('dialog').open)$('dialog').close()}
const field=(label,name,value='',type='input',extra='')=>`<div class="field"><label for="f-${name}">${h(label)}</label>${type==='textarea'?`<textarea id="f-${name}" name="${name}" ${extra}>${h(value)}</textarea>`:`<input id="f-${name}" name="${name}" value="${h(value)}" ${extra}>`}</div>`;
const selectField=(label,name,options,chosen='',extra='')=>`<div class="field"><label for="f-${name}">${h(label)}</label><select id="f-${name}" name="${name}" ${extra}>${options.map(([id,label])=>`<option value="${h(id)}" ${id===chosen?'selected':''}>${h(label)}</option>`).join('')}</select></div>`;
const submitFoot=label=>`<button type="button" data-act="close-modal">取消</button><button class="primary" type="submit">${label}</button>`;
function createItem({kind,title,body,spaceId,author,payload}){const id=uid(),v=uid();state.items.push({id,kind,versions:[{id:v,parent:null,title,body,author,at:now(),...(payload?{payload}: {})}]});if(spaceId)space(spaceId).refs.push({itemId:id,versionId:v});event(`创建${klabel(kind)}「${title}」${spaceId?'并纳入空间':'（独立记录）'}`,spaceId||null);return{id,v}}
function newItem(){modal('创建新起点',`<p class="desc">可以从任何性质的记录开始。不需要先定义对象或目标。</p>${selectField('性质','kind',Object.entries(kinds).filter(([k])=>k!=='dataset').map(([k,a])=>[k,a[0]]),'question')}${field('标题','title','','input','required maxlength="160"')}${field('内容','body','','textarea','maxlength="50000" placeholder="观察、问题、想法、材料说明……"')}${selectField('初始所在空间','space',[['','暂不加入空间'],...state.spaces.map(s=>[s.id,s.name])],space(current)?.id||'')}`,submitFoot('创建记录'),f=>{const title=trim(f.get('title'));if(!title)throw Error('请输入标题。');const sp=String(f.get('space'));const r=createItem({kind:String(f.get('kind')),title,body:trim(f.get('body')),spaceId:sp,author:state.author});closeModal();current=sp||'all';tab='overview';filter='';selected=r.id;selectedVersion=r.v;detailOpen=true;persistRender('新起点已创建。')})}
function newSpace(from=false){const i=from?item(selected):null,v=from?(version(selected,selectedVersion)||currentV(selected)):null;modal(from?'从记录形成新空间':'新建空间',`${from?`<p class="notice">引用「${h(v.title)}」的当前所选版本，不复制原件。</p>`:'<p class="desc">空间可以从明确对象开始，也可以暂时为空。</p>'}${field('名称','name',v?.title||'','input','required maxlength="100"')}${field('说明','description','','textarea','maxlength="5000"')}`,submitFoot('建立空间'),f=>{let name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');let s={id:uid(),name,description:trim(f.get('description')),refs:i?[{itemId:i.id,versionId:v.id}]:[],view:'cards',createdAt:now()};s.structure=initialStructure(s);state.spaces.push(s);event(`形成空间「${name}」${i?'，引用「'+v.title+'」':''}`,s.id);closeModal();current=s.id;tab='overview';filter='';selected=i?.id||null;selectedVersion=v?.id||null;detailOpen=!!i;persistRender('空间已建立。')})}
function editSpace(){const s=space(current);if(!s)return;modal('编辑空间',field('名称','name',s.name,'input','required maxlength="100"')+field('说明','description',s.description,'textarea','maxlength="5000"'),submitFoot('保存'),f=>{const name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');const old=s.name;s.name=name;s.description=trim(f.get('description'));event(`更新空间「${old}」的名称或说明`,s.id);closeModal();persistRender('空间说明已更新。')})}
function linkItem(){const s=space(current);if(!s)return;const available=state.items.filter(i=>!ref(s,i.id));if(!available.length){toast('所有记录都已引用到此空间。');return}const opts=available.flatMap(i=>i.versions.map((v,j)=>[`${i.id}|${v.id}`,`${v.title} · v${j+1}`]));modal('引用已有记录',`<p class="desc">选择确切版本。记录本身仍保持独立，其他空间的采用状态不会改变。</p>${selectField('记录及版本','record',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const [id,v]=String(f.get('record')).split('|');if(ref(s,id)||!version(id,v))throw Error('引用已存在或版本无效。');if(workspace.enabled){const next=await workspace.reference(s.id,id,v);closeModal();selected=id;selectedVersion=v;detailOpen=true;setWorkspaceState(next);toast('已引用原记录。');return}s.refs.push({itemId:id,versionId:v});event(`引用「${version(id,v).title}」`,s.id);closeModal();selected=id;selectedVersion=v;detailOpen=true;persistRender('已引用原记录。')})}
function linkToSpace(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);const opts=state.spaces.filter(s=>!ref(s,i.id)).map(s=>[s.id,s.name]);if(!opts.length){toast('所有现有空间都已引用此记录；可以形成新空间。');return}modal('引用到已有空间',`<p class="desc">引用「${h(v.title)}」v${i.versions.indexOf(v)+1}，不复制原件。</p>${selectField('目标空间','space',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const s=space(String(f.get('space')));if(!s||ref(s,i.id))throw Error('目标空间或引用无效。');if(workspace.enabled){const next=await workspace.reference(s.id,i.id,v.id);closeModal();setWorkspaceState(next);toast('引用已建立。');return}s.refs.push({itemId:i.id,versionId:v.id});event(`引用「${v.title}」`,s.id);closeModal();persistRender('引用已建立。')})}
function relation(){const i=item(selected);const opts=state.items.filter(a=>a.id!==i.id).map(a=>[a.id,title(a.id)]);if(!opts.length){toast('至少需要两条记录。');return}modal('建立关系',`<p class="desc">从「${h(title(i.id))}」指向另一条记录。关系类型由参与者决定。</p>${selectField('目标记录','to',opts,opts[0][0])}${field('关系类型','type','相关','input','required maxlength="50"')}`,submitFoot('建立关系'),f=>{const to=String(f.get('to')),type=trim(f.get('type'));if(!item(to)||!type)throw Error('请选择目标并填写关系类型。');if(state.relations.some(r=>r.from===i.id&&r.to===to&&r.type===type))throw Error('同样的关系已存在。');state.relations.push({id:uid(),from:i.id,to,type});event(`建立关系「${title(i.id)}」—${type}→「${title(to)}」`,space(current)?.id||null);closeModal();persistRender('关系已建立。')})}
function propose(mode){const i=item(selected),v=version(i.id,selectedVersion)||currentV(i.id),s=space(current),isProposal=mode==='propose'&&ref(s,i.id)?.versionId===v.id;if(v.payload?.type==='table'){editTable(i,v,isProposal);return}modal(isProposal?'提出修改':'创建分支版本',`<p class="desc">基于 v${i.versions.indexOf(v)+1} 创建新的不可覆盖版本。${v.journey?'将原样保留发展脉络。修改转折内容请通过 MCP 提交。':''}${isProposal?'提议待讨论，当前空间的采用版本保持不变。':'此操作不自动改变任何空间的采用版本。可引用至新空间作为独立发展方向。'}</p>${field('标题','title',v.title,'input','required maxlength="160"')}${field('新内容','body',v.body,'textarea','maxlength="50000" style="min-height:230px"')}${field(isProposal?'为什么提出这一改变？':'版本说明','reason','','textarea','maxlength="3000" style="min-height:74px" placeholder="改变了什么、依据是什么（可选）"')}`,submitFoot(isProposal?'提交提议':'创建版本'),f=>{const t=trim(f.get('title')),body=String(f.get('body')),reason=trim(f.get('reason'));if(!t)throw Error('请输入标题。');if(t===v.title&&body===v.body)throw Error('内容没有发生改变。');const n={id:uid(),parent:v.id,title:t,body,...(v.composition&&{composition:v.composition}),...(v.payload&&{payload:structuredClone(v.payload)}),...(v.journey&&{journey:v.journey}),author:state.author,at:now(),note:reason};i.versions.push(n);if(isProposal){state.proposals.push({id:uid(),spaceId:s.id,itemId:i.id,base:v.id,next:n.id,reason,status:'open',author:state.author,at:now()});event(`提出对「${v.title}」的修改：v${i.versions.length}（尚未采用）`,s.id)}else event(`从「${v.title}」创建分支版本 v${i.versions.length}`,s?.id||null);selectedVersion=n.id;closeModal();if(isProposal)tab='contributions';persistRender(isProposal?'提议已提交，原版本不变。':'分支版本已创建。')})}
function diffLines(a,b){let A=a.split('\n'),B=b.split('\n');if(A.length*B.length>1000000)return {a:A.map(l=>[l,'']),b:B.map(l=>[l,'']),limited:true};let dp=Array.from({length:A.length+1},()=>new Uint32Array(B.length+1));for(let i=A.length-1;i>=0;i--)for(let j=B.length-1;j>=0;j--)dp[i][j]=A[i]===B[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);let x=0,y=0,aa=[],bb=[];while(x<A.length||y<B.length){if(x<A.length&&y<B.length&&A[x]===B[y]){aa.push([A[x++],'']);bb.push([B[y++],''])}else if(y<B.length&&(x===A.length||dp[x][y+1]>=dp[x+1][y])){bb.push([B[y++],'add'])}else aa.push([A[x++],'del'])}return{a:aa,b:bb,limited:false}}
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
  const recordsHtml=(b.records||[]).length?`<section class="bundle-section"><h3>新建原子记录 · ${b.records.length}</h3>${b.records.map(r=>`<div class="bundle-item">
    <div class="meta">${kindHTML(r.kind)}${r.ref?` <span class="tag">临时引用 ${h(r.ref)}</span>`:''}</div>
    <strong>${h(r.title)}</strong>
    <div class="bodytext">${h(r.body||'')}</div>
    ${r.payload?.type==='table'?tabMarkup(r.payload,50):r.payload?`<pre class="meta">${h(JSON.stringify(r.payload,null,2))}</pre>`:''}
  </div>`).join('')}</section>`:'';
  const updatesHtml=(b.updates||[]).length?`<section class="bundle-section"><h3>更新已有记录 · ${b.updates.length}</h3>${b.updates.map(u=>{
    const a=version(u.itemId,u.base), isStale=ref(s,u.itemId)?.versionId!==u.base;
    const cand={title:u.title,body:u.body,payload:u.payload!==undefined?u.payload:a?.payload,journey:u.journey};
    const d=a?diffLines(journeyDiff(a),journeyDiff(cand)):null;
    return `<div class="bundle-item">
      <div class="meta"><strong>${h(a?.title||u.itemId)}</strong> · 基于 ${a?numberOf(u.itemId,u.base):u.base} ${isStale?'<span class="tag open">基线已变</span>':''}</div>
      ${u.payload?.type==='table'?tabMarkup(u.payload,50):''}
      ${d?`<div class="diff-grid"><div class="diff-col"><h4>原基线</h4>${d.a.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div><div class="diff-col"><h4>新候选</h4>${d.b.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div></div>`:''}
    </div>`;
  }).join('')}</section>`:'';
  const relationsHtml=(b.relations||[]).length?`<section class="bundle-section"><h3>拟建关系 · ${b.relations.length}</h3><div class="bundle-item">${b.relations.map(r=>`<div class="linkrow"><span>${h(nameOf(r.from))}</span><span class="tag">${h(r.type)} →</span><span>${h(nameOf(r.to))}</span></div>`).join('')}</div></section>`:'';
  const placementsHtml=(b.placements||[]).length?`<section class="bundle-section"><h3>拟归位结构 · ${b.placements.length}</h3><div class="bundle-item">${b.placements.map(pl=>{
    const existing=head?.parts?.find(pt=>pt.id===pl.partId);
    const partLabel=existing?existing.name:`新部分：${pl.partName||pl.partId}`;
    return `<div class="linkrow"><span>◈ ${h(partLabel)} ${existing?'':'<span class="tag">新建部分</span>'}</span><span>${h(nameOf(pl.member))} ${pl.entry?'<span class="tag adopted">入口</span>':''}</span></div>`;
  }).join('')}</div></section>`:'';
  const checksHtml=(b.checks||[]).length?`<section class="bundle-section"><h3>预注册冷入口验收问题 · ${b.checks.length}</h3><ol class="bundle-checks">${b.checks.map(c=>`<li>${h(c)}</li>`).join('')}</ol></section>`:'';
  modal('复合提案包',`<div class="actions"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span><span class="tag">复合提案</span><span class="subtitle">${h(s.name)} · ${h(p.author)} · ${fmt(p.at)}</span></div>
    <h3 style="margin-top:12px">${h(p.title)}</h3>
    <div class="subtitle">${h(bundleSummaryText(p))}</div>
    <p class="proposal-note" style="margin-top:10px">${h(p.reason||'未填写说明')}</p>
    ${stale&&p.status==='open'?'<div class="notice warn">此提案包中部分更新的基线已在空间内变化，不能直接整体采用。可保留分支并从当前版本重新提出。</div>':''}
    ${recordsHtml}${updatesHtml}${relationsHtml}${placementsHtml}${checksHtml}`,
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
function about(){modal('关于 Concresco',`<p><strong>Concresco v0.4 · 文件持久化工作区与多协议协作雏形。</strong></p><p>保留独立记录、跨空间引用、版本、关系、贡献与模拟工具。空间内部结构可独立编辑、提交、比较、采用、保留分支并继续发展任意历史版本。</p><p>支持版本化原生数据表、受控表格计算、精确输入版本引用与 v0.1–v0.3 数据导入。</p><div class="notice">服务模式使用文件工作区，可通过浏览器、HTTP API、CLI 和 MCP 访问。单文件模式使用当前浏览器保存原型数据。</div>${field('本地参与者名称','author',state.author,'input','required maxlength="80"')}<p class="subtitle">${workspace.enabled?'服务模式下导入会先显示新增与冲突预览，不会静默覆盖现有记录。':'单文件模式下导入数据将替换当前浏览器本地数据；请先导出备份。'}初始资料是对讨论的摘要或明确标注的示例，并非正式采纳结果。</p>`,submitFoot('保存设置'),f=>{let name=trim(f.get('author'));if(!name)throw Error('参与者名称不能为空。');state.author=name;closeModal();persistRender('本地参与者名称已更新。')})}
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
document.addEventListener('input',e=>{if(globalThis.ConcrescoViews)ConcrescoViews.handleInput(vxCtx(),e);if(e.target.id==='search'){filter=e.target.value;const s=space(current),rs=getRefs(),list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;if(s?.view==='simulation'&&tab==='overview')return;$('recordArea').innerHTML=tab==='overview'&&s?.view==='network'?graph(list):cards(list,s?.view||'cards')}else if(e.target.id==='mpc'||e.target.id==='spend'){state.sim[e.target.id]=Number(e.target.value);updateSim();if(!workspace.enabled)save()}});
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
 if (workspace.busy || workspace.dirty) return;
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
 setInterval(async()=>{
  if(workspace.busy||document.hidden)return;
  if(!workspace.revision){
   if(connectionLost&&!workspace.dirty)workspace.read().then(setWorkspaceState).catch(()=>{});
   return;
  }
  try{
   const result=await workspace.head();
   const hasUpdate=result.revision!==workspace.revision;
   if(connectionLost||hasUpdate!==newerRevision){connectionLost=false;newerRevision=hasUpdate;workspaceStatus()}
  }catch{
   if(!connectionLost){connectionLost=true;workspaceStatus()}
  }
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
    context(){
      const q=new URLSearchParams(location.hash.slice(1))
      const s=space(q.get('read'))||space(current)
      const id=detailOpen&&selected||q.get('chart')||q.get('focus')||q.get('record')
      const v=id&&(detailOpen&&selected===id&&version(id,selectedVersion)||currentV(id,s))
      const label=s?.name||'主空间'
      const title=v?.title||$('main')?.querySelector('h1,h2')?.textContent||''
      const source=[label,title,q.get('year'),v?.id].filter(Boolean).join(' · ')
      const pick=window.getSelection()
      const evidence=[pick?.anchorNode&&($('main').contains(pick.anchorNode)||$('detail').contains(pick.anchorNode))?pick.toString().slice(0,2200):'',v?.body,v?.payload&&JSON.stringify(v.payload),$('main')?.innerText].filter(Boolean).join('\n').slice(0,14000)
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
 (!v&&!family&&!part&&!q?'<p>选择分区、对象或关系类型后展开明细。</p>':filtered.map(e=>'<article>'+button(title(e.from),'focus',e.from)+' → <b>'+h(e.type)+'</b> → '+button(title(e.to),'focus',e.to)+'<small>'+h(familyOf(e))+' · 条件 '+h(e.conditions||'未填')+' · 依据 '+h(e.basis||'未填')+' ? '+h(e.id)+'</small></article>').join(''))+'</section>'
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
