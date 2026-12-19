// Object views share the editor's pages. Relations are independent of folder membership.
(function(){
'use strict';
const areas=['对象与空间','认识与论证','工具与作品','协作与演化'];
const kinds=['组成','依据','质疑','依赖','产出'];
const docs=[
 ['root','Concresco','怎样让人和 AI 围绕同一件复杂的事，持续认识它、创造它、改变它？','把 Concresco 自己作为第一件作品。产品设想、源码研究、可运行实验和不同方案都从这里进入。'],
 ['object','对象与空间','同一事物可以进入不同的结构吗？','一份计算模型既可以是研究材料，也可以是工具的一部分。如果每个空间各复制一份，任何修订都会带来同步问题。\n\n设计选择：让空间引用同一个对象。这个对象在不同位置的用途、采用版本和排列可以分别决定。\n\n在 v0.4 示例中，整体架构同时属于产品与架构、问题与研究。采用新版会同时影响这两处。能被放在不同位置，并不意味着各位置可以独立决定跟随哪一版。'],
 ['knowledge','认识与论证','我们为什么这样判断？什么能推翻它？','把来源、解释和反例分开。一个判断可以依靠多条证据，也可以被其他观点质疑。\n\n如果一条重要依据发生变化，先找到受影响的判断。保留它们原来的表述，由研究者复核。'],
 ['make','工具与作品','怎样让研究长出自己的工具？','研究者能定义一组关系查询，保存为工具，并在另一个对象上运行。工具的结果可以重新成为研究材料。\n\n这一步只实现关系查询和有限状态模型。要做出新的编辑器、模拟器或交互作品，还需要可扩展的运行环境。'],
 ['co','协作与演化','不同方案怎样共同改变一件作品？','在准确的原文上另写一个方案，同时保留分歧。讨论、尝试、采纳由不同动作表达。\n\n研究台可保留本地候选。真正的作者身份、跨空间提案与采纳由工作区服务承担。'],
 ['identity','对象能否脱离页面？','页面的边界，往往和对象的边界不同。','一个对象可能只有一句话，也可能横跨多个模型、资料和工具。目前一个研究页就是结构图里的一个点，实验已经可以独立提取，段落仍只能摘录，不能独立参与结构。\n\n这是一处根本限制。下一步要验证，能否把已有的一段文字或一个实验原地提取出来，同时保留它在原文中的位置。'],
 ['view','同一对象，多种呈现','把结构与呈现分开。','BlockSuite 的文档和白板共享块结构。JupyterLab 的笔记本把单元列表连接到共享模型。两者启发了一个选择：结构图、正文、工具和候选方案都按同一对象标识读写。视图不再各自保存正文。'],
 ['claim','页面作为基本单位够用吗？','暂定判断：用一页来承载一个对象，足以让协作开始。','页面能被人阅读，能固定版本，易于对照。它适合开始第一轮协作。\n\n尚未解决的是，一页里有两种不同的判断和一个可运行模型时，怎样只采用其中之一？'],
 ['counter','反例：只想采用其中一个模型','整页采用会把未经认可的判断一起带走。','假设一页里包含模型 M 和解释 H。两个人都复现了 M 的结果，却对 H 持相反判断。此时整页采用和整页拒绝都不能表达他们的共识。\n\n我们需要能单独引用、修改、比较和采用模型的办法。'],
 ['tool','影响分析器','从一个当前判断出发，找出谁在依靠它。','在「工具」里选择输入对象，沿依赖或依据反向检索。将结果记录为材料后，可以把新材料挂回任意对象。\n\n结果只来自已经建立的关系。没有连线不等于没有影响。'],
 ['artifact','可独立使用的模型','一件作品应能脱离最初的论述继续运行。','在研究页打开实验，改变一条规则，分出独立实验。可以复用条件，不必照搬原作者的结论。\n\n研究台已能复制模型，也能把同一份规则嵌入多篇正文。选择「提取模型」后，可在别的研究页用「引用模型」继续用它。修改规则会影响所有引用它的页面。正式采用仍以工作区记录为单位。'],
 ['decision','谁能改变共同版本？','从同时编辑到有分歧的协作。','Automerge 展示了如何合并并发修改。Patchwork 探讨如何让作者理解和选择变化。两者仍然留下一个产品问题：数据合并后，谁同意了哪一条判断？\n\n在本机工作区，提交提案不影响其他人的采用版。研究台中的试案只在当前研究本中生效。'],
 ['compare','两条路线的分歧','先做完整笔记，还是先让内部对象独立？','路线一：让笔记足够强，加入计算、批注和分支。容易开始，但对象的粒度由笔记决定。\n\n路线二：先让文字片段、关系和模型能独立演化，再让人自由编排成笔记或工具。表达力更强，但如果每一步都要先建结构，人会被迫中断写作。']
];
function seed(db){
 const added=docs.map(([id,title,brief,body])=>({id,title,brief,body,group:'Concresco',note:'',history:[]}));
 db.pages.unshift(...added);
 const pair=(from,kind,ids)=>ids.split(' ').map(to=>({from,kind,to}));
 db.edges=[
  ...pair('root','组成','object knowledge make co'),
  ...pair('object','组成','identity view'),...pair('knowledge','组成','claim counter'),
  ...pair('make','组成','tool artifact'),...pair('co','组成','decision compare'),
  ...pair('claim','依据','view'),...pair('counter','质疑','claim'),...pair('identity','依据','counter'),
  ...pair('view','依据','reading'),...pair('artifact','依赖','identity'),...pair('decision','依赖','identity'),
  ...pair('make','依赖','view'),...pair('knowledge','依赖','identity'),...pair('compare','依据','counter claim'),
  ...pair('decision','依据','return'),...pair('artifact','产出','info'),...pair('knowledge','依据','reading'),
  ...pair('decision','依据','reading'),...pair('info','组成','action limits return'),
  ...pair('return','依据','action'),...pair('limits','质疑','action'),...pair('co','依赖','decision'),
  ...pair('tool','依赖','view')
 ];
 db.objects=['root','info'];db.focus='root';db.selected='object';
 db.queries=[{title:'哪些方案依赖它？',steps:['反依赖']},{title:'判断的依据受到了哪些质疑？',steps:['正依据','反质疑']},{title:'组成部分产出了什么？',steps:['正组成','正产出']}];
 db.proposals=[{target:'claim',base:added.find(p=>p.id==='claim').body,body:'允许从整页开始。直到有人要单独复用、验证或采用其中一部分，才把这一部分提取成可独立演化的对象。原文保留指向它的引用。',why:'模型可以被复现，解释仍然有分歧。两者必须能分别采用。',status:'候选'}]
}
function edges(db){
 const all=[...db.edges];
 for(const p of db.pages){
  if(p.origin)all.push({from:p.origin.id,to:p.id,kind:'展开',auto:true});
  for(const o of p.links||[])all.push({from:p.id,to:o.id,kind:'引用',auto:true})
 }
 return all
}
function traverse(db,id,steps){
 let rows=[[id]];
 for(const step of steps){
  const next=new Map();
  const inverse=step.startsWith('反');
  const index=new Map();
  for(const e of edges(db)){
   if(e.kind!==step.slice(1))continue;
   const [from,to]=inverse?[e.to,e.from]:[e.from,e.to];
   if(!index.has(from))index.set(from,[]);
   index.get(from).push(to)
  }
  for(const row of rows)for(const to of index.get(row.at(-1))||[]){
   if(!next.has(to))next.set(to,[...row,to])
  }
  rows=[...next.values()]
 }
 return rows
}
function affected(db,id){
 const out=new Set([id]);
 for(const source of out){
  for(const edge of db.edges)if(edge.to===source&&['依据','依赖'].includes(edge.kind))out.add(edge.from)
 }
 return [...out].slice(1)
}
function placements(state){
 const groups=[];
 for(const s of state.spaces){
  const head=s.structure?.revisions?.find(r=>r.id===s.structure.head);
  for(const ref of s.refs){
   const item=state.items.find(i=>i.id===ref.itemId);
   const parts=(head?.parts||[]).filter(p=>p.members.includes(ref.itemId));
   const proposals=state.proposals.filter(p=>p.spaceId===s.id&&p.itemId===ref.itemId&&p.base===ref.versionId&&p.status==='open');
   groups.push({space:s.name,spaceId:s.id,itemId:item.id,title:item.versions.find(v=>v.id===ref.versionId).title,version:ref.versionId,parts:parts.map(p=>p.name),pending:proposals.map(p=>p.id)})
  }
 }
 return groups.filter(r=>r.parts.length>1||groups.some(q=>q.itemId===r.itemId&&q.spaceId!==r.spaceId))
}
globalThis.ObjectSpace={placements,areas,kinds,seed,edges,traverse,affected};
})();
