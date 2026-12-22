(function () {
'use strict';
const validatePayload=p=>(globalThis.ConcrescoModels?.validateAnyPayload||globalThis.ConcrescoTables.validatePayload)(p);
const kinds={object:['事物','◉'],question:['问题','?'],observation:['观察','◎'],research:['研究','⌕'],design:['设计／方案','◇'],artifact:['材料／作品','▤'],activity:['活动','↗'],tool:['工具／模型','⌘'],dataset:['数据表','▦']};
const stateLabels={open:'待讨论',adopted:'已采用',kept:'保留分支',withdrawn:'已撤回'};
function seed(){
 const s={format:'concresco-local-v3',items:[],spaces:[],relations:[],proposals:[],events:[],sim:{mpc:.65,spend:10},author:'本地参与者'};
 const t='2026-12-11T12:00:00.000Z';
 const add=(id,kind,title,body)=>{s.items.push({id,kind,versions:[{id:id+'-v1',parent:null,title,body,author:'初始化示例',at:t}]});return {itemId:id,versionId:id+'-v1'}};
 const a=add('product','object','Concresco','一个开放的、可扩展的、多主体共同认识、创造与发展事物的软件环境。\n\n对象不受领域限制；起点可以是事物、问题、观察、活动、材料或关系。\n\n本记录是项目愿景的暂定表述，而非已实现的功能说明。');
 const b=add('architecture','design','整体架构 · 当前候选','五个核心领域：\n01 事物与空间\n02 表示与认识\n03 研究与探索\n04 方案与创造\n05 行动与反馈\n\n四个贯穿领域：\n06 贡献与演化\n07 主体与治理\n08 能力与扩展\n09 呈现与交互\n\n先发展各部分，再从实际需要中发现共同能力；部分可以新增、分化或重组。此划分尚未冻结。');
 const structureIdea=add('structure-idea','design','空间组织与内容版本分离','v0.2 的设计实验：空间内部可以形成具名部分，部分之间允许展开与共享，同一记录可以参与多个部分。\n\n结构变化与记录内容版本分别发展。提交结构草案不会改变当前采用版本；采用只修改此空间的组织结构。\n\n当前限制：部分为局部组织构造，展开关系暂用无环图；对象本身、跨空间组织和领域原生数据的表示仍待发展。');
 const c=add('open-question','question','共同能力如何从各部分中形成？','不先确定全部基础内核。让各部分的实际设计、连接与使用揭示共同需要，再判断哪些能力值得成为共同基础。\n\n待研究：哪些能力需要共享，哪些应保留领域原生形式？');
 const d=add('lesson','observation','任务完成不等于事物发展','Cognos 的既往建设讨论暴露了一个问题：主体完成各自任务，不代表共同对象的设计、实现或认识已经真正发展。\n\nConcresco 应让对象的当前状态、候选设计、贡献及实际改变直接可见。');
 const e=add('gemini','design','Gemini 构想 · 摘要','方案提出连续对象织网、多视角采纳、可运行活组件、私域与公共协议四根支柱。\n\n本条仅为会话中所提供 Gemini 方案的摘要。全局统一节点模型、对象等同于图谱切片等判断仍待研究，并非已采纳的内核设计。');
 const f=add('economy','object','经济研究示例','围绕居民消费、财政与产出之间的关系展开研究。\n\n此空间是产品演示，不代表任何现实国家的经济状态，所有模拟参数均为假设。');
 const g=add('econ-question','question','财政支出如何影响总产出？','比较不同边际消费倾向下的简单乘数模型。\n\n讨论假设：价格固定、存在闲置产能、无税收、无进口、无利率反应。现实经济可能完全不符合这些假设。');
 const ds=add('econ-data','dataset','假设财政支出情景','演示数据（非真实统计）。金额以任意单位表示，消费倾向为假设参数。');
 s.items.find(i=>i.id==='econ-data').versions[0].payload={type:'table',columns:[{name:'情景',type:'text'},{name:'支出变化',type:'number'},{name:'消费倾向',type:'number'}],rows:[['A',10,0.5],['B',10,0.65],['C',10,0.8]]};
 const j=add('econ-model','tool','简单支出乘数 · 演示模型','教学公式 ΔY = ΔG / (1 − c)。\nΔG 为额外政府支出，c 为边际消费倾向。\n\n这里只用于演示可交互研究工具如何参与空间，不用于现实经济预测。切换到「模拟视图」可修改参数并保存结果。');
 const q=add('transfer','question','一个对象能否同时属于多个整体？','例如，同一个产业可以同时进入一国经济研究、全球供应链研究和某项技术研究。应该引用同一记录，还是分别形成独立认识？\n\n这条记录最初不属于任何空间。可将其引用至空间，或直接从它创建一个新空间。');
 s.spaces=[{id:'concresco',name:'Concresco 自身',description:'共同发展这个软件的认识、设计与真实建设。当前为产品雏形演示空间。',refs:[a,b,c,d,e,structureIdea],view:'cards',createdAt:t},{id:'economics',name:'经济研究示例',description:'一个与软件开发不同的对象。以虚构的参数和简化模型展示研究、工具与贡献如何关联。',refs:[f,g,j,ds],view:'cards',createdAt:t}];
 s.relations=[{id:'r1',from:'architecture',to:'product',type:'设计对应'},{id:'r2',from:'open-question',to:'architecture',type:'待研究'},{id:'r3',from:'lesson',to:'product',type:'动机'},{id:'r7',from:'structure-idea',to:'architecture',type:'设计发展'},{id:'r4',from:'gemini',to:'architecture',type:'候选参考'},{id:'r5',from:'econ-question',to:'economy',type:'研究对象'},{id:'r6',from:'econ-model',to:'econ-question',type:'用于研究'}];
 s.items.find(x=>x.id==='architecture').versions.push({id:'architecture-v2',parent:'architecture-v1',title:'整体架构 · 候选变体',body:'保留五个核心领域与四个贯穿领域。\n\n新增设计说明：每个领域先以可使用的具体体验开展建设，跨领域需求在实际连接中显现，而非提前统一。\n\n此变体仅用于演示提议、比较和采用。',author:'初始化示例',at:t});
 s.proposals=[{id:'p-example',spaceId:'concresco',itemId:'architecture',base:'architecture-v1',next:'architecture-v2',reason:'示例提议：把抽象的架构原则转成更具体的产品建设约束。你可以比较、采用或保留分支。',status:'open',author:'初始化示例',at:t}];
 s.events=[{id:'ev0',spaceId:null,at:t,text:'初始化两处示例空间、一个独立起点与一项演示贡献。',author:'系统示例'}];
 for(const sp of s.spaces)sp.structure=initialStructure(sp,true);
 return s;
}

// Reading order is authored. Only explicit links assert a connection.
function validateJourney(j, lookup, owner, version) {
  const check=ok=>{if(!ok)throw Error('发展脉络无效。请检查转折、来源版本和接续顺序。')};
  const str=(value,max=200)=>check(typeof value==='string'&&value.trim()&&value.length<=max);
  const list=(values,min,max)=>check(Array.isArray(values)&&values.length>=min&&values.length<=max);
  const shape=(obj,keys)=>check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k)));
  shape(j,['now','open','note','steps']);
  str(j.now,800);str(j.open,500);if(j.note!==undefined)str(j.note,1000);
  list(j.steps,1,80);
  const seen=new Set();
  for(const step of j.steps){
    shape(step,['id','when','title','before','insight','after','people','basis','parents','sources']);
    for(const key of ['id','when','title'])str(step[key]);
    for(const key of ['before','insight','after'])str(step[key],1000);
    check(!seen.has(step.id)&&['documented','inferred','open'].includes(step.basis));
    list(step.parents,0,12);
    check(new Set(step.parents).size===step.parents.length&&step.parents.every(id=>seen.has(id)));
    list(step.people,1,12);
    for(const p of step.people){shape(p,['name','action']);str(p.name,80);str(p.action,500)}
    list(step.sources,1,12);
    for(const s of step.sources){
      str(s?.label);
      if(s.kind==='record'){
        shape(s,['kind','label','itemId','versionId']);str(s.itemId);str(s.versionId);
        const target=lookup(s.itemId)?.versions.find(v=>v.id===s.versionId);
        check(target&&(s.itemId!==owner.id||owner.versions.indexOf(target)<owner.versions.indexOf(version)));
      }else{
        shape(s,['kind','label','locator','text']);
        check(['excerpt','commit','observation'].includes(s.kind));
        str(s.locator,500);str(s.text,2000);
        if(s.kind==='commit')check(/^[0-9a-f]{7,64}$/i.test(s.locator));
      }
    }
    seen.add(step.id);
  }
}

// Keep each account tied to its own version. A proposal decision and current use can diverge.
function journeys(state){
  const rows=[];
  for(const i of state.items)for(const v of i.versions)if(v.journey){
    const p=state.proposals.find(p=>p.itemId===i.id&&p.next===v.id);
    const adoptedIn=state.spaces.filter(s=>s.refs.some(r=>r.itemId===i.id&&r.versionId===v.id)).map(s=>s.id);
    rows.push({itemId:i.id,versionId:v.id,title:v.title,author:v.author,proposalId:p?.id,
      spaceId:p?.spaceId,status:p?.status,adoptedIn,steps:v.journey.steps.length});
  }
  return rows.reverse();
}

function validateBundleProposal(p, x, it, ver, si) {
  const strings=(...args)=>args.every(v=>typeof v==='string');
  if(!strings(p.id,p.author,p.at,p.reason,p.title)||!p.title.trim()||!si.has(p.spaceId)||!Object.hasOwn(stateLabels,p.status))throw Error('复合贡献记录无效。');
  if(p.status!=='open'&&(!strings(p.decidedAt,p.decidedBy)))throw Error('复合贡献决定信息无效。');
  const b=p.bundle;
  if(!b||typeof b!=='object'||Array.isArray(b))throw Error('复合贡献缺少 bundle 内容。');
  const records=b.records??[],updates=b.updates??[],relations=b.relations??[],relationUpdates=b.relationUpdates??[],placements=b.placements??[],partLinks=b.partLinks??[],checks=b.checks??[];
  if(!Array.isArray(records)||!Array.isArray(updates)||!Array.isArray(relations)||!Array.isArray(relationUpdates)||!Array.isArray(placements)||!Array.isArray(partLinks)||!Array.isArray(checks))throw Error('复合贡献字段须为数组。');
  if(records.length>30||updates.length>10||relations.length>60||relationUpdates.length>60||placements.length>30||partLinks.length>60||checks.length>20)throw Error('复合贡献超出数量上限。');
  if(!records.length&&!updates.length&&!relations.length&&!relationUpdates.length&&!placements.length&&!partLinks.length)throw Error('复合贡献至少包含一项新建记录、更新、关系、关系更新、结构归位或分区连边。');
  const refs=new Set();
  for(const r of records){
    if(!r||typeof r!=='object'||!Object.hasOwn(kinds,r.kind)||!strings(r.title,r.body)||!r.title.trim()||r.title.length>160||r.body.length>50000)throw Error('复合贡献的新建记录无效。');
    if(r.ref!==undefined){
      if(typeof r.ref!=='string'||!r.ref.trim()||r.ref.length>200||refs.has(r.ref))throw Error('复合贡献内的临时 ref 须非空且唯一。');
      if(p.status==='open'&&it(r.ref))throw Error('复合贡献内的临时 ref 不能与已有记录 ID 冲突。');
      refs.add(r.ref);
    }
    if(r.payload!==undefined)validatePayload(r.payload);
    if(r.epistemic!==undefined)validateEpistemic(r.epistemic);
    if(r.kind==='dataset'&&r.payload?.type!=='table')throw Error('复合贡献中的数据表缺少原生表示。');
  }
  const hasRef=raw=>{
    if(typeof raw!=='string'||!raw)return false;
    if(raw.startsWith('ref:')&&refs.has(raw.slice(4)))return true;
    return refs.has(raw)||Boolean(it(raw));
  };
  for(const u of updates){
    if(!u||typeof u!=='object'||!strings(u.itemId,u.base,u.title,u.body)||!u.title.trim()||u.title.length>160||u.body.length>50000||!ver(u.itemId,u.base))throw Error('复合贡献的更新目标或基线无效。');
    if(u.payload!==undefined)validatePayload(u.payload);
    if(u.epistemic!==undefined)validateEpistemic(u.epistemic);
    if(it(u.itemId).kind==='dataset'&&u.payload?.type!=='table')throw Error('复合贡献中的数据表更新缺少原生表示。');
  }
  for(const rel of relations){
    validateContext(rel);
    if(!rel||typeof rel!=='object'||!strings(rel.from,rel.to,rel.type)||!rel.type.trim()||rel.type.length>50)throw Error('复合贡献的关系格式无效。');
    if(!hasRef(rel.from)||!hasRef(rel.to))throw Error('复合贡献的关系端点无效。');
    if(rel.from===rel.to&&!hasSelfLoopContext(rel))throw Error('自环关系需提供非空的 conditions 或 basis 说明内部循环机制。');
  }
  const seenRelationUpdates=new Set();
  for(const upd of relationUpdates){
    if(!upd||typeof upd!=='object'||!strings(upd.relationId)||seenRelationUpdates.has(upd.relationId))throw Error('复合贡献的关系更新目标无效或重复。');
    seenRelationUpdates.add(upd.relationId);
    const target=x.relations.find(r=>r.id===upd.relationId);
    if(!target)throw Error('复合贡献的关系更新目标不存在。');
    for(const patch of [upd.base,upd.set]){
      if(patch===undefined)continue;
      if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('复合贡献的关系更新补丁无效。');
      for(const [key,value] of Object.entries(patch)){
        if(!['framework','conditions','basis','dependency','dependencyDirection'].includes(key))throw Error('复合贡献的关系更新字段无效：'+key);
        if(value===null)continue;
        validateContext({[key]:value,...(key==='dependencyDirection'?{dependency:true}:{})});
      }
    }
    if(!upd.set||!Object.keys(upd.set).length)throw Error('复合贡献的关系更新至少改变一个上下文。');
    if(p.status==='open'){
      const next={...target};
      for(const [key,value] of Object.entries(upd.set)){if(value===null)delete next[key];else next[key]=value;}
      validateContext(next);
      if(next.from===next.to&&!hasSelfLoopContext(next))throw Error('自环关系需提供非空的 conditions 或 basis 说明内部循环机制。');
    }
  }
  for(const pl of placements){
    if(!pl||typeof pl!=='object'||!strings(pl.partId,pl.member)||!pl.partId.trim()||pl.partId.length>120||!hasRef(pl.member))throw Error('复合贡献的结构归位无效。');
    if(pl.partName!==undefined&&(typeof pl.partName!=='string'||pl.partName.length>120))throw Error('复合贡献的部分名称无效。');
    if(pl.partNote!==undefined&&(typeof pl.partNote!=='string'||pl.partNote.length>5000))throw Error('复合贡献的部分说明无效。');
    if(pl.entry!==undefined&&typeof pl.entry!=='boolean')throw Error('复合贡献的 entry 须为布尔值。');
  }
  for(const lk of partLinks){
    if(!lk||typeof lk!=='object'||!strings(lk.parentPartId,lk.childPartId)||!lk.parentPartId.trim()||!lk.childPartId.trim()||lk.parentPartId.length>120||lk.childPartId.length>120||lk.parentPartId===lk.childPartId)throw Error('复合贡献的分区连边无效或指向自身。');
  }
  for(const c of checks){
    if(typeof c!=='string'||!c.trim()||c.length>500)throw Error('复合贡献的冷入口验收问题无效。');
  }
  if(p.adopted!==undefined){
    if(p.status!=='adopted'||!p.adopted||typeof p.adopted!=='object')throw Error('复合贡献的 adopted 摘要仅允许出现在已采用提案中。');
    for(const rec of p.adopted.records||[])if(!ver(rec.itemId,rec.versionId))throw Error('复合贡献 adopted.records 引用无效。');
    for(const upd of p.adopted.updates||[])if(!ver(upd.itemId,upd.base)||!ver(upd.itemId,upd.next))throw Error('复合贡献 adopted.updates 引用无效。');
    for(const upd of p.adopted.relationUpdates||[])if(!x.relations.some(r=>r.id===upd.relationId))throw Error('复合贡献 adopted.relationUpdates 引用无效。');
  }
}

function validate(x){
 if(!x||!['concresco-local-v1','concresco-local-v2','concresco-local-v3'].includes(x.format)||!Array.isArray(x.items)||!Array.isArray(x.spaces)||!Array.isArray(x.proposals)||!Array.isArray(x.relations)||!Array.isArray(x.events))throw Error('不是受支持的 Concresco v0.1–v0.3 数据文件。');
 if(x.items.length>2000||x.spaces.length>500||x.events.length>30000||x.proposals.length>5000||x.relations.length>10000)throw Error('文件超出原型的数据规模限制。');
 const strings=(...args)=>args.every(v=>typeof v==='string');
 const ids=new Set();for(const item of x.items){if(!strings(item.id,item.kind)||!Object.hasOwn(kinds,item.kind)||ids.has(item.id)||!Array.isArray(item.versions)||!item.versions.length||item.versions.length>500)throw Error('记录结构不完整。');ids.add(item.id);const vi=new Set();for(const v of item.versions){if(!strings(v.id,v.title,v.body,v.author,v.at)||vi.has(v.id)||(v.parent!==null&&!vi.has(v.parent)))throw Error('版本结构不完整。');if(v.payload!==undefined)validatePayload(v.payload);if(v.epistemic!==undefined)validateEpistemic(v.epistemic);if(item.kind==='dataset'&&v.payload?.type!=='table')throw Error('数据表缺少原生表示。');vi.add(v.id)}}
 const it=id=>x.items.find(i=>i.id===id);const ver=(id,v)=>it(id)?.versions.some(a=>a.id===v);for(const i of x.items)for(const v of i.versions){const pl=v.payload;const run=pl?.type==='table'?pl.run:undefined;if(run&&!ver(run.input.itemId,run.input.versionId))throw Error('计算结果引用不存在的输入版本。');if(run&&it(run.input.itemId).versions.find(z=>z.id===run.input.versionId).payload?.type!=='table')throw Error('计算输入不是数据表。');if(pl?.type==='run'){if(!ver(pl.modelRef.itemId,pl.modelRef.versionId))throw Error('运行快照引用不存在的模型版本。');for(const ir of pl.inputRefs||[])if(!ver(ir.itemId,ir.versionId))throw Error('运行快照引用不存在的输入版本。');}if(pl?.type==='mapping'){if(pl.modelRef&&!ver(pl.modelRef.itemId,pl.modelRef.versionId))throw Error('跨世界映射引用不存在的模型版本。');if(pl.targetRef&&!ver(pl.targetRef.itemId,pl.targetRef.versionId))throw Error('跨世界映射引用不存在的目标版本。');}}const si=new Set();for(const s of x.spaces){if(!strings(s.id,s.name,s.description,s.createdAt)||si.has(s.id)||!Array.isArray(s.refs)||!['cards','list','network','simulation'].includes(s.view))throw Error('空间结构不完整。');si.add(s.id);const used=new Set();for(const r of s.refs){if(!ver(r.itemId,r.versionId)||used.has(r.itemId))throw Error('空间引用无效。');used.add(r.itemId)}}

 // A response is an independent record. Its original citation never follows an adoption pointer.
 for(const i of x.items) for(const v of i.versions) {
   checkComposition(i,v,it);
   if(v.payload?.type==='formula-model' && v.payload.chain!==undefined){
     globalThis.ConcrescoModels.chainSpec(v.payload,x);
     if(v.payload.chain.source.itemId===i.id)throw Error('传导源不能引用自身。');
     globalThis.ConcrescoModels.transmit(v.payload,{},x);
   }
   if(v.journey!==undefined){
     if(v.payload!==undefined)throw Error('请在独立文字记录中撰写发展脉络。');
     validateJourney(v.journey,it,i,v);
   }
   const a=v.replyTo;
   if(a===undefined)continue;
   if(!a||v!==i.versions[0]||!strings(a.itemId,a.versionId,a.stance)||!a.stance.trim()||
      a.stance.length>50||a.itemId===i.id||!ver(a.itemId,a.versionId))throw Error('回应目标或版本无效。');
   if(a.stepId!==undefined){
     const target=it(a.itemId).versions.find(b=>b.id===a.versionId);
     if(!strings(a.stepId)||a.quote!==undefined||a.start!==undefined||!target.journey?.steps.some(s=>s.id===a.stepId))
       throw Error('回应必须指向指定版本中的一个转折。');
   }
   if(a.quote!==undefined||a.start!==undefined){
     const text=it(a.itemId).versions.find(b=>b.id===a.versionId).body.replace(/\r\n?/g,'\n');
     if(!strings(a.quote)||!a.quote.trim()||!Number.isSafeInteger(a.start)||a.start<0||
        !text.startsWith(a.quote,a.start))throw Error('回应引文与目标版本的原文不一致。');
   }
 }
 for(const r of x.relations){validateContext(r);if(!strings(r.id,r.type)||!it(r.from)||!it(r.to))throw Error('关系引用无效。');if(r.from===r.to&&!hasSelfLoopContext(r))throw Error('自环关系需提供非空的 conditions 或 basis 说明内部循环机制。')}
 for(const p of x.proposals){if(p.kind==='bundle'){validateBundleProposal(p,x,it,ver,si);continue;}if(!strings(p.id,p.author,p.at,p.reason)||!si.has(p.spaceId)||!ver(p.itemId,p.base)||!ver(p.itemId,p.next)||!Object.hasOwn(stateLabels,p.status)||it(p.itemId).versions.find(v=>v.id===p.next).parent!==p.base)throw Error('贡献记录无效。')}
 for(const p of x.proposals){
   if(p.kind==='bundle'||p.citations===undefined)continue;
   if(!Array.isArray(p.citations)||p.citations.length>12)throw Error('提议最多引用 12 处。');
   const versions=it(p.itemId).versions;
   const index=versions.findIndex(v=>v.id===p.next);
   for(const c of p.citations){
     const source=c&&versions.findIndex(v=>v.id===c.versionId);
     if(!c||!strings(c.versionId,c.stance)||!c.stance.trim()||c.stance.length>50||source<0||source>=index)
       throw Error('提议只能引用同一记录中已有的版本。');
     if(c.quote===undefined)continue;
     const text=versions[source].body.replace(/\r\n?/g,'\n');
     if(!strings(c.quote)||!c.quote.trim()||c.quote.length>2000||!text.includes(c.quote)||text.indexOf(c.quote)!==text.lastIndexOf(c.quote))
       throw Error('请提供能在指定版本正文中唯一定位的原文。');
   }
 }
 for(const e of x.events){if(!strings(e.id,e.at,e.text,e.author)||(e.spaceId!==null&&!si.has(e.spaceId)))throw Error('历史记录无效。')}
 for(const sp of x.spaces){if(x.format==='concresco-local-v1')sp.structure=initialStructure(sp,false);validateStructure(sp,ids)}x.format='concresco-local-v3';
 if(!strings(x.author))x.author='本地参与者';if(!x.sim||!Number.isFinite(x.sim.mpc)||!Number.isFinite(x.sim.spend))x.sim={mpc:.65,spend:10};x.sim.mpc=Math.max(0,Math.min(.95,x.sim.mpc));x.sim.spend=Math.max(0,Math.min(100,x.sim.spend));return x;
}
// Space organisation is a separate versioned representation, not an assertion about reality.
const structStatus={open:'待讨论',adopted:'曾采用',kept:'保留分支'};
function initialStructure(s,preset=false){
 const p=(id,name,note,members=[],children=[])=>({id,name,note,members,children});
 let parts=[];
 if(preset&&s.id==='concresco')parts=[p('product-design','产品与架构','当前产品定义与架构候选。',['product','architecture','structure-idea'],['candidate-designs']),p('candidate-designs','候选构想','不同主体的设计方向；不代表已经采用。',['gemini']),p('questions','问题与研究','从实际建设中继续形成问题。',['open-question','lesson','architecture'])];
 if(preset&&s.id==='economics')parts=[p('econ-scope','研究对象','示例所面对的事物与范围。',['economy'],['econ-exploration']),p('econ-exploration','问题与模型','模型参与研究，但并非现实本身。',['econ-question','econ-model','econ-data'])];
 const id=s.id+'-structure-v1';
 return {head:id,revisions:[{id,parent:null,parts,reason:preset?'初始化组织示例':'初始空结构',author:preset?'初始化示例':'系统迁移／初始化',at:s.createdAt}],proposals:[]};
}
function checkParts(parts,validItems){
 if(!Array.isArray(parts)||parts.length>100)throw Error('空间结构最多支持 100 个部分。');
 const map=new Map();
 for(const p of parts){
  if(!p||typeof p.id!=='string'||!p.id||map.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||typeof p.note!=='string'||p.note.length>5000||!Array.isArray(p.members)||!Array.isArray(p.children)||p.members.length>2000||p.children.length>100)throw Error('部分结构无效，名称不能为空。');
  if(new Set(p.members).size!==p.members.length||new Set(p.children).size!==p.children.length||p.members.some(id=>!validItems.has(id))||p.children.some(id=>typeof id!=='string'))throw Error('部分内存在无效或重复的引用。');
  if(p.entryId!==undefined&&(!p.entryId||!p.members.includes(p.entryId)))throw Error('导读起点必须属于当前部分。');
  map.set(p.id,p);
 }
 for(const p of parts)if(p.children.some(id=>id===p.id||!map.has(id)))throw Error('部分展开关系无效。');
 const done=new Set(),visiting=new Set();
 function walk(id){if(visiting.has(id))throw Error('部分展开关系不能形成循环。共享部分可以有多个上层部分；其他循环关系可用记录关系表达。');if(done.has(id))return;visiting.add(id);for(const child of map.get(id).children)walk(child);visiting.delete(id);done.add(id);}
 for(const id of map.keys())walk(id);
 return parts;
}
function validateStructure(s,allIds){
 const t=s.structure;
 if(!t||typeof t.head!=='string'||!Array.isArray(t.revisions)||!t.revisions.length||t.revisions.length>500||!Array.isArray(t.proposals)||t.proposals.length>499)throw Error('空间结构版本不完整。');
 const versions=new Map();
 for(const r of t.revisions){
  if(!r||typeof r.id!=='string'||!r.id||versions.has(r.id)||typeof r.reason!=='string'||typeof r.author!=='string'||typeof r.at!=='string'||(versions.size===0?r.parent!==null:typeof r.parent!=='string'||!versions.has(r.parent)))throw Error('空间结构的版本谱系无效。');
  if(r.derivedFrom!==undefined&&(typeof r.derivedFrom!=='string'||!versions.has(r.derivedFrom)))throw Error('结构来源版本无效。');
  checkParts(r.parts,allIds);versions.set(r.id,r);
 }
 const head=versions.get(t.head);if(!head)throw Error('空间结构采用指针无效。');
 checkParts(head.parts,new Set(s.refs.map(r=>r.itemId)));
 const used=new Set();
 for(const p of t.proposals){if(!p||!versions.get(p.revisionId)?.parent||used.has(p.revisionId)||!Object.hasOwn(structStatus,p.status)|| (p.status!=='open'&&(typeof p.decidedAt!=='string'||typeof p.decidedBy!=='string')))throw Error('结构贡献状态无效。');used.add(p.revisionId)}
 if(used.size!==t.revisions.length-1||head.parent&&t.proposals.find(p=>p.revisionId===head.id)?.status!=='adopted')throw Error('结构贡献与采用版本不一致。');
}
// A reading uses one adopted space structure and its pinned record versions.
// Never follow a newer draft implicitly, including when resolving a shared member.
function readingContext(state,space,focus,partId){
  const structure=space?.structure?.revisions.find(r=>r.id===space.structure.head)?.parts||[];
  if(!structure.length)return null;
  const records=new Map(state.items.map(i=>[i.id,i]));
  const adopted=new Map(space.refs.map(r=>[r.itemId,records.get(r.itemId)?.versions.find(v=>v.id===r.versionId)]));
  // Project saved runs next to their model until a reader places them explicitly.
  const assigned=new Set(structure.flatMap(p=>p.members));
  const parts=structure.map(p=>({...p,members:[...p.members]}));
  for(const [key,v] of adopted){
    if(!assigned.has(key)&&v?.payload?.type==='run'){
      parts.find(p=>p.members.includes(v.payload.modelRef.itemId))?.members.push(key);
    }
  }
  const root=parts.find(p=>p.entryId&&p.members.includes(p.entryId));
  if(!root)return null;
  const sections=parts.filter(p=>p.members.some(id=>adopted.has(id)));
  const active=sections.find(p=>p.id===partId && p.members.includes(focus))||
    sections.find(p=>p.members.includes(focus))||root;
  const id=active.members.includes(focus)?focus:active.entryId;
  const here=adopted.get(id);
  if(!here)return null;
  const paths=sections.filter(p=>p.members.includes(id));
  const joins=state.relations.flatMap(r=>{
    if(r.from!==id && r.to!==id)return [];
    const other=r.from===id?r.to:r.from;
    return sections.some(p=>p.members.includes(other))?[{other,out:r.from===id,label:r.type}]:[];
  });
  const responses=state.items.filter(i=>{
    const a=i.versions[0].replyTo;
    return a?.itemId===id && a.versionId===here.id;
  });
  return {root,sections,active,id,here,paths,joins,responses,adopted};
}

// View references follow space adoption. Evidence references pin an exact version.
// Do not treat links, historical quotes, or newer drafts as evidence changes.
function checkComposition(owner,version,lookup){
  const c=version.composition;
  if(c===undefined)return;
  if(!c||!Array.isArray(c.views)||!Array.isArray(c.basis)||typeof c.featured!=='boolean'||
    c.views.length>32||c.basis.length>64)throw Error('对象构成格式无效。');
  for(const refs of [c.views,c.basis]){
    const seen=new Set();
    for(const r of refs){
      const other=r&&lookup(r.itemId);
      if(!other||owner.id===r.itemId||seen.has(r.itemId))throw Error('不能引用自身、重复或不存在的记录。');
      seen.add(r.itemId);
      if(refs===c.basis){
        if(!other.versions.some(v=>v.id===r.versionId))throw Error('依据必须固定到已有版本。');
      }else if(!['part','trend','bars','model','path','compare','balance','exchange','rank'].includes(r.mode))throw Error('未知的呈现方式。');
    }
  }
  if(c.views.filter(r=>r.mode==='model').length>1||
     version.payload?.type==='formula-model'&&c.views.some(r=>r.mode==='model'))
    throw Error('同一页只能展开一个交互模型。');
}
function evidenceOf(v){
  const p=v.payload,refs=[...(v.composition?.basis||[])];
  if(p?.type==='formula-model'&&p.chain)refs.push(p.chain.source,p.chain.table);
  if(p?.type==='run')refs.push(p.modelRef,...(p.inputRefs||[]));
  if(p?.type==='table'&&p.run)refs.push(p.run.input);
  return refs;
}
function reviewIndex(state,space){
  const all=new Map(state.items.map(i=>[i.id,i]));
  const adopted=new Map(space.refs.map(r=>[r.itemId,all.get(r.itemId)?.versions.find(v=>v.id===r.versionId)]));
  const affected=new Map(),downstream=new Map(),queue=[];
  for(const [id,v] of adopted){
    if(!v)continue;
    for(const ref of evidenceOf(v)){
      const current=adopted.get(ref.itemId);
      if(current?.id!==ref.versionId){
        if(!affected.has(id)){affected.set(id,[]);queue.push(id);}
        affected.get(id).push({...ref,current:current?.id||null});
      }else{
        if(!downstream.has(ref.itemId))downstream.set(ref.itemId,[]);
        downstream.get(ref.itemId).push(id);
      }
    }
  }
  // Breadth first, bounded even for a cycle involving several objects.
  for(let i=0;i<queue.length;i++){
    const upstream=queue[i];
    for(const id of downstream.get(upstream)||[]){
      if(affected.has(id))continue;
      affected.set(id,[{via:upstream,itemId:upstream,versionId:adopted.get(upstream).id}]);
      queue.push(id);
    }
  }
  const claims=[...adopted].filter(([,v])=>v?.composition?.featured||v?.composition?.basis.length);
  return {adopted,affected,claims,downstream};
}

// Surfacing queue: derived, never stored. Adoption alone changes nothing;
// this projection turns explicit relations and state changes into obligations
// with a reason, a turn holder and a due date, so unresponded items become
// visible debt instead of silently expiring. See docs/surfacing-mechanism.md.
const OBLIGATION_RANK={decide:0,respond:1,acknowledge:2,observe:3};
const DUE_DAYS={decide:3,respond:7};
function surfacing(state,{now=new Date().toISOString(),viewer=null}={}){
  const out=[];const items=new Map((state.items||[]).map(i=>[i.id,i]));
  const titleOf=id=>{const v=items.get(id)?.versions?.at(-1);return v?.title||id};
  const push=e=>{
    const dueDays=DUE_DAYS[e.obligation];
    const due=dueDays&&e.since?new Date(Date.parse(e.since)+dueDays*864e5).toISOString():null;
    out.push({...e,due,overdue:!!(due&&Date.parse(now)>Date.parse(due)),
      responseOptions:e.obligation==='decide'?['adopt','reject','defer-with-reason']
        :e.obligation==='respond'?['rebut','accept-part','skip-with-reason']
        :e.obligation==='acknowledge'?['ack']:[]});
  };
  // Open proposals carrying an explicit stance relation, plus their checks.
  for(const p of state.proposals||[]){
    if(p.status!=='open')continue;
    const rels=p.bundle?.relations||[];
    let reasoned=false;
    for(const r of rels){
      const type=String(r.type||'');
      if(type.startsWith('corrects')||type==='corrects'){
        reasoned=true;
        push({target:{proposalId:p.id,itemId:r.to},reason:'corrects',obligation:'decide',
          turnHolder:'adopter',author:p.author||null,since:p.at||null,
          title:titleOf(r.to),returnLink:'proposal:'+p.id});
      }else if(type.includes('competes-with')){
        reasoned=true;
        push({target:{proposalId:p.id,itemId:r.to},reason:'competes-with',obligation:'respond',
          turnHolder:items.get(r.to)?.versions?.at(-1)?.author||'space-maintainer',
          author:p.author||null,since:p.at||null,title:titleOf(r.to),returnLink:'proposal:'+p.id});
      }
    }
    if(!reasoned)push({target:{proposalId:p.id,itemId:p.itemId||null},reason:'open-proposal',
      obligation:'decide',turnHolder:'adopter',author:p.author||null,since:p.at||null,
      title:p.title||titleOf(p.itemId),returnLink:'proposal:'+p.id});
    for(const [i,text] of (p.bundle?.checks||[]).entries())
      push({target:{proposalId:p.id,checkIndex:i},reason:'check-unanswered',obligation:'respond',
        turnHolder:'non-author',author:p.author||null,since:p.at||null,title:text,
        returnLink:'proposal:'+p.id+'#check-'+i});
  }
  // Redundant parallel edges: same endpoints, same type, same markers.
  // Different framework types are legitimate parallels, never flagged.
  const seen=new Map();
  for(const r of state.relations||[]){
    const key=[r.from,r.to,r.type,r.dependency?'dep':'',r.dependencyDirection||''].join('|');
    if(seen.has(key))push({target:{relationId:r.id,itemId:r.to},reason:'redundant-edge',
      obligation:'decide',turnHolder:'relation-maintainer',author:r.author||null,
      since:r.at||null,title:titleOf(r.to),returnLink:'relation:'+r.id,
      duplicateOf:seen.get(key)});
    else seen.set(key,r.id);
  }
  // Basis stale: adopted claims whose evidence version moved (reviewIndex).
  for(const space of state.spaces||[]){
    if(!space.refs)continue;
    let idx;try{idx=reviewIndex(state,space)}catch{continue}
    for(const [id,refs] of idx.affected)
      push({target:{itemId:id,spaceId:space.id},reason:'basis-stale',obligation:'respond',
        turnHolder:items.get(id)?.versions?.at(-1)?.author||'space-maintainer',
        author:null,since:null,title:titleOf(id),returnLink:'record:'+id,staleRefs:refs});
  }
  out.sort((a,b)=>OBLIGATION_RANK[a.obligation]-OBLIGATION_RANK[b.obligation]
    ||Number(b.overdue)-Number(a.overdue)
    ||String(a.since||'9999').localeCompare(String(b.since||'9999')));
  const debt=out.filter(e=>e.overdue).length;
  return {queue:viewer?out.filter(e=>e.turnHolder===viewer||e.turnHolder==='adopter'||e.turnHolder==='non-author'):out,
    total:out.length,overdueDebt:debt,
    byReason:Object.fromEntries([...new Set(out.map(e=>e.reason))].map(r=>[r,out.filter(e=>e.reason===r).length]))};
}


globalThis.ConcrescoDomain=Object.freeze({readingContext,reviewIndex,surfacing,kinds,stateLabels,seed,journeys,validate,initialStructure,checkParts,structStatus});
})();
function hasSelfLoopContext(r){
 return Boolean((typeof r?.conditions==='string'&&r.conditions.trim())||(typeof r?.basis==='string'&&r.basis.trim()));
}
function validateContext(r){
 for(const [key,max] of [['framework',240],['conditions',2000],['basis',4000]]){
  if(r?.[key]!==undefined && (typeof r[key]!=='string'||!r[key].trim()||r[key].length>max))throw Error('Invalid relation '+key);
 }
 if(r?.dependency!==undefined && typeof r.dependency!=='boolean')throw Error('Invalid relation dependency');
 if(r?.dependencyDirection!==undefined &&
    (!['from-depends-on-to','to-depends-on-from'].includes(r.dependencyDirection) || r.dependency!==true))
  throw Error('Invalid relation dependencyDirection');
}
const EPISTEMIC_ORIGINS=['user_input','external_tool','ai_synthesis','async_worker'];
const EPISTEMIC_VERIFICATIONS=['unverified','externally_grounded','disputed','failed_attempt'];
const EPISTEMIC_ADOPTIONS=['candidate','adopted','rejected','archived'];
function validateEpistemic(e){
 if(!e||typeof e!=='object'||Array.isArray(e))throw Error('Invalid epistemic metadata');
 const allowed=['origin','verification','adoption','condition'];
 for(const k of Object.keys(e)){
  if(!allowed.includes(k))throw Error('Unknown epistemic field: '+k);
 }
 if(e.origin!==undefined&&!EPISTEMIC_ORIGINS.includes(e.origin))throw Error('Invalid epistemic origin');
 if(e.verification!==undefined&&!EPISTEMIC_VERIFICATIONS.includes(e.verification))throw Error('Invalid epistemic verification');
 if(e.adoption!==undefined&&!EPISTEMIC_ADOPTIONS.includes(e.adoption))throw Error('Invalid epistemic adoption');
 if(e.condition!==undefined&&(typeof e.condition!=='string'||!e.condition.trim()||e.condition.length>1000))throw Error('Invalid epistemic condition');
}
