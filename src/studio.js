(async function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const uid=()=>crypto.randomUUID(), copy=structuredClone;
const I=globalThis.Inquiry, bridge=globalThis.ConcrescoBrowser;
const paths={
 plus:'M12 5v14M5 12h14', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
 note:'M5 3h10l4 4v14H5ZM14 3v5h5M9 12h6M9 16h4',
 fork:'M6 8v8M6 15c0-5 12-1 12-7M9 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 map:'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM11 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 7l6 3M6 9l2 7m3 1 5-4',
 lab:'M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7 14h10',
 pages:'M5 4H2v16h3M8 4h4v16H8zM15 5l4-1 3 15-4 1z',
 x:'M6 6l12 12M18 6 6 18', pane:'M3 4h18v16H3zM15 4v16', menu:'M3 6h18M3 12h18M3 18h18',
 edit:'M4 16l-1 5 5-1L21 7l-5-5zM13 5l5 5',
 clock:'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v6l4 2',
 save:'M3 14v6h18v-6M12 3v12M7 10l5 5 5-5', quote:'M10 6H4v7h3l-2 5h3l2-5zM20 6h-6v7h3l-2 5h3l2-5z',
 sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
 check:'M4 12l5 5L20 6',link:'M9 8l3-3a5 5 0 1 1 7 7l-3 3M15 16l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8',
 box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10',bookmark:'M5 3h14v18l-7-5-7 5z',
 expand:'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6'
};
const icon=n=>n?'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>':'';
const btn=(a,t,n='',c='',id='')=>'<button type="button" data-a="'+a+'" data-id="'+esc(id)+'" class="'+c+'">'+icon(n)+'<span>'+esc(t)+'</span></button>';
const small=(a,t,n,id='')=>'<button type="button" data-a="'+a+'" data-id="'+esc(id)+'" class="ico" title="'+esc(t)+'" aria-label="'+esc(t)+'">'+icon(n)+'</button>';
const logo='<svg width="31" height="31" viewBox="-20 -20 40 40" fill="none" stroke="#5752c7" stroke-width="2.4">'+[0,60,120].map(r=>'<ellipse rx="8" ry="18" transform="rotate('+r+')"/>').join('')+'</svg>';
function initial(){
 const m=I.spaces();m.enabled=[true,true];
 return {current:'info',pages:[
 {id:'info',group:'新计算体系',title:'哪些差异可以忽略？',body:'假如我们只记录亮灯的总数，01 和 10 都可以写成 1。\n\n现在让这个记录参与下一次计算。我们能否只凭这个 1，推算出操作之后还有几盏灯亮着？',model:I.lamps(),caption:'两盏灯的状态',note:'',history:[]},
 {id:'action',group:'新计算体系',title:'操作改变了信息的边界',body:'如果只允许交换两盏灯的位置，两种状态始终亮着一盏灯。允许单独关掉 A，差别才显现出来。\n\n所以，判断两个状态能不能合并时，至少还需要说明允许做什么、打算观察什么。',origin:{id:'info',quote:'现在让这个记录参与下一次计算。',title:'哪些差异可以忽略？'},note:'',history:[]},
 {id:'limits',group:'新计算体系',title:'没有反例，等于可以合并吗？',body:'这里检查的是一张有限的状态表。只要遗漏一种可能的操作，模型内部完全一致的两条路径，在现实中仍可能分开。\n\n如果允许新的操作随时加入，怎样保留将来重新拆分的可能？',origin:{id:'info',quote:'假如我们只记录亮灯的总数',title:'哪些差异可以忽略？'},note:'',history:[]},
 {id:'return',group:'Concresco 设计',title:'返回原处，要记住什么？',origin:{id:'action',title:'操作改变了信息的边界',quote:'判断两个状态能不能合并时，至少还需要说明允许做什么、打算观察什么。'},body:'同一条记录在甲、乙两个空间里都采用了 v1。书签只存记录和版本，够吗？\n\n实验先固定引文，再考虑空间里的采用变化。「查看所处空间」读取那个空间此刻采用的内容。',model:m,caption:'两个空间的书签',note:'只重读引文，固定版本就够了。要继续在原空间参与，还需要保存进入位置。若直接把空间名纳入观察，两者在初始时已经可区分。这里的两步反例只在观察内容、不显示空间名时成立。',history:[]},
 {id:'reading',group:'Concresco 设计',title:'工具怎样融入研究？',body:'把当前正在写的内容留在眼前，允许另外一条思路在旁边展开。引用时保留当时的原句，回去时也能看到后来发生的变化。\n\n修改条件时，实验应该立即重算。人写下的判断则应该保留，等人重新核对。',refs:true,history:[],note:''}
 ]};
}
const args=new URLSearchParams(location.hash.slice(1));
const live=bridge?.enabled && !args.has('notebook');
const disk=bridge?sessionStorage:localStorage, key=live?'concresco.studio.records.1':'concresco.studio.1';
function sourceURL(r){
 const params=new URLSearchParams({record:r.itemId,version:r.versionId});
 if(r.spaceId)params.set('space',r.spaceId);
 return '#'+params;
}
function sourceLink(r){
 return '<a href="/'+(r?esc(sourceURL(r)):'')+'">'+(r?'返回这版原文与提案':'返回真实工作区')+'</a>';
}
const modelMark='\n\n[Concresco · 状态实验 v1]\n';
function recoverModel(body){
 const i=body.lastIndexOf(modelMark);
 if(i<0)return {};
 try{
  const data=JSON.parse(body.slice(i+modelMark.length));
  const model=I.check(data.model);
  const runs=(data.runs||[]).map(r=>({name:String(r.name),model:I.check(r.model)}));
  return {model,caption:String(data.caption||'状态实验'),runs};
 }catch{return {}}
}
let db, workspace=null, pending=false;
try {db=JSON.parse(disk.getItem(key));} catch {}
db ||= live?{pages:[],edges:[],home:false,queries:[{steps:[]}]}:initial();
const page=id=>db.pages.find(p=>p.id===id), cur=()=>page(db.current);
let mode='page', right=window.innerWidth>1100, pinned='', menu=false, timer, saved=true;
function say(t){$('notice').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('notice').textContent='',3600)}
function store(){
 try{disk.setItem(key,JSON.stringify(db));saved=true}
 catch{saved=false;say('浏览器保存失败，请立即导出研究本。')}
 if($('saved'))$('saved').textContent=saved?(bridge?'本标签页草稿 · 未同步':'本机已保存'):'保存失败';
}
function jump(id,side=false){
 if(!page(id))return;db.home=false;
 if(live&&!side){
   const params=new URLSearchParams(page(id).remote?sourceURL(page(id).remote).slice(1):'');
   params.set('draft',id);history.replaceState(null,'','#'+params);
 }
 if(side&&id!==db.current){right=true;pinned=id}
 else{mode='page';db.current=id;pinned='';menu=false;store()}
 render();if(!side&&window.innerWidth<=1100){right=false;render()}if(!side)$('paper')?.scrollTo(0,0)
}
function dialog(title,html){
 $('dialog').innerHTML='<div class="line"><h2>'+esc(title)+'</h2>'+small('close','关闭','x')+'</div>'+html;
 if(!$('dialog').open)$('dialog').showModal();
}
function add(data={}){
 const p={id:uid(),title:'',group:cur()?.group||'研究草稿',body:'',note:'',history:[],...data};
 db.pages.push(p);$('dialog').close();jump(p.id);
 $(p.title?'body':'title')?.focus()
}
const label=p=>p.title||p.body.slice(0,22)||'未命名';
const lens=p=>p.model?'lab':p.origin?'fork':'note';
const O=globalThis.ObjectSpace;
if(!live&&!db.edges){O.seed(db);db.home=true;db.current='object'}
let stage='structure',queryIndex=0, customSteps=[], sourceId='identity';
function splitModel(p){
 if(db.pages.some(q=>q.modelId===p.id))return say('这份模型已经被其他研究页共用。');
 const id=uid(), object={id,group:p.group,title:p.caption||'模型',body:'',note:'',history:[],model:p.model,caption:p.caption};
 db.pages.push(object);delete p.model;p.modelId=id;
 db.edges.push({from:p.id,kind:'依赖',to:id});store();render()
}
const modelFor=p=>p.modelId?page(p.modelId)?.model:p.model;
const cardsOf=id=>db.edges.filter(e=>e.kind==='组成'&&e.from===id).map(e=>page(e.to)).filter(Boolean);
const selectPage=(id,sel)=>'<select id="'+id+'" aria-label="选择对象">'+db.pages.map(p=>'<option value="'+p.id+'" '+(p.id===sel?'selected':'')+'>'+esc(label(p))+'</option>').join('')+'</select>';
const jumpRow=q=>btn('selectPart',label(q),lens(q),'row',q.id);
function panoramic(){
 const root=page(db.focus),p=page(db.selected)||root,children=cardsOf(root.id);
 const parents=db.edges.filter(e=>e.to===root.id&&e.kind==='组成').map(e=>page(e.from)).filter(Boolean);
 const all=O.edges(db), related=all.filter(e=>e.from===p.id||e.to===p.id);
 const rels=related.map(e=>{
  const f=e.from===p.id,other=page(f?e.to:e.from);
  return other?'<div class="relation"><small>'+esc(f?e.kind:({组成:'属于',质疑:'受到质疑',依据:'支持',产出:'来自',依赖:'被依赖',展开:'源自',引用:'被引用'}[e.kind]||e.kind))+'</small>'+jumpRow(other)+(e.auto?'':small('cut','移除关系','x',db.edges.indexOf(e)))+'</div>':''
 }).join('');
 const desc=(q)=>esc(q.brief||q.body.slice(0,78)||'写下想要展开的问题');
 let h='<div class="pan"><div class="line"><h1>'+esc(label(root))+'</h1>'+btn('focus','切换对象','box','plain')+'</div>'+
 '<p class="lead">'+desc(root)+'</p><div class="views">'+[['structure','整体结构','map'],['reason','依据与质疑','quote'],['tools','工具','sliders'],['changes','方案对照','fork']].map(([k,t,n])=>btn('stage',t,n,stage===k?'here':'',k)).join('')+'</div>';
 if(stage==='structure'){
  h+='<div class="landscape"><div class="overview"><div class="line"><h3>组成部分</h3>'+small('part','增加组成部分','plus')+'</div>'+
  children.map((q,i)=>'<button class="part '+(p===q?'chosen':'')+'" data-a="selectPart" data-id="'+q.id+'"><i>'+icon(['box','quote','lab','fork'][i%4])+'</i><span><b>'+esc(label(q))+'</b><span>'+desc(q)+'</span></span></button>').join('')+
  btn('connectChild','加入已有对象','link','plain',root.id)+parents.map(q=>btn('center','回到 '+label(q),'box','row',q.id)).join('')+'</div>'+
  '<div class="detail"><h2>'+esc(label(p))+'</h2><p class="text">'+esc(p.body||p.brief||'从这里开始写。')+'</p>'+
  '<div class="tools">'+btn('jump','打开研究页','edit','tint',p.id)+btn('center','以此为中心','map','plain',p.id)+btn('connect','建立关系','plus','plain',p.id)+'</div>'+
  '<h3>与它相连</h3>'+rels+'</div></div>'
 }else if(stage==='reason'){
  const reach=O.affected(db,p.id);
  h+='<h3>围绕哪一项判断？</h3>'+selectPage('subject',p.id)+'<p class="text">'+esc(p.body)+'</p>'+btn('connect','补充依据或质疑','link','tint',p.id)+btn('jump','展开原文','note','plain',p.id)+
  '<div class="landscape"><div><h3>直接关系</h3>'+rels+'</div><div><h3>如果这项判断改变</h3><p class="hint">沿依据和依赖关系追溯，以下内容值得复核。</p>'+ (reach.map(id=>jumpRow(page(id))).join('')||'<p>没有找到已连接的下游判断。</p>')+'</div></div>'
 }else if(stage==='tools'){
  const q=db.queries[queryIndex],steps=customSteps.length?customSteps:q.steps,rows=O.traverse(db,sourceId,steps);
  const options=['正','反'].flatMap(d=>[...O.kinds,'引用','展开'].map(k=>d+k));
  h+='<h2>组合关系查询</h2><p>从任意对象出发，沿关系寻找其他对象。修改下方的操作，就能创建不同的查询。</p><div class="tools">'+db.queries.map((q,i)=>btn('query',q.title,'',i===queryIndex?'tint':'plain',i)).join('')+'</div><label>起点'+selectPage('qsource',sourceId)+'</label><div class="chain">'+steps.map((s,i)=>'<div><select aria-label="关系 '+(i+1)+'" data-step="'+i+'">'+options.map(k=>'<option value="'+k+'" '+(s===k?'selected':'')+'>'+(k.startsWith('反')?'反向':'正向')+' · '+k.slice(1)+'</option>').join('')+'</select>'+small('dropStep','去掉这一步','x',i)+'</div>').join('')+btn('step','继续追溯','plus','plain')+btn('keepQuery','另存工具','save','tint')+'</div><h3>找到 '+rows.length+' 个对象</h3>'+
  rows.map(row=>'<div class="trail">'+row.map((id,i)=>(i?'<small>'+esc(steps[i-1])+'</small>':'')+btn('jump',label(page(id)),'','plain',id)).join('')+'</div>').join('')+
  '<hr><h3>同一对象出现在何处？</h3><p>读取'+(workspace?'本机工作区':'v0.4 示例工作区')+'的实际引用与结构成员，列出重复出现的对象。</p>'+
  (O.placements(workspace||ConcrescoDomain.seed()).map(r=>'<div class="source"><b>'+esc(r.title)+'</b><p>'+esc(r.space)+'　'+esc(r.parts.join(' / ')||'未编入部分')+'</p><small>共同指向 '+esc(r.version)+' · '+r.pending.length+' 项基于此版的提案</small></div>').join('')||'未找到重复位置。')+
  '<hr><h3>可运行模型</h3>'+db.pages.filter(q=>q.model).map(q=>btn('jump',q.caption||label(q),'lab','row',q.id)).join('')
 }else{
  h+='<h3>原文与本地候选</h3>'+selectPage('subject',p.id)+'<p>保留各方案，选择后只更改此研究本。工作区提案与正式采纳仍在原工作区处理。</p><div class="tools">'+btn('suggest','另写方案','plus','primary')+btn('jump','编辑原文','note','plain',p.id)+'</div>'+
  db.proposals.map((a,i)=>a.target!==p.id?'':'<div class="source"><b>'+esc(a.status)+' · '+esc(a.why)+'</b><div class="duo"><div><small>原文</small><p>'+esc(a.base)+'</p></div><div><small>候选</small><p>'+esc(a.body)+'</p></div></div>'+(a.status==='候选'?(a.base===p.body?btn('accept','采用到研究本','check','tint',i):'<b>原文已变，请先重写候选。</b>')+btn('leave','保留分歧','fork','plain',i):'')+'</div>').join('')+'<h3>所有候选涉及的对象</h3>'+[...new Set(db.proposals.map(a=>a.target))].map(id=>jumpRow(page(id))).join('')
 }
 return h+'</div>'
}
function world(){
 $('app').className=menu?'menu':'';
 $('app').innerHTML=sidebar()+'<main><header><div class="crumb">'+small('menu','目录','menu')+icon('box')+' 旧研究本与示例 · 本地试案，不影响工作区采用</div>'+btn('jump','继续研究 · '+label(cur()),'note','plain',cur().id)+'</header><div id="paper">'+panoramic()+'</div></main>';
 if($('subject'))$('subject').onchange=e=>handle('selectPart',e.target.value);
 if($('qsource'))$('qsource').onchange=e=>{sourceId=e.target.value;render()};
 document.querySelectorAll('[data-step]').forEach(el=>el.onchange=()=>{customSteps=[...(customSteps.length?customSteps:db.queries[queryIndex].steps)];customSteps[+el.dataset.step]=el.value;render()})
}
function objectAction(a,id){
 const p=page(db.selected),close=()=>$('dialog').close(),s=customSteps.length?customSteps:db.queries[queryIndex].steps;
 switch(a){
 case 'pan':if(live){history.pushState(null,'','#notebook');location.reload();return}db.home=true;menu=false;break;
 case 'stage':stage=id;if(id==='changes'&&!db.proposals.some(x=>x.target===p.id))db.selected='claim';break;
 case 'selectPart':db.selected=id;break;
 case 'center':close();db.focus=id;db.selected=cardsOf(id)[0]?.id||id;stage='structure';db.home=true;break;
 case 'focus':return choosePage('center');
 case 'part':return dialog('增加组成部分','<input id="partName" placeholder="名称"><textarea rows="4" id="description" placeholder="它要解决什么问题？"></textarea>'+btn('partSave','添加','plus','primary'));
 case 'partSave':{
  const title=$('partName').value.trim();if(!title)return;
  let id=uid();db.pages.push({id,title,group:page(db.focus).group,body:$('description').value,note:'',history:[]});db.edges.push({from:db.focus,to:id,kind:'组成'});db.selected=id;close();break}
 case 'connectChild':case 'connect':
  return dialog('从「'+label(page(id))+'」建立关系','<select id="edgeType" aria-label="关系类型">'+(a==='connectChild'?['组成']:O.kinds).map(k=>'<option>'+k+'</option>').join('')+'</select>'+selectPage('dest',page(id)===db.pages[0]?db.pages[1]?.id:db.pages[0].id)+btn('join','建立关系','link','primary',id));
 case 'join':{
  const to=$('dest').value,kind=$('edgeType').value;
  if(to===id||db.edges.some(e=>e.from===id&&e.to===to&&e.kind===kind))return $('dialog').querySelector('h2').textContent='请换一个对象或关系';
  db.edges.push({from:id,to,kind});close();break}
 case 'cut':db.edges.splice(+id,1);break;
 case 'query':queryIndex=+id;customSteps=[];sourceId=['identity','compare','make'][queryIndex]||sourceId;break;
 case 'step':if(s.length>=12)return say('最多组合 12 步');customSteps=[...s,'正依据'];break;
 case 'dropStep':if(s.length>1)customSteps=s.filter((_,i)=>i!==+id);break;
 case 'keepQuery':return dialog('另存工具','<input id="queryName" placeholder="工具名">'+btn('commitQuery','保存','check','primary'));
 case 'commitQuery':if(!$('queryName').value.trim())return;queryIndex=db.queries.push({steps:[...s],title:$('queryName').value.trim()})-1;customSteps=[];close();break;
 case 'suggest':return dialog('另写方案','<label>候选正文<textarea id="candidate" rows="9">'+esc(p.body)+'</textarea></label><input id="why" placeholder="为什么改变？">'+btn('offer','保留候选','fork','primary'));
 case 'offer':if(!$('candidate').value.trim()||!$('why').value.trim())return;db.proposals.push({target:p.id,base:p.body,body:$('candidate').value,why:$('why').value,status:'候选'});close();break;
 case 'accept':case 'leave':{
  const x=db.proposals[+id];if(a==='accept'&&p.body===x.base){checkpoint(p,'采用前');p.body=x.body;x.status='本地试案已采用'}else x.status='保留分歧';break}
 case 'split':return splitModel(cur());
 case 'shareModel':return dialog('引用同一模型','<p>多个研究页引用同一套规则。修改会立即影响所有引用页。之前摘录的结果不变。</p>'+db.pages.filter(q=>q.model&&q!==cur()).map(q=>btn('bind',label(q),'lab','row',q.id)).join(''));
 case 'bind':cur().modelId=id;db.edges.push({from:cur().id,kind:'依赖',to:id});close();break;
 default:return false
 }
 store();render()
}


function sidebar(){
 return '<aside class="left"><div class="brand">'+logo+'Concresco'+small('menu','收起目录','x')+'</div>'+
 btn('pan',live?'旧研究本与示例':'对象全景 · 本地试案','map',db.home?'row active':'row')+ '<div class="nav">'+btn('new','新建研究页','plus','primary')+btn('find','搜索','search','search')+'</div><div class="scroll">'+
 [...new Set(db.pages.map(p=>p.group))].map(g=>'<div class="group">'+icon('box')+esc(g)+small('groupNew','在这里新建','plus',g)+'</div>'+
 db.pages.filter(p=>p.group===g).map(p=>btn('jump',label(p),lens(p),p===cur()&&!db.home?'row active':'row',p.id)).join('')).join('')+
 btn('group','新建空间','plus','muted')+'</div><div class="foot">'+
 (bridge?btn('workspace','工作区记录','pages','row')+sourceLink(cur()?.remote):'')+btn('pack','导入与导出','save','row')+'</div></aside>'
}
function result(m){
 const r=I.explore(m), lamps=m.rows.length===4&&m.rows.every((row,i)=>row[0]===['00','01','10','11'][i]);
 const node=(i,last)=>{
  const [name,v]=m.rows[i];
  return '<div class="state '+(last?'last':'')+'">'+(lamps?'<div class="bits">'+[...name].map((b,k)=>'<i class="bulb b'+b+'">'+(k?'B':'A')+'</i>').join('')+'</div>':'')+
  '<b>'+esc(name)+'</b><em>'+esc(v)+'</em></div>'
 };
 let path=r.path;
 if(path.length===1&&!r.different&&m.enabled.some(Boolean)){
  const k=m.enabled.indexOf(true);
  path=[...path,{via:k,pair:m.pair.map(i=>m.rows[i][2+k])}];
 }
 return '<div class="paths"><div class="pathsinner">'+path.map(({via,pair},i)=> (i?'<div class="wire"><i></i><span>'+esc(m.actions[via])+'</span><i></i></div>':'')+
 '<div class="states">'+pair.map(j=>node(j,r.different&&i===path.length-1)).join('')+'</div>').join('')+'</div></div>'+
 '<div class="finding '+(r.different?'':'ok')+'">'+icon(r.different?'fork':'check')+'<div><strong>'+(r.different?(r.path.length===1?'初始值已经不同':'找到最短反例 · '+(r.path.length-1)+' 步'):'未发现差异')+'</strong><p>'+esc(I.describe(m))+'</p></div></div>';
}
function experiment(p){
 const m=p.model;
 return '<section class="experiment"><div class="line"><h3>'+icon('lab')+' '+esc(p.caption||'状态实验')+'</h3>'+btn('editModel','编辑规则','sliders','plain')+'</div>'+
 '<div class="toggles"><span>允许的操作</span>'+m.actions.map((a,i)=>'<button data-a="toggle" data-id="'+i+'" aria-pressed="'+m.enabled[i]+'"><i></i>'+esc(a)+'</button>').join('')+'</div>'+
 result(m)+'<div class="toolbar">'+btn('record','引用这次结果','quote','tint')+btn('clone','分支实验','fork','plain')+(cur().modelId?'':btn('split','提取模型','box','plain'))+small('method','查看计算方法','search')+'</div></section>'
}
function bibliography(){
 return '<div class="refs">'+[
 ['BlockSuite','同一组内容可以有文档和白板两种组织方式。','https://github.com/toeverything/blocksuite','https://blocksuite.io/components/editors/edgeless-data-structure'],
 ['JupyterLab','单元列表与共享笔记本模型相连。','https://github.com/jupyterlab/jupyterlab/blob/main/packages/notebook/src/model.ts','https://jupyterlab.readthedocs.io/en/stable/user/notebook.html'],
 ['Automerge','比较可合并的修改和需要人决定的分歧。','https://github.com/automerge/automerge/blob/main/javascript/src/implementation.ts','https://automerge.org/docs/reference/documents/conflicts/'],
 ['Patchwork','在工作过程中保留相互独立的方案。',null,'https://www.inkandswitch.com/project/patchwork/'],
 ['Logseq','在侧栏展开原文，主区保留写作位置。','https://github.com/logseq/logseq/blob/master/src/main/frontend/components/right_sidebar.cljs','https://blog.logseq.com/logseq-0-9-14-better-sidebars-and-smart-merge-for-sync/'],
 ['marimo','把可能过期的结论标出来，等待核对。','https://github.com/marimo-team/marimo/blob/main/marimo/_runtime/dataflow/graph.py','https://docs.marimo.io/guides/editor_features/dataflow/'],
 ['Observable','输入改变后，重新计算依赖它的结果。','https://github.com/observablehq/runtime/blob/main/src/runtime.js','https://old.observablehq.com/'],
 ['tldraw','对象被单独复制时，保留必要的上下文。','https://github.com/tldraw/tldraw/blob/main/packages/editor/src/lib/editor/bindings/BindingUtil.ts','https://tldraw.dev/starter-kits/workflow'],
 ['Potluck','从已有文字中逐步发展出可以计算的内容。',null,'https://www.inkandswitch.com/project/potluck/']
 ].map(([name,why,url,site])=>'<div><b>'+name+'</b><p>'+why+'</p><a target="_blank" rel="noreferrer" href="'+site+'">界面与用法</a>　'+(url?'<a target="_blank" rel="noreferrer" href="'+url+'">查看源码</a>':'')+'</div>').join('')+'</div>'
}
function area(name,txt,ph,cls=''){
 return '<textarea rows="1" class="'+cls+'" id="'+name+'" aria-label="'+ph+'" placeholder="'+ph+'">'+esc(txt)+'</textarea>'
}
function main(p){
 const o=p.origin,from=o&&page(o.id), stale=from&&!from.body.includes(o.quote)&&!from.note.includes(o.quote);
 return '<article>'+
 (live?sourceLink(p.remote):btn('pan','对象全景 · 本地试案','map','plain'))+
 (p.savedRecord?'<p>'+sourceLink(p.savedRecord).replace('返回这版原文与提案','打开上次写入的工作区成果 →')+'</p>':'')+
 area('title',p.title,'给这个问题起个名字','title')+
 (o?'<div class="source">'+btn('pin',o.title,'quote','plain',o.id)+'<p>'+esc(o.quote)+'</p>'+(stale?'<small>来源已改动，保留了摘录时的文字</small>':'')+'</div>':'')+
 (p.remote?'<div class="source"><b>'+esc(p.remote.title)+' · '+esc(p.remote.number||'固定引用')+'</b><p>'+esc(p.remote.quote)+'</p></div>':'')+
 area('body',p.body,'从一句话、一段材料或一个还没想清楚的念头开始…','body')+
 '<div class="tools">'+btn('fork','从选文展开','fork','plain')+btn('link','引用其他页','link','plain')+
 (!modelFor(p)?btn('model','插入实验','lab','plain')+btn('shareModel','引用模型','link','plain'):'')+'</div>'+
 (p.links||[]).map((o,i)=>'<div class="source">'+btn('pin',o.title,'quote','plain',o.id)+small('unlink','移除引用','x',i)+'<p>'+esc(o.quote)+'</p></div>').join('')+
 (p.modelId?'<div class="source">'+btn('jump','共用模型 · '+label(page(p.modelId)),'lab','plain',p.modelId)+'</div>':'')+(modelFor(p)?experiment(p.modelId?page(p.modelId):p):'')+(p.refs?bibliography():'')+
 '<div class="line notehead"><h3>'+icon('edit')+'研究笔记</h3>'+btn('checkpoint','保存版本','bookmark','plain')+'</div>'+
 area('note',p.note,'写下判断、疑问，或下一次想尝试的改变…','note')+
 '<div id="runs">'+runs(p)+'</div>'+
 (bridge?btn('submit','写入工作区…','save','primary'):'')+
 '</article>'
}
function runs(p){
 return (p.runs||[]).map((x,i)=>'<div class="citation"><div class="line"><strong>'+esc(x.name)+'</strong><small>'+(JSON.stringify(x.model)!==JSON.stringify(modelFor(p))?'条件已变化 · 待复核':'与当前条件一致')+'</small></div><p>'+esc(I.describe(x.model))+'</p>'+btn('review','对照实验','pane','plain',i)+'</div>').join('')
}

function related(p) {
 const links=db.pages.filter(q=>q.origin?.id===p.id||q.links?.some(l=>l.id===p.id));
 const target=page(pinned);
 let h='<aside class="right"><div class="line"><h3>'+icon(target?'pane':'fork')+(target?'并排阅读':'从这里展开')+'</h3>'+small(target?'unpin':'right','关闭','x')+'</div>';
 if(target) return h+'<h2>'+esc(label(target))+'</h2><p class="text">'+esc(target.body)+'</p>'+(modelFor(target)?result(modelFor(target)):'')+'<p class="text">'+esc(target.note)+'</p>'+btn('jump','进入这页','expand','tint',target.id)+btn('cite','引用到正文','quote','plain',target.id)+'</aside>';
 if(p.origin)h+=btn('pin',p.origin.title,'quote','row',p.origin.id);
 h+='<div class="thread">'+links.map((q,i)=>'<button data-a="pin" data-id="'+q.id+'"><i></i><small>'+esc(q.group)+'</small><b>'+esc(label(q))+'</b><p>'+esc(q.body.slice(0,72))+(q.body.length>72?'…':'')+'</p></button>').join('')+'</div>'+
 btn('fork','展开新问题','plus','plain')+'<hr><h3>'+icon('pane')+'并排阅读</h3><p class="hint">选择一页，在这里对照。</p>'+
 db.pages.filter(q=>q!==p&&!links.includes(q)&&p.origin?.id!==q.id).slice(-6).map(q=>btn('pin',label(q),lens(q),'row',q.id)).join('')+btn('pick','选择其他页','search','plain');
 return h+'</aside>'
}
function map(){
 const nodes=db.pages, loc=new Map(), depths=new Map(), counts=[];
 for(const p of nodes){
  let d=0,q=p;const seen=new Set();
  while(q.origin&&page(q.origin.id)&&!seen.has(q.id)){seen.add(q.id);q=page(q.origin.id);d++}
  let i=counts[d]||0;counts[d]=i+1;depths.set(p.id,d)
 }
 const H=Math.max(420,...counts.map(n=>n*150+80)),W=counts.length*295+40, slots=[];
 for(const p of nodes){const d=depths.get(p.id),i=slots[d]||0;slots[d]=i+1;loc.set(p.id,[d*295+32,H/(counts[d]+1)*(i+1)-45])}
 let edges='',boxes='';
 for(const p of nodes){
  const [x,y]=loc.get(p.id);
  for(const o of [p.origin,...p.links||[]])if(o&&loc.has(o.id)){
   const [u,v]=loc.get(o.id);
   edges+='<path d="M'+(u+218)+' '+(v+43)+' C'+(u+270)+' '+(v+43)+' '+(x-52)+' '+(y+43)+' '+x+' '+(y+43)+'" stroke="'+(o===p.origin?'#8b85ce':'#279889')+'" '+(o===p.origin?'':'stroke-dasharray="5 4"')+'/>'
  }
  boxes+='<button class="mapnode '+(p===cur()?'selected':'')+'" data-a="jump" data-id="'+p.id+'" style="left:'+x+'px;top:'+y+'px"><small>'+icon(lens(p))+esc(p.group)+'</small><b>'+esc(label(p))+'</b></button>'
 }
 return '<div class="key">实线表示展开，虚线表示引用。点击任意一页继续。</div><div class="graph" style="width:'+W+'px;height:'+H+'px"><svg width="'+W+'" height="'+H+'" fill="none" stroke-width="1.8">'+edges+'</svg>'+boxes+'</div>'
}
function fit(el){el.style.height='0px';el.style.height=(el.scrollHeight+3)+'px'}
function render(){
 if(db.home)return world();
 const old=$('paper')?.scrollTop||0,p=cur(),side=right&&mode==='page';
 $('app').className=(menu?'menu ':'')+(side?'side showRight ':'')+(pinned?'pinned':'');
 $('app').innerHTML=sidebar()+'<main><header><div class="crumb">'+small('menu','目录','menu')+icon('box')+btn('move',p.group,'','plain')+
 '<span>/</span><span>'+esc(label(p))+'</span></div><div class="segment">'+btn('page','研究页','note',mode==='page'?'sel':'')+btn('map','关系图','map',mode==='map'?'sel':'')+'</div><div class="actions"><small id="saved"></small>'+small('history','版本记录','clock')+small('right','打开或关闭侧栏','pane')+'</div></header>'+
 '<div id="paper" class="'+mode+'">'+(mode==='page'?main(p):map())+'</div></main>'+(side?related(p):'');
 document.querySelectorAll('textarea').forEach(fit);$('paper').scrollTop=old;
 $('saved').textContent=saved?(bridge?'本标签页草稿 · 未同步':'本机已保存'):'保存失败';
}
function choosePage(action){
 dialog('选择研究页','<input id="query" placeholder="搜索标题、内容和笔记" aria-label="搜索研究页"><div id="choices"></div>');
 const update=()=>{$('choices').innerHTML=db.pages.filter(p=>(action==='jump'||p!==cur())&&[p.title,p.body,p.note,p.group].join(' ').toLowerCase().includes($('query').value.toLowerCase())).map(p=>btn(action,label(p),lens(p),'row',p.id)).join('')||'<p>没有找到匹配的页面。</p>'};
 update();$('query').oninput=update;$('query').focus()
}
let draft, pick;
function rules(){
 const opts=(index)=>draft.rows.map((r,i)=>'<option value="'+i+'" '+(index===i?'selected':'')+'>'+esc(r[0])+'</option>').join('');
 const select=(v,k,name)=>'<select aria-label="'+esc(name)+'" data-key="'+k+'">'+opts(v)+'</select>';
 const field=(v,k,name)=>'<input maxlength="100" aria-label="'+esc(name)+'" data-key="'+k+'" value="'+esc(v)+'">';
 dialog('编辑实验规则','<p>每行代表一个状态。填入可直接读到的值，再选择每个操作会让它变成哪个状态。</p>'+
 '<label>实验名称'+field(pick,'caption','实验名称')+'</label><div class="pair">比较'+select(draft.pair[0],'p0','第一个状态')+' 和 '+select(draft.pair[1],'p1','第二个状态')+'</div>'+
 '<div class="table"><table><thead><tr><th>状态</th><th>观察值</th>'+draft.actions.map((a,i)=>'<th>'+field(a,'a'+i,'操作名称 '+(i+1))+small('delA','删除操作 '+(i+1),'x',i)+'</th>').join('')+'<th></th></tr></thead><tbody>'+
 draft.rows.map((r,i)=>'<tr>'+r.map((v,j)=>'<td>'+(j<2?field(v,i+','+j,(j?'观察值 ':'状态名 ')+(i+1)):select(v,i+','+j,r[0]+' 执行 '+draft.actions[j-2]))+'</td>').join('')+'<td>'+small('delR','删除状态 '+(i+1),'x',i)+'</td></tr>').join('')+
 '</tbody></table></div><div class="toolbar">'+btn('newR','状态','plus','tint')+btn('newA','操作','plus','tint')+btn('apply','应用并计算','check','primary')+'</div><p id="err"></p>');
 $('dialog').querySelectorAll('[data-key]').forEach(el=>el.oninput=()=>{
  const k=el.dataset.key,v=el.value;
  if(k==='caption')pick=v;
  else if(k[0]==='p')draft.pair[+k[1]]=+v;
  else if(k[0]==='a')draft.actions[+k.slice(1)]=v;
  else{const [i,j]=k.split(',').map(Number);draft.rows[i][j]=j<2?v:+v;
   if(!j)$('dialog').querySelectorAll('select').forEach(s=>s.options[i].textContent=v)}
 });
}
function checkpoint(p,reason){
 const {history,...snap}=p;
 history.unshift({reason,time:new Date().toISOString(),snap:copy(snap)});
 history.length=Math.min(history.length,40);store()
}
function fork(p,clone){
 const el=['body','note'].map($).find(t=>t.selectionEnd>t.selectionStart);
 const quote=el?.value.slice(el.selectionStart,el.selectionEnd)||p.body||p.note||label(p);
 const origin={title:label(p),id:p.id,quote};
 if(clone)return add({origin,remote:p.remote,title:label(p)+' · 分支',model:copy(modelFor(p)),caption:p.caption,body:''});
 add({origin,remote:p.remote})
}
function cite(id){
 const p=cur(),q=page(id);
 if(!q||q===p)return;
 (p.links??=[]).push({id,title:label(q),quote:q.body||q.note||label(q)});store();render()
}
function fileExport(){
 const url=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='Concresco-studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function validate(db){
 if(live&&(db.home||'focus' in db))throw Error('请在旧研究本入口导入此文件');
 if(!Array.isArray(db.edges)||!Array.isArray(db.proposals)||!Array.isArray(db.queries)||!db.queries.length||!Array.isArray(db.pages)||!db.pages.length||new Set(db.pages.map(p=>p.id)).size!==db.pages.length||!db.pages.some(p=>p.id===db.current))throw Error('研究本格式不符');
 const ids=new Set(db.pages.map(p=>p.id));
 if((!live&&!['identity','claim','make','compare',db.focus,db.selected].every(id=>ids.has(id)))||db.edges.some(e=>!ids.has(e.from)||!ids.has(e.to)||!O.kinds.includes(e.kind))||db.proposals.some(a=>!ids.has(a.target))||db.queries.some(q=>!Array.isArray(q.steps)||q.steps.some(k=>typeof k!=='string')))throw Error('缺少关联对象');
 function check(p){
  if(p.modelId&&!db.pages.find(q=>q.id===p.modelId)?.model)throw Error('缺少模型');
  if(!/^[\w-]+$/.test(p.id)||![p.id,p.title,p.group,p.body,p.note].every(x=>typeof x==='string'))throw Error('页面格式不符');
  if(p.model)I.check(p.model);
  for(const r of p.runs||[])I.check(r.model);
  for(const o of [p.origin,...p.links||[]])if(o&&![o.id,o.title,o.quote].every(x=>typeof x==='string'))throw Error('引用格式不符')
 }
 for(const p of db.pages){check(p);
  if(live&&p.remote){
    const r=p.remote,v=workspace.items.find(i=>i.id===r.itemId)?.versions.find(v=>v.id===r.versionId);
    if(!v||r.title!==v.title||r.quote!==v.body)throw Error('无法核实草稿引用的原文');
  }if(!Array.isArray(p.history))throw Error('历史格式不符');for(const h of p.history)check(h.snap)}
}
async function readRemote(){
 workspace=await bridge.read();
 const spaces=workspace.spaces;
 dialog('从工作区展开','<p>选择某个空间采用的版本。只有主动写入才会添加工作区记录。</p>'+
 spaces.map(s=>'<h3>'+esc(s.name)+'</h3>'+s.refs.map(r=>btn('attach',workspace.items.find(i=>i.id===r.itemId).versions.find(v=>v.id===r.versionId).title,'note','row',JSON.stringify([s.id,r.itemId,r.versionId]))).join('')).join('')+
 '<h3>全部记录 · 各版本</h3>'+workspace.items.map(i=>i.versions.map((v,k)=>btn('attach',v.title+' · v'+(k+1),'note','row',JSON.stringify([null,i.id,v.id]))).join('')).join(''))
}
function attach([spaceId,itemId,versionId]){
 const record=workspace.items.find(i=>i.id===itemId);
 const v=record?.versions.find(v=>v.id===versionId);
 if(spaceId&&!workspace.spaces.some(s=>s.id===spaceId))throw Error('找不到来源空间');
 if(!v)throw Error('找不到这个版本');
 const existing=db.pages.find(p=>p.remote?.spaceId===spaceId&&p.remote?.itemId===itemId&&p.remote?.versionId===versionId);
 if(existing){$('dialog').close();return jump(existing.id)}
 const group=workspace.spaces.find(s=>s.id===spaceId)?.name||'工作区';
 const number='v'+(record.versions.indexOf(v)+1);
 const recovered=recoverModel(v.body);
 add({title:('研究 · '+v.title).slice(0,160),group,...recovered,
   remote:{spaceId,itemId,versionId,number,title:v.title,quote:v.body}})
}
function output(p){
 const model=modelFor(p);
 const text=[p.origin?.quote,p.body,...(p.links||[]).map(o=>o.title+'\n'+o.quote),
   model?I.describe(model):'',p.note,...(p.runs||[]).map(r=>r.name+'\n'+I.describe(r.model))].filter(Boolean).join('\n\n');
 const context=p.remote?.spaceId?'\n\n来源空间 · '+p.remote.spaceId:'';
 return text+(text.trim()?context:'')+(model?modelMark+JSON.stringify({model,caption:p.caption,runs:p.runs||[]}):'');
}
async function handle(a,id){
 const owner=cur().modelId?page(cur().modelId):cur(),p=cur(), d=$('dialog'),close=()=>d.close(),index=+id;
 switch(a){
 case 'pan':case 'stage':case 'selectPart':case 'center':case 'focus':case 'part':case 'partSave':case 'connect':case 'connectChild':case 'join':case 'cut':case 'query':case 'step':case 'dropStep':case 'keepQuery':case 'commitQuery':case 'suggest':case 'offer':case 'accept':case 'leave':case 'split':case 'shareModel':case 'bind':return objectAction(a,id);
 case 'menu':menu=!menu;break;
 case 'right':right=!right;pinned='';mode='page';break;
 case 'unpin':pinned='';right=window.innerWidth>1100;break;
 case 'new':case 'groupNew':return add({group:id||p.group});
 case 'map':case 'page':mode=a;pinned='';break;
 case 'close':return close();
 case 'jump':case 'pin':close();return jump(id,a==='pin');
 case 'find':return choosePage('jump');
 case 'pick':return choosePage('pin');
 case 'link':return choosePage('cite');
 case 'cite':close();return cite(id);
 case 'unlink':p.links.splice(index,1);break;
 case 'group':case 'move':
  dialog(a==='move'?'移动到空间':'新建空间','<input id="groupName" list="groups" placeholder="空间名称" maxlength="100"><datalist id="groups">'+[...new Set(db.pages.map(q=>q.group))].map(g=>'<option value="'+esc(g)+'">').join('')+'</datalist>'+btn(a==='move'?'doMove':'doGroup','确定','check','primary'));$('groupName').focus();return;
 case 'doGroup':case 'doMove':{
  const group=$('groupName').value.trim();if(!group)return;
  if(a==='doGroup')return add({group});p.group=group;close();break}
 case 'fork':case 'clone':return fork(p,a==='clone');
 case 'toggle':owner.model.enabled[index]=!owner.model.enabled[index];break;
 case 'model':return dialog('插入状态实验','<p>这些模型用的是同一个计算器。可以修改状态、观察值和操作，或从空白规则开始。</p>'+btn('template','两盏灯','lab','row','lamps')+btn('template','两个空间的书签','lab','row','spaces')+btn('template','空白模型','plus','row','blank')+db.pages.filter(q=>q.model).map(q=>btn('reuse','复用 · '+label(q),'fork','row',q.id)).join(''));
 case 'template':case 'reuse':
  draft=a==='reuse'?copy(page(id).model):id==='blank'?{rows:[['甲','0',0],['乙','0',1]],pair:[0,1],actions:['操作 1'],enabled:[true]}:I[id]();
  pick=a==='reuse'?page(id).caption:id==='blank'?'状态实验':id==='lamps'?'两盏灯的状态':'两个空间的书签';return rules();
 case 'editModel':draft=copy(owner.model);pick=owner.caption;return rules();
 case 'delA':if(draft.actions.length===1)return;draft.actions.splice(index,1);draft.enabled.splice(index,1);draft.rows.forEach(row=>row.splice(index+2,1));return rules();
 case 'delR':if(draft.rows.length===2)return;
  draft.rows.splice(index,1);draft.rows.forEach((row,i)=>{for(let j=2;j<row.length;j++)row[j]=row[j]===index?i:row[j]-(row[j]>index?1:0)});
  draft.pair=[0,1];return rules();
 case 'newR':if(draft.rows.length>=64)return;draft.rows.push(['状态 '+(draft.rows.length+1),'0',...draft.actions.map(()=>draft.rows.length)]);return rules();
 case 'newA':if(draft.actions.length>=12)return;draft.actions.push('操作 '+(draft.actions.length+1));draft.enabled.push(true);draft.rows.forEach((r,i)=>r.push(i));return rules();
 case 'apply':try{I.check(draft)}catch(e){$('err').textContent=e.message;return}
  checkpoint(owner,'编辑规则前');owner.model=draft;owner.caption=pick;close();break;
 case 'method':return dialog('如何找出差异','<p>把两个初始状态放在一起，每一步对两边做相同操作。按步数从少到多，逐一检查所有能抵达的状态对。第一次出现不同的观察值，就找到一条最短反例。</p><p>找不到差异时，图中只展示一个例子。结论仅适用于表里的确定性规则、观察值和已开启的操作。</p>');
 case 'record':(p.runs??=[]).unshift({model:copy(owner.model),name:owner.model.actions.filter((_,i)=>owner.model.enabled[i]).join('、')||'只看当前'});store();render();$('note').focus();$('note').scrollIntoView({block:'center'});return;
 case 'review':{
  const r=p.runs[index];return dialog('对照实验','<div class="duo"><div><h3>引用时 · '+esc(r.name)+'</h3>'+result(r.model)+'</div><div><h3>现在</h3>'+result(owner.model)+'</div></div>'+btn('rerun','用原条件新建分支','fork','primary',id))}
 case 'rerun':return add({remote:p.remote,title:label(p)+' · 复现',model:copy(p.runs[index].model),caption:p.caption,origin:{id:p.id,title:label(p),quote:I.describe(p.runs[index].model)}});
 case 'checkpoint':checkpoint(p,'手动保存');return say('已保存本标签页的草稿版本');
 case 'history':return dialog('版本记录','<p>手动保存和规则编辑前的最近 40 个版本。打开旧版会新建分支。</p>'+p.history.map((h,i)=>btn('restore',new Date(h.time).toLocaleString('zh-CN')+' · '+h.reason,'clock','row',i)).join('')+btn('checkpoint','保存当前版本','bookmark','tint'));
 case 'restore':{const s=copy(p.history[index].snap);if(!live)delete s.remote;return add({...s,id:uid(),title:label(s)+' · 旧版',origin:{id:p.id,title:label(p),quote:s.body||label(s)}})}
 case 'pack':if(live)return dialog('导出个人草稿','<p>导出本标签页的研究草稿、引文与模型。文件可能含有私有资料。</p>'+btn('export','导出研究本','save','primary')+'<label>导入此前导出的草稿，替换本标签页草稿<input id="file" type="file" accept=".json"></label>'+btn('import','确认替换','pages','tint'));
 return dialog('研究本','<p>导出全部空间、页面、实验和历史的 JSON 副本。导入会替换这个浏览器里的研究本。请先导出备份。</p>'+btn('export','导出研究本','save','primary')+'<label>选择要导入的研究本<input id="file" type="file" accept=".json"></label>'+btn('import','确认替换','pages','tint'));
 case 'export':return fileExport();
 case 'import':{const f=$('file').files[0];if(!f)return;const b=JSON.parse(await f.text());validate(b);disk.setItem(key,JSON.stringify(b));db=b;queryIndex=0;customSteps=[];sourceId='identity';close();return jump(b.current)}
 case 'workspace':return readRemote();
 case 'attach':{
   const ref=JSON.parse(id);
   if(!live){
     location.href='/studio.html'+sourceURL({spaceId:ref[0],itemId:ref[1],versionId:ref[2]});
     location.reload();return;
   }
   return attach(ref);
 }
 case 'submit':{
  if(!output(p).trim())return say('请先写下研究内容。');
  workspace=await bridge.read();
  const s=workspace.spaces.find(s=>s.id===p.remote?.spaceId);
  if(p.remote){
    const r=p.remote, original=workspace.items.find(i=>i.id===r.itemId)?.versions.find(v=>v.id===r.versionId);
    if(!original||r.title!==original.title||r.quote!==original.body)throw Error('无法核实引用，请重新打开原版');
  }
  if(output(p).length>50000)throw Error('研究内容超出 50,000 字，请缩短或导出。');
  dialog('写入工作区','<p>新增一条工作区读者可见的研究记录。'+(p.remote?'回应「'+esc(p.remote.title)+'」'+esc(p.remote.number||'固定版本')+'，不改变原记录的采用状态。':'')+'</p>'+
    (s?'<label><input type="checkbox" id="alsoReference"> 同时让「'+esc(s.name)+'」引用这条新记录</label>':'')+'<pre>'+esc(output(p))+'</pre>'+btn('post','确认写入','save','primary'));return}
 case 'post':{
  if(pending)return;
  const r=p.remote;
  const data={kind:'research',title:label(p).trim().slice(0,160)||'研究回应',body:output(p)};
  if(r){data.replyTo={itemId:r.itemId,versionId:r.versionId,stance:'延伸'};if(r.spaceId&&$('alsoReference')?.checked)data.spaceId=r.spaceId}
  pending=true;
  try{const result=await bridge.createStudy(data);p.savedRecord={itemId:result.id,versionId:result.versionId,spaceId:data.spaceId};store();close();render();say('已添加独立研究记录。')}finally{pending=false}return}
 }
 store();render()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button[data-a]');if(el)handle(el.dataset.a,el.dataset.id).catch(e=>{say(e.message);if($('dialog').open){let err=$('dialog').querySelector('#message');if(!err){err=document.createElement('p');err.id='message';$('dialog').append(err)}err.textContent=e.message}})
});
document.addEventListener('input',e=>{
 const el=e.target;if(!['body','title','note'].includes(el.id))return;
 cur()[el.id]=el.value;fit(el);store();
 document.querySelector('.left .active span').textContent=label(cur());
 document.querySelector('.crumb>span:last-child').textContent=label(cur());
});
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();if(!$('dialog').open)handle('checkpoint')}
 if(e.key==='Escape'&&!$('dialog').open){pinned='';menu=false;render()}
});
window.addEventListener('resize',()=>document.querySelectorAll('textarea').forEach(fit));
if(bridge?.enabled){
 try{
  await fetch('/',{cache:'no-store',credentials:'same-origin'});
  workspace=await bridge.read()
 }catch(e){$('app').innerHTML='<p>请先在<a href="/">本机工作区</a>完成连接。</p>';return}
 if(live){
  const saved=page(args.get('draft'));
  if(saved&&(!args.has('record')||(saved.remote?.itemId===args.get('record')&&saved.remote?.versionId===args.get('version')&&saved.remote?.spaceId===args.get('space'))))return jump(saved.id);
  if(!args.has('record')){
   $('app').innerHTML='<main><article><h1>从工作区继续研究</h1>'+sourceLink()+' · <a href="/studio.html#notebook" id="old-book">旧研究本与示例</a></article></main>';
   $('old-book').onclick=e=>{e.preventDefault();location.hash='notebook';location.reload()};
   await readRemote();return;
  }
  try{attach([args.get('space'),args.get('record'),args.get('version')])}
  catch(e){$('app').innerHTML='<p>指定工作区版本无法打开。'+sourceLink()+'</p>';return}
 }
}
render()
})();
