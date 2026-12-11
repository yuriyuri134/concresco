
'use strict';
const KEY='concresco.prototype.v03',OLD_KEYS=['concresco.prototype.v02','concresco.prototype.v01'];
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
function structureContributions(s=null){
 const ss=s?[s]:state.spaces;let rows=[];
 for(const sp of ss)for(const p of sp.structure.proposals.slice().reverse()){const r=structureRevision(sp,p.revisionId),isHead=sp.structure.head===r.id;rows.push(`<div class="proposal-row"><div style="min-width:0"><div class="actions"><span class="tag ${p.status==='adopted'?'adopted':p.status==='open'?'open':'kept'}">${isHead?'当前采用':structStatus[p.status]}</span><span class="tag">结构变更</span></div><div class="card-title">${h(sp.name)} · 结构 v${structureVersion(sp,r.id)}</div><p>${h(short(r.reason||'未填写说明',130))}</p><div class="meta">${h(r.author)} · ${fmt(r.at)}</div></div><button class="small" data-act="struct-compare" data-id="${h(sp.id)}" data-ver="${h(r.id)}">比较结构</button></div>`)}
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
 if(p&&f.has('partName')){p.name=trim(f.get('partName'));p.note=String(f.get('partNote')||'');p.members=f.getAll('partMember').map(String);p.children=f.getAll('partChild').map(String);}
}
function renderStructEditor(){
 const d=structDraft,s=space(d.spaceId),part=d.parts.find(p=>p.id===d.active);
 const checklist=(name,values,options,empty)=>`<div class="check-grid">${options.map(([id,label])=>`<label class="check-row"><input type="checkbox" name="${name}" value="${h(id)}" ${values.includes(id)?'checked':''}><span>${h(label)}</span></label>`).join('')||`<span class="subtitle">${empty}</span>`}</div>`;
 modal('发展空间结构',`<div class="notice">基于结构 v${structureVersion(s,d.base)} 编辑独立草案；提交前可修改多个部分，不会改变当前空间。删除部分不删除原记录。${d.derivedFrom?`<br>以历史／候选结构 v${structureVersion(s,d.derivedFrom)} 为草案素材，提交后仍须与当前结构比较；不是自动合并。`:d.base!==s.structure.head?'<br>正在发展非现行分支；若要采用，可再将其作为针对现行结构的新提议。':''}</div><div class="draft-layout"><div class="draft-nav"><div class="subtitle">部分 · ${d.parts.length}</div>${d.parts.map(p=>`<button type="button" class="draft-part ${p.id===d.active?'active':''}" data-act="draft-part" data-id="${h(p.id)}">${h(p.name||'未命名部分')}</button>`).join('')}<button type="button" class="small" data-act="draft-add">＋ 新部分</button></div><div class="draft-main">${part?`${field('部分名称','partName',part.name,'input','maxlength="120" required')}${field('组织说明','partNote',part.note,'textarea','maxlength="5000" style="min-height:70px"')}<div class="field"><label>纳入已有记录（可同时参与多个部分）</label>${checklist('partMember',part.members,[...s.refs.map(r=>[r.itemId,recordName(s,r.itemId)]),...part.members.filter(id=>!ref(s,id)).map(id=>[id,recordName(s,id)+'（已移出空间；取消选中或先恢复引用）'])],'此空间尚无记录')}</div><div class="field"><label>内部展开的其他部分</label>${checklist('partChild',part.children,d.parts.filter(p=>p.id!==part.id).map(p=>[p.id,p.name||'未命名部分']),'暂无其他部分')}</div><div class="actions"><button type="button" class="small" data-act="draft-move" data-value="up" ${d.parts[0].id===part.id?'disabled':''}>↑ 上移</button><button type="button" class="small" data-act="draft-move" data-value="down" ${d.parts.at(-1).id===part.id?'disabled':''}>↓ 下移</button><button type="button" class="small danger" data-act="draft-remove">移除部分</button></div>`:'<div class="empty">从新建部分开始，也可以提交空结构。</div>'}</div></div>${field('为什么改变这一结构？','structReason',d.reason,'textarea','maxlength="3000" style="min-height:75px"')}`,`<button type="button" data-act="close-modal">取消草案</button><button type="submit" class="primary">提交结构提议</button>`,()=>{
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
 for(const p of b.parts){const q=A.get(p.id);if(!q){add('add','新增部分：'+p.name);if(p.note)add('add','  说明：'+p.note);if(p.members.length)add('add','  纳入：'+labels(p.members,id=>recordName(s,id)));if(p.children.length)add('add','  内部展开：'+labels(p.children,id=>B.get(id)?.name||id));continue}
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
let state=workspace.enabled?{items:[],spaces:[],relations:[],proposals:[],events:[],sim:{mpc:.65,spend:10},author:'本地参与者'}:legacyWorkspace()||seed();
let storageOK=true;
let newerRevision=false;
let current=state.spaces[0]?.id||'all',tab=state.spaces.length?'structure':'overview',selected=null,selectedVersion=null,filter='',detailOpen=false;
const $=id=>document.getElementById(id);
function workspaceStatus(){
 const status=$('localStatus');
 if(!workspace.enabled){
  status.textContent=storageOK?'单文件模式 · 浏览器存储':'未持久保存 · 请导出';
  return;
 }
 if(workspace.busy){status.textContent='正在保存到工作区…';return}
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
 if(!space(current)&&current!=='all'){current=state.spaces[0]?.id||'all';tab=state.spaces.length?'structure':'overview'}
 if(selected&&!item(selected)){selected=null;selectedVersion=null;detailOpen=false}
 render();
}
function connectWorkspace(){
 modal('连接文件工作区',field('工作区凭据','credential','','input','type="password" required autocomplete="off"'),submitFoot('连接'),async form=>{
  const next=await workspace.read(String(form.get('credential')).trim());
  closeModal();
  current=next.spaces[0]?.id||'all';
  tab=next.spaces.length?'structure':'overview';
  setWorkspaceState(next);
 });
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
 if(workspace.busy&&act!=='export'&&act!=='close-modal'){toast('正在保存工作区。');return true}
 if(act==='workspace-connect'){connectWorkspace();return true}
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
 if(!workspace.revision){connectWorkspace();return true}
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
function choose(id,v){selected=id;selectedVersion=v||currentV(id)?.id||null;detailOpen=true;renderDetail();renderMain()}
function closeDetail(){selected=null;selectedVersion=null;detailOpen=false;render()}
function navigate(id){current=id;tab=id==='all'?'overview':'structure';filter='';selected=null;selectedVersion=null;detailOpen=false;render()}
function renderSidebar(){const s=state.spaces; $('sidebar').innerHTML=`<button class="primary new" data-act="new-item">＋ 新起点</button><button class="nav ${current==='all'?'active':''}" data-act="nav" data-id="all"><span class="navicon">▦</span>全部记录 <span class="count">${state.items.length}</span></button><div class="section-label">空间 / Spaces</div>${s.map(a=>`<button class="nav ${current===a.id?'active':''}" data-act="nav" data-id="${h(a.id)}"><span class="navicon">◈</span><span>${h(a.name)}</span><span class="count">${a.refs.length}</span></button>`).join('')}<button class="nav" data-act="new-space"><span class="navicon">＋</span>新建空间</button><div class="tip">记录可以独立存在，也可以进入多个空间。<br><br>各空间选择各自采用的记录与结构版本。内部部分可重叠、展开或暂不建立，不必按固定顺序进行研究与创造。</div>`}
function cards(refs,view){const list=refs.filter(r=>{const v=version(r.itemId,r.versionId);return v&&(!filter||`${v.title} ${v.body} ${klabel(item(r.itemId).kind)}`.toLowerCase().includes(filter.toLowerCase()))});if(!list.length)return `<div class="empty">${filter?'没有匹配的记录。':'这里还没有记录。可以直接创建起点，也可以引用已经存在的记录。'}</div>`;return `<div class="${view==='list'?'listcards':'card-grid'}">${list.map(r=>{const i=item(r.itemId),v=version(i.id,r.versionId),m=members(i.id);return `<button class="record ${selected===i.id?'selected':''}" data-act="select" data-id="${h(i.id)}" data-ver="${h(v.id)}"><div class="card-top">${kindHTML(i.kind)}</div><div class="card-title">${h(v.title)}</div><div class="excerpt">${h(v.body||'暂无正文')}</div><div class="card-foot"><span>v${i.versions.indexOf(v)+1} · ${m.length?m.length+' 个空间':'独立记录'}</span><span>查看 ↗</span></div></button>`}).join('')}</div>`}
function graph(refs){const ns=refs.filter(r=>item(r.itemId)&&(!filter||`${title(r.itemId)} ${currentV(r.itemId)?.body}`.toLowerCase().includes(filter.toLowerCase())));if(!ns.length)return '<div class="empty">暂无可呈现的记录。</div>';const nodes=ns.slice(0,60);const W=680,H=Math.max(290,Math.ceil(nodes.length/3)*100+35),cols=Math.min(3,nodes.length);const pos=new Map(nodes.map((r,i)=>[r.itemId,{x:(i%cols+.5)*W/cols,y:52+Math.floor(i/cols)*100}]));const edges=state.relations.filter(r=>pos.has(r.from)&&pos.has(r.to));return `<div class="network"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="当前空间的记录关系"><defs><marker id="arr" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#81998a"/></marker></defs>${edges.map(r=>{const a=pos.get(r.from),b=pos.get(r.to),dx=b.x-a.x,dy=b.y-a.y,d=Math.max(Math.abs(dx)/91,Math.abs(dy)/28,1),sx=a.x+dx/d,sy=a.y+dy/d,ex=b.x-dx/d,ey=b.y-dy/d;return `<path d="M${sx} ${sy} L${ex} ${ey}" stroke="#9aaa9e" stroke-width="1.3" fill="none" marker-end="url(#arr)"/>`}).join('')}${nodes.map(r=>{const p=pos.get(r.itemId),i=item(r.itemId),v=version(r.itemId,r.versionId);return `<g class="node" tabindex="0" role="button" aria-label="${h(v.title)}" data-act="select" data-id="${h(i.id)}" data-ver="${h(v.id)}"><rect x="${p.x-90}" y="${p.y-26}" width="180" height="52" rx="9" fill="${selected===i.id?'#e6eee8':'#f8faf7'}" stroke="${selected===i.id?'#71947e':'#d7e1d8'}"/><text x="${p.x}" y="${p.y-6}" font-size="10" fill="#64806b" text-anchor="middle">${h(klabel(i.kind))}</text><text x="${p.x}" y="${p.y+12}" font-size="12" font-weight="600" fill="#273c2e" text-anchor="middle">${h(short(v.title,13))}</text></g>`}).join('')}</svg></div><div class="statusbar">${edges.length} 条显式关系 · 图中最多呈现 60 条记录。线不代表工作顺序。</div><div class="rel-list">${edges.map(r=>`<div class="rel"><button class="flat small" data-act="select" data-id="${h(r.from)}">${h(title(r.from))}</button><span class="tag">${h(r.type)} →</span><button class="flat small" data-act="select" data-id="${h(r.to)}">${h(title(r.to))}</button></div>`).join('')||'<div class="subtitle">当前没有内部关系，可在记录详情中添加。</div>'}</div>`}
function simulation(){if(!ref(space(current),'econ-model'))return '<div class="empty">这个空间没有可用的演示模型。</div>';return `<div class="simulation"><div class="eyebrow">可交互工具 · 演示</div><h2>简单支出乘数</h2><p class="desc">ΔY = ΔG / (1 − c)。仅为简化教学模型，并非现实预测。</p><div class="sim-fields"><div class="field"><label for="mpc">边际消费倾向 c <span id="mpcLabel">${state.sim.mpc.toFixed(2)}</span></label><input id="mpc" type="range" min="0" max=".95" step=".05" value="${state.sim.mpc}"></div><div class="field"><label for="spend">额外支出 ΔG <span id="spendLabel">${state.sim.spend}</span> 单位</label><input id="spend" type="range" min="0" max="100" step="1" value="${state.sim.spend}"></div></div><div class="sim-stat"><div><span class="subtitle">模型推算的产出变化</span><div class="sim-num" id="simResult">—</div></div><span class="subtitle" id="multiplier"></span></div><svg class="sim-chart" viewBox="0 0 500 154" role="img" aria-label="额外支出与产出变化比较"><text x="8" y="34" fill="#657368" font-size="12">支出变化</text><rect x="100" y="17" width="360" height="25" rx="4" fill="#edf1ed"/><rect id="barG" x="100" y="17" width="0" height="25" rx="4" fill="#a2b6a7"/><text x="8" y="87" fill="#657368" font-size="12">产出变化</text><rect x="100" y="70" width="360" height="25" rx="4" fill="#edf1ed"/><rect id="barY" x="100" y="70" width="0" height="25" rx="4" fill="#315e4b"/><text x="100" y="125" font-size="11" fill="#68746c">相对比例（随参数变化重新缩放）</text></svg><button class="primary" data-act="save-sim">将本次结果保存为研究记录</button><div class="notice">模型假设：价格固定、存在闲置产能、无税收、无进口、无利率反应。计算结果不是现实观测。此工具为原型内置示例，并非通用代码运行器。</div></div>`}
function updateSim(){if(!$('simResult'))return;let {mpc,spend}=state.sim,y=spend/(1-mpc);$('mpcLabel').textContent=mpc.toFixed(2);$('spendLabel').textContent=spend;$('simResult').textContent=y.toFixed(2)+' 单位';$('multiplier').textContent='乘数 '+(1/(1-mpc)).toFixed(2);const max=Math.max(y,spend,1);$('barG').setAttribute('width',360*spend/max);$('barY').setAttribute('width',360*y/max)}
function proposals(){const ps=state.proposals.filter(p=>current==='all'||p.spaceId===current).slice().reverse();if(!ps.length)return '<div class="empty">还没有贡献提议。在任意空间记录的详情中，选择「提出修改」，即可创建独立版本并比较。</div>';return ps.map(p=>{const v=version(p.itemId,p.next);return `<div class="proposal-row"><div style="min-width:0"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span><div class="card-title">${h(v.title)}</div><p>${h(short(p.reason,130))}</p><div class="meta">${h(p.author)} · ${h(space(p.spaceId).name)} · ${fmt(p.at)}</div></div><button class="small" data-act="compare" data-id="${h(p.id)}">查看差异</button></div>`}).join('')}
function events(){const ev=state.events.filter(e=>current==='all'||e.spaceId===current||e.spaceId===null);return ev.length?`<div class="panel">${ev.map(e=>`<div class="event"><time>${fmt(e.at)}</time><div><strong>${h(e.author)}</strong><br>${h(e.text)}</div></div>`).join('')}</div>`:'<div class="empty">暂无历史记录。</div>'}
function renderMain(){const s=space(current),all=current==='all'||!s,rs=getRefs(),view=s?.view||'cards',pnum=state.proposals.filter(p=>p.status==='open'&&(all||p.spaceId===current)).length+(all?state.spaces.reduce((n,x)=>n+pendingStructures(x),0):pendingStructures(s));let html=`<div class="eyebrow">${all?'ALL RECORDS':'OBJECT SPACE'} · CONCRESCO</div><div class="spacehead"><div><h1>${all?'全部记录':h(s.name)}</h1><p class="desc">${all?'不要求记录先属于一个对象或空间。这里显示各记录的原始版本；空间内可采用不同版本。':h(s.description||'一个可以继续形成、组织和发展的空间。')}</p></div><div class="actions">${all?'':`<button class="small" data-act="link-item">引用记录</button><button class="small" data-act="edit-space">编辑空间</button>`}<button class="primary" data-act="new-item">＋ 创建记录</button><button data-act="new-table">＋ 数据表</button></div></div><div class="tabs">${[...(!all?[['structure','结构']]:[]),['overview',all?'全部记录':'记录'],['research','研究'],['contributions','贡献'+(pnum?' · '+pnum:'')],['history','历史']].map(([id,label])=>`<button class="tab ${tab===id?'active':''}" data-act="tab" data-id="${id}">${label}</button>`).join('')}</div>`;
 if(tab==='structure'&&!all)html+=structureView(s);
 else if(tab==='overview'||tab==='research'){const list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;html+=`<div class="toolbar"><h2>${tab==='research'?'研究与探索':'空间中的记录'} <span class="muted" style="font-size:12px;font-weight:400">${list.length}</span></h2><input type="search" id="search" class="search-input" placeholder="搜索记录…" aria-label="搜索记录" value="${h(filter)}">${!all&&tab==='overview'?`<div class="seg" aria-label="视图选择">${[['cards','卡片'],['list','脉络'],['network','关系'],...(ref(s,'econ-model')?[['simulation','模拟']]:[])].map(([id,label])=>`<button data-act="view" data-id="${id}" class="${view===id?'active':''}">${label}</button>`).join('')}</div>`:''}</div><div id="recordArea">${tab==='overview'&&view==='network'?graph(list):tab==='overview'&&view==='simulation'?simulation():cards(list,view)}</div>`;if(tab==='overview'&&all){const un=state.items.filter(i=>!members(i.id).length).length;html+=`<div class="notice">${un} 条记录目前独立存在。可选中任意记录，从它形成一个新空间，或引用到已有空间。</div>`}}
 else if(tab==='contributions')html+=`<div class="toolbar"><h2>贡献与演化</h2><span class="subtitle">记录版本与空间结构分别采用</span></div>${structureContributions(all?null:s)}${proposals()}`;
 else html+=`<div class="toolbar"><h2>变化历史</h2><span class="subtitle">本地记录 · 不代表外部现实变化</span></div>${events()}`;
 html+=`<footer>Concresco · 设计与运行雏形 &nbsp; | &nbsp; 本地数据、单机参与、示例内容可修改</footer>`;$('main').innerHTML=html;updateSim();}
function renderDetail(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);$('detail').classList.toggle('open',detailOpen&&!!i);$('overlay').classList.toggle('show',detailOpen&&!!i);if(!i||!v){$('detail').innerHTML='<div class="detail-top"><span class="eyebrow" style="margin:0">CONTEXT</span></div><div style="padding:25px 3px"><h2>选择一个记录</h2><p class="desc">查看其内容、版本、所处空间、关系以及可以进行的改变。</p><div class="notice">空间不是记录的唯一容器。同一记录可以被多个空间引用，并保留各自的采用版本。</div></div>';return}const active=ref(space(current),i.id);const ms=members(i.id),rel=state.relations.filter(r=>r.from===i.id||r.to===i.id);$('detail').innerHTML=`<div class="detail-top"><span class="eyebrow" style="margin:0">RECORD DETAIL</span><button class="flat small" data-act="close-detail" aria-label="关闭详情">✕</button></div>${kindHTML(i.kind)}<div class="title">${h(v.title)}</div><div class="meta">v${i.versions.indexOf(v)+1} · ${h(v.author)} · ${fmt(v.at)}${active?.versionId===v.id?' · 当前采用':''}</div><div class="bodytext">${h(v.body||'暂无正文')}</div>${v.payload?.type==='table'?tableDetail(i,v):''}<div class="actions"><button class="primary" data-act="${active&&active.versionId===v.id?'propose':'revise'}">${active&&active.versionId===v.id?'提出修改':'创建分支版本'}</button><button data-act="space-from-item">形成新空间</button><button data-act="link-to-space">引用到空间</button></div><div class="detail-section"><h3>所属空间 · ${ms.length}</h3>${ms.length?ms.map(s=>`<div class="linkrow"><button class="flat small" data-act="nav" data-id="${h(s.id)}">◈ ${h(s.name)}</button><span class="tag">采用 v${i.versions.indexOf(version(i.id,ref(s,i.id).versionId))+1}</span></div>`).join(''):'<p class="subtitle">目前是一条独立记录。</p>'}${active?'<button class="flat small danger" data-act="unlink">移出当前空间（不删除记录）</button>':''}${active?`<div class="subtitle" style="margin-top:8px">当前结构位置：${h(structureHead(space(current)).parts.filter(p=>p.members.includes(i.id)).map(p=>p.name).join('、')||'尚未编入部分')}</div>`:''}</div><div class="detail-section"><h3>关系 · ${rel.length}</h3>${rel.map(r=>{const out=r.from===i.id,other=out?r.to:r.from;return `<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(other)}">${out?'→':'←'} ${h(title(other))}</button><span class="tag">${h(r.type)}</span></div>`}).join('')||'<p class="subtitle">尚未建立关系。</p>'}<button class="small" data-act="new-relation">＋ 建立关系</button></div><div class="detail-section"><h3>版本 · ${i.versions.length}</h3>${i.versions.slice().reverse().map(a=>`<div class="linkrow"><button class="flat small" data-act="select" data-id="${h(i.id)}" data-ver="${h(a.id)}">v${i.versions.indexOf(a)+1} ${h(short(a.title,17))}</button>${a.id===v.id?'<span class="tag">正在查看</span>':a.id===active?.versionId?'<span class="tag">已采用</span>':''}</div>`).join('')}<div class="meta">记录 ID：${h(i.id)}</div></div>`}
function render(){renderSidebar();renderMain();renderDetail();workspaceStatus()}
function modal(title,content,foot='',submit){const d=$('dialog');d.innerHTML=`<form id="modalForm"><div class="modal-head"><h2 id="modalTitle">${h(title)}</h2><button type="button" class="flat" data-act="close-modal" aria-label="关闭">✕</button></div><div class="modal-content">${content}<div id="modalError" role="alert" style="color:#9b443b;font-size:13px"></div></div><div class="modal-foot">${foot||'<button type="button" data-act="close-modal">关闭</button>'}</div></form>`;if(!d.open)d.showModal();$('modalForm').onsubmit=async e=>{e.preventDefault();if(submit){try{await submit(new FormData(e.target))}catch(err){const error=$('modalError');if(error)error.textContent=err.message||'操作失败'}}};}
function closeModal(){$('dialog').close()}
const field=(label,name,value='',type='input',extra='')=>`<div class="field"><label for="f-${name}">${h(label)}</label>${type==='textarea'?`<textarea id="f-${name}" name="${name}" ${extra}>${h(value)}</textarea>`:`<input id="f-${name}" name="${name}" value="${h(value)}" ${extra}>`}</div>`;
const selectField=(label,name,options,chosen='',extra='')=>`<div class="field"><label for="f-${name}">${h(label)}</label><select id="f-${name}" name="${name}" ${extra}>${options.map(([id,label])=>`<option value="${h(id)}" ${id===chosen?'selected':''}>${h(label)}</option>`).join('')}</select></div>`;
const submitFoot=label=>`<button type="button" data-act="close-modal">取消</button><button class="primary" type="submit">${label}</button>`;
function createItem({kind,title,body,spaceId,author,payload}){const id=uid(),v=uid();state.items.push({id,kind,versions:[{id:v,parent:null,title,body,author,at:now(),...(payload?{payload}: {})}]});if(spaceId)space(spaceId).refs.push({itemId:id,versionId:v});event(`创建${klabel(kind)}「${title}」${spaceId?'并纳入空间':'（独立记录）'}`,spaceId||null);return{id,v}}
function newItem(){modal('创建新起点',`<p class="desc">可以从任何性质的记录开始。不需要先定义对象或目标。</p>${selectField('性质','kind',Object.entries(kinds).filter(([k])=>k!=='dataset').map(([k,a])=>[k,a[0]]),'question')}${field('标题','title','','input','required maxlength="160"')}${field('内容','body','','textarea','maxlength="50000" placeholder="观察、问题、想法、材料说明……"')}${selectField('初始所在空间','space',[['','暂不加入空间'],...state.spaces.map(s=>[s.id,s.name])],space(current)?.id||'')}`,submitFoot('创建记录'),f=>{const title=trim(f.get('title'));if(!title)throw Error('请输入标题。');const sp=String(f.get('space'));const r=createItem({kind:String(f.get('kind')),title,body:trim(f.get('body')),spaceId:sp,author:state.author});closeModal();current=sp||'all';tab='overview';filter='';selected=r.id;selectedVersion=r.v;detailOpen=true;persistRender('新起点已创建。')})}
function newSpace(from=false){const i=from?item(selected):null,v=from?(version(selected,selectedVersion)||currentV(selected)):null;modal(from?'从记录形成新空间':'新建空间',`${from?`<p class="notice">引用「${h(v.title)}」的当前所选版本，不复制原件。</p>`:'<p class="desc">空间可以从明确对象开始，也可以暂时为空。</p>'}${field('名称','name',v?.title||'','input','required maxlength="100"')}${field('说明','description','','textarea','maxlength="5000"')}`,submitFoot('建立空间'),f=>{let name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');let s={id:uid(),name,description:trim(f.get('description')),refs:i?[{itemId:i.id,versionId:v.id}]:[],view:'cards',createdAt:now()};s.structure=initialStructure(s);state.spaces.push(s);event(`形成空间「${name}」${i?'，引用「'+v.title+'」':''}`,s.id);closeModal();current=s.id;tab='structure';filter='';selected=i?.id||null;selectedVersion=v?.id||null;detailOpen=!!i;persistRender('空间已建立。')})}
function editSpace(){const s=space(current);if(!s)return;modal('编辑空间',field('名称','name',s.name,'input','required maxlength="100"')+field('说明','description',s.description,'textarea','maxlength="5000"'),submitFoot('保存'),f=>{const name=trim(f.get('name'));if(!name)throw Error('请输入空间名称。');const old=s.name;s.name=name;s.description=trim(f.get('description'));event(`更新空间「${old}」的名称或说明`,s.id);closeModal();persistRender('空间说明已更新。')})}
function linkItem(){const s=space(current);if(!s)return;const available=state.items.filter(i=>!ref(s,i.id));if(!available.length){toast('所有记录都已引用到此空间。');return}const opts=available.flatMap(i=>i.versions.map((v,j)=>[`${i.id}|${v.id}`,`${v.title} · v${j+1}`]));modal('引用已有记录',`<p class="desc">选择确切版本。记录本身仍保持独立，其他空间的采用状态不会改变。</p>${selectField('记录及版本','record',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const [id,v]=String(f.get('record')).split('|');if(ref(s,id)||!version(id,v))throw Error('引用已存在或版本无效。');if(workspace.enabled){const next=await workspace.reference(s.id,id,v);closeModal();selected=id;selectedVersion=v;detailOpen=true;setWorkspaceState(next);toast('已引用原记录。');return}s.refs.push({itemId:id,versionId:v});event(`引用「${version(id,v).title}」`,s.id);closeModal();selected=id;selectedVersion=v;detailOpen=true;persistRender('已引用原记录。')})}
function linkToSpace(){const i=item(selected),v=version(selected,selectedVersion)||currentV(selected);const opts=state.spaces.filter(s=>!ref(s,i.id)).map(s=>[s.id,s.name]);if(!opts.length){toast('所有现有空间都已引用此记录；可以形成新空间。');return}modal('引用到已有空间',`<p class="desc">引用「${h(v.title)}」v${i.versions.indexOf(v)+1}，不复制原件。</p>${selectField('目标空间','space',opts,opts[0][0])}`,submitFoot('引用'),async f=>{const s=space(String(f.get('space')));if(!s||ref(s,i.id))throw Error('目标空间或引用无效。');if(workspace.enabled){const next=await workspace.reference(s.id,i.id,v.id);closeModal();setWorkspaceState(next);toast('引用已建立。');return}s.refs.push({itemId:i.id,versionId:v.id});event(`引用「${v.title}」`,s.id);closeModal();persistRender('引用已建立。')})}
function relation(){const i=item(selected);const opts=state.items.filter(a=>a.id!==i.id).map(a=>[a.id,title(a.id)]);if(!opts.length){toast('至少需要两条记录。');return}modal('建立关系',`<p class="desc">从「${h(title(i.id))}」指向另一条记录。关系类型由参与者决定。</p>${selectField('目标记录','to',opts,opts[0][0])}${field('关系类型','type','相关','input','required maxlength="50"')}`,submitFoot('建立关系'),f=>{const to=String(f.get('to')),type=trim(f.get('type'));if(!item(to)||!type)throw Error('请选择目标并填写关系类型。');if(state.relations.some(r=>r.from===i.id&&r.to===to&&r.type===type))throw Error('同样的关系已存在。');state.relations.push({id:uid(),from:i.id,to,type});event(`建立关系「${title(i.id)}」—${type}→「${title(to)}」`,space(current)?.id||null);closeModal();persistRender('关系已建立。')})}
function propose(mode){const i=item(selected),v=version(i.id,selectedVersion)||currentV(i.id),s=space(current),isProposal=mode==='propose'&&ref(s,i.id)?.versionId===v.id;if(v.payload?.type==='table'){editTable(i,v,isProposal);return}modal(isProposal?'提出修改':'创建分支版本',`<p class="desc">基于 v${i.versions.indexOf(v)+1} 创建新的不可覆盖版本。${isProposal?'提议待讨论，当前空间的采用版本保持不变。':'此操作不自动改变任何空间的采用版本。可引用至新空间作为独立发展方向。'}</p>${field('标题','title',v.title,'input','required maxlength="160"')}${field('新内容','body',v.body,'textarea','maxlength="50000" style="min-height:230px"')}${field(isProposal?'为什么提出这一改变？':'版本说明','reason','','textarea','maxlength="3000" style="min-height:74px" placeholder="改变了什么、依据是什么（可选）"')}`,submitFoot(isProposal?'提交提议':'创建版本'),f=>{const t=trim(f.get('title')),body=String(f.get('body')),reason=trim(f.get('reason'));if(!t)throw Error('请输入标题。');if(t===v.title&&body===v.body)throw Error('内容没有发生改变。');const n={id:uid(),parent:v.id,title:t,body,author:state.author,at:now(),note:reason};i.versions.push(n);if(isProposal){state.proposals.push({id:uid(),spaceId:s.id,itemId:i.id,base:v.id,next:n.id,reason,status:'open',author:state.author,at:now()});event(`提出对「${v.title}」的修改：v${i.versions.length}（尚未采用）`,s.id)}else event(`从「${v.title}」创建分支版本 v${i.versions.length}`,s?.id||null);selectedVersion=n.id;closeModal();if(isProposal)tab='contributions';persistRender(isProposal?'提议已提交，原版本不变。':'分支版本已创建。')})}
function diffLines(a,b){let A=a.split('\n'),B=b.split('\n');if(A.length*B.length>1000000)return {a:A.map(l=>[l,'']),b:B.map(l=>[l,'']),limited:true};let dp=Array.from({length:A.length+1},()=>new Uint32Array(B.length+1));for(let i=A.length-1;i>=0;i--)for(let j=B.length-1;j>=0;j--)dp[i][j]=A[i]===B[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);let x=0,y=0,aa=[],bb=[];while(x<A.length||y<B.length){if(x<A.length&&y<B.length&&A[x]===B[y]){aa.push([A[x++],'']);bb.push([B[y++],''])}else if(y<B.length&&(x===A.length||dp[x][y+1]>=dp[x+1][y])){bb.push([B[y++],'add'])}else aa.push([A[x++],'del'])}return{a:aa,b:bb,limited:false}}
function publicationLink(proposal){
 const url=proposal.source?.url;
 if(proposal.source?.type!=='github-pull-request')return '';
 if(proposal.source?.verified!==true)return '<p class="subtitle">外部来源声明（未验证）：'+h(String(url||proposal.source?.type||''))+'</p>';
 if(typeof url!=='string'||!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9][0-9]*$/.test(url))return '';
 return '<p class="subtitle"><a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">GitHub PR 来源</a> · 已验证</p>';
}
function compare(id){const p=state.proposals.find(p=>p.id===id);if(!p)return;const i=item(p.itemId),a=version(i.id,p.base),b=version(i.id,p.next),s=space(p.spaceId),r=ref(s,i.id),stale=r?.versionId!==p.base,d=diffLines(diffContent(a),diffContent(b));modal('贡献比较',`<div class="actions"><span class="tag ${h(p.status)}">${h(stateLabels[p.status])}</span><span class="subtitle">${h(s.name)} · ${h(p.author)}</span></div><p class="proposal-note" style="margin-top:12px">${h(p.reason||'未填写说明')}</p>${publicationLink(p)}${stale&&p.status==='open'?'<div class="notice warn">当前空间采用的版本已改变，或引用已移除。不能覆盖采用此旧基线提议；可保留分支，并从当前版本重新提出修改。</div>':''}<div class="diff-grid"><div class="diff-col"><h3>原基线 · v${i.versions.indexOf(a)+1}</h3>${d.a.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div><div class="diff-col"><h3>新版本 · v${i.versions.indexOf(b)+1}</h3>${d.b.map(([t,c])=>`<div class="diff-line ${c}">${h(t)||'&nbsp;'}</div>`).join('')}</div></div><p class="subtitle" style="margin-top:10px">${d.limited?'内容过长，显示并排原文，未进行行级标记。':'绿色为新增行，红色为删除行。这是文本与结构化行差异，不是语义裁决。'}</p>`,`<button type="button" data-act="close-modal">关闭</button>${p.status==='open'?`<button type="button" data-act="decide" data-id="${h(p.id)}" data-value="kept">保留分支</button><button type="button" class="primary" data-act="decide" data-id="${h(p.id)}" data-value="adopted" ${stale?'disabled':''}>在本空间采用</button>`:''}`)}
function decide(id,value){const p=state.proposals.find(p=>p.id===id),s=space(p?.spaceId),r=ref(s,p?.itemId);if(!p||p.status!=='open')return;if(value==='adopted'){if(r?.versionId!==p.base){toast('基线已变化，不能直接采用。');return}r.versionId=p.next}else if(value!=='kept')return;p.status=value;p.decidedAt=now();event(`${value==='adopted'?'采用':'保留分支'}「${version(p.itemId,p.next).title}」；${value==='adopted'?'仅改变此空间所选版本':'当前采用版本保持不变'}`,s.id);if(value==='adopted'&&selected===p.itemId&&current===s.id)selectedVersion=p.next;closeModal();persistRender(value==='adopted'?'已采用新版本，其他空间不受影响。':'分支已保留。')}
function saveSim(){const s=space(current),{mpc,spend}=state.sim;if(!s)return;const result=spend/(1-mpc);const r=createItem({kind:'research',title:`乘数模拟结果 · c=${mpc.toFixed(2)}`,body:`演示模型：ΔY = ΔG / (1 − c)\n边际消费倾向 c = ${mpc.toFixed(2)}\n额外政府支出 ΔG = ${spend} 单位\n模型产出变化 ΔY = ${result.toFixed(2)} 单位\n\n这是一项简化模型计算结果，不是现实观察。假设见「简单支出乘数 · 演示模型」。`,spaceId:s.id,author:state.author});state.relations.push({id:uid(),from:r.id,to:'econ-model',type:'模型计算结果'});selected=r.id;selectedVersion=r.v;detailOpen=true;persistRender('模拟结果已保存为独立研究记录。')}
function exportData(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Concresco-data-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('已生成本地数据备份。')}
function about(){modal('关于 Concresco',`<p><strong>Concresco v0.4 · 文件持久化工作区与多协议协作雏形。</strong></p><p>保留独立记录、跨空间引用、版本、关系、贡献与模拟工具。空间内部结构可独立编辑、提交、比较、采用、保留分支并继续发展任意历史版本。</p><p>支持版本化原生数据表、受控表格计算、精确输入版本引用与 v0.1–v0.3 数据导入。</p><div class="notice">服务模式使用文件工作区，可通过浏览器、HTTP API、CLI 和 MCP 访问。单文件模式使用当前浏览器保存原型数据。</div>${field('本地参与者名称','author',state.author,'input','required maxlength="80"')}<p class="subtitle">${workspace.enabled?'服务模式下导入会先显示新增与冲突预览，不会静默覆盖现有记录。':'单文件模式下导入数据将替换当前浏览器本地数据；请先导出备份。'}初始资料是对讨论的摘要或明确标注的示例，并非正式采纳结果。</p>`,submitFoot('保存设置'),f=>{let name=trim(f.get('author'));if(!name)throw Error('参与者名称不能为空。');state.author=name;closeModal();persistRender('本地参与者名称已更新。')})}
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el||el.disabled)return;const {act,id,ver,value}=el.dataset;if(workspaceAction(act))return;switch(act){case'struct-edit':startStructDraft();break;case'struct-continue':startStructDraft(id,ver,'continue');break;case'struct-reapply':startStructDraft(id,ver,'reapply');break;case'draft-add':case'draft-part':case'draft-remove':case'draft-move':editStructDraft(act,id,value);break;case'struct-compare':compareStructure(id,ver);break;case'struct-decide':decideStructure(id,ver,value);break;case'struct-focus':{const target=document.getElementById('part-'+id);if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.classList.add('flash');setTimeout(()=>target.classList.remove('flash'),1000)}break}case'new-table':editTable();break;case'table-full':showTable(id,ver);break;case'table-run':runTableDialog(id,ver);break;case'input-ref':{closeModal();choose(id,ver);break}case'nav':navigate(id);break;case'new-item':newItem();break;case'new-space':newSpace();break;case'edit-space':editSpace();break;case'space-from-item':newSpace(true);break;case'select':choose(id,ver);break;case'close-detail':closeDetail();break;case'tab':tab=id;filter='';renderMain();break;case'view':{const s=space(current);if(s){s.view=id;save();renderMain()}break}case'link-item':linkItem();break;case'link-to-space':linkToSpace();break;case'new-relation':relation();break;case'propose':propose('propose');break;case'revise':propose('revise');break;case'compare':compare(id);break;case'decide':decide(id,value);break;case'save-sim':saveSim();break;case'close-modal':closeModal();break;case'export':exportData();break;case'import':$('importFile').click();break;case'about':about();break;case'unlink':{const s=space(current),i=item(selected);if(!s||!i)break;if(structureHead(s).parts.some(p=>p.members.includes(i.id))){toast('这条记录仍在当前采用的结构中。请先采用移除此记录位置的结构变更，再移出空间。');break}modal('移出当前空间',`<p>移出「${h(title(i.id))}」的引用？原记录、所有版本、关系及其他空间不受影响。</p>`,`<button type="button" data-act="close-modal">取消</button><button type="submit" class="danger">移出引用</button>`,async()=>{if(workspace.enabled){const next=await workspace.unreference(s.id,i.id);closeModal();selected=null;selectedVersion=null;detailOpen=false;setWorkspaceState(next);toast('已移出引用。');return}s.refs=s.refs.filter(r=>r.itemId!==i.id);event(`移出「${title(i.id)}」的空间引用，保留原件`,s.id);closeModal();selected=null;detailOpen=false;persistRender('已移出引用。')});break}}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('svg [data-act]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});
document.addEventListener('input',e=>{if(e.target.id==='search'){filter=e.target.value;const s=space(current),rs=getRefs(),list=tab==='research'?rs.filter(r=>['question','research','observation','activity','tool','dataset'].includes(item(r.itemId).kind)):rs;if(s?.view==='simulation'&&tab==='overview')return;$('recordArea').innerHTML=tab==='overview'&&s?.view==='network'?graph(list):cards(list,s?.view||'cards')}else if(e.target.id==='mpc'||e.target.id==='spend'){state.sim[e.target.id]=Number(e.target.value);updateSim();if(!workspace.enabled)save()}});
$('importFile').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>15*1024*1024)throw Error('文件过大。');const incoming=JSON.parse(await file.text());if(workspace.enabled){await previewImport(incoming);return}validate(incoming);modal('导入本地备份',`<p>将用备份中的 ${incoming.spaces.length} 个空间和 ${incoming.items.length} 条记录替换当前本地内容。</p><div class="notice warn">请确认已导出需要保留的当前数据。此操作不是合并。</div>`,submitFoot('确认替换'),()=>{state=incoming;current=state.spaces[0]?.id||'all';tab=state.spaces.length?'structure':'overview';selected=null;selectedVersion=null;detailOpen=false;filter='';closeModal();persistRender('备份已导入。')})}catch(err){toast(err.message||'导入失败。')}});
render();
document.addEventListener('change', event=>{
 if(workspace.enabled&&(event.target.id==='mpc'||event.target.id==='spend')&&!workspace.busy&&!workspace.dirty)void save();
});
if(workspace.enabled){
 workspace.read().then(setWorkspaceState).catch(error=>{
  if(error.status===401)connectWorkspace();
  else toast(error.message);
 });
 setInterval(async()=>{
  if(!workspace.revision||workspace.busy||document.hidden)return;
  try{
   const result=await workspace.head();
   const hasUpdate=result.revision!==workspace.revision;
   if(hasUpdate!==newerRevision){newerRevision=hasUpdate;workspaceStatus()}
  }catch{}
 },4000);
}else void save();
