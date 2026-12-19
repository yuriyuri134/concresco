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

// A reference fixes the selected object and measurement separately from the
// rendering. References in record bodies are portable through the workspace MCP.
globalThis.ConcrescoAtlas = (() => {
'use strict';
const tables = {"sector":{"1":["FA896902505",20593.1,21483,21254.7,23687.8,26055,27485.7,29001.7,30532.5],"2":["FA156902505",2539.1,2657.2,2782.9,2920.7,3192.5,3460.1,3700.2,3897.1],"3":["FA116902505",3614.2,3767.5,3557.8,4015.7,4499.9,4719.9,4975.3,5224.7],"4":["FA106902501",10337.8,10799.8,10498.7,12072.7,13445.4,14163.4,14849.2,15602],"5":["FA796902505",1516.4,1600.6,1658.1,1822.3,1931.5,1996.6,2135.2,2316.5],"6":["FA316902505",803.1,823.8,867.5,911.1,957.5,1010,1071.7,1117.6],"7":["FA216902505",1782.5,1834,1889.8,1945.3,2028.2,2135.7,2270.1,2374.6],"8":["FA896006001",638.2,685.9,274.3,300.9,430.8,164.6,35.8,139],"9":["FA156006005",996.7,1178.2,2661.8,2177.2,632.9,1159.2,1193.2,1046.8],"10":["FA106012095",560.3,579,555.1,647.8,618.9,732,651.3,686],"11":["FA796012095",187.5,178.3,53,94.3,115.3,117.9,244.4,435.3],"12":["FA316006085",-906.4,-1043.8,-2948.4,-2855,-1029.4,-1717.1,-1874.5,-1821.3],"13":["FA216006095",-199.9,-205.8,-47.1,236.6,93.1,-127.4,-178.7,-207.7],"21":["FA885019005",4399,4594.7,4612.8,5051.9,5557.8,5945.3,6255.1,6553.3],"22":["FA155019005",909.8,935.5,1008.5,1191.2,1233.9,1195.8,1277.3,1311.3],"23":["FA115019085",411.7,456.9,449,489,562.1,604.7,620.2,627.7],"24":["FA105019085",2080.2,2127,2051.3,2236.9,2548.8,2810.2,2914.3,3061.1],"25":["FA795013005",266.7,301.3,285,302.6,318.3,359.3,394,443.3],"26":["FA315019001",311.9,332.3,365.9,380.8,410,426,450.9,470.9],"27":["FA215019001",418.8,441.7,453.1,451.5,484.7,549.3,598.4,638.9],"28":["FA886300095",3312.6,3477.5,3622.8,3870.8,4307.4,4570.7,4796.7,5065],"29":["FA156300003",586.5,614.4,648,723.6,818.2,848.4,878.3,913.8],"30":["FA116300001",342.6,357.7,372,398.3,447.5,473.7,495.4,519],"31":["FA106300003",1582.1,1664.7,1728.1,1815.5,2010.5,2154.3,2274.4,2413.9],"32":["FA796330081",226.1,242.8,257.5,274.5,302.2,324.1,344.8,369],"33":["FA316300001",290.1,298.9,309.9,327.9,357,375.2,393.4,417.6],"34":["FA216300001",285.2,299,307.2,331,372,395.2,410.4,431.7],"35":["FA145020005",56.4,73,-30.5,26.9,181.2,53.7,53.5,15.1],"36":["FA115020005",3.4,0.7,-10.7,2.8,20.9,9.8,8.6,8.2],"37":["FA105020005",53,72.2,-19.8,24,160.3,43.9,45,6.9],"38":["FA885000985",-509.3,-511.2,-691.3,-914.3,-1001.8,-1271.2,-1473.4,-1364],"39":["FA155000905",677.7,855.7,2311.9,1763.6,229.2,928.1,860.6,673.2],"40":["FA115000905",-69.5,-99.9,-66.3,-86,-125.4,-140.9,-124.4,-109.2],"41":["FA105000905",16.5,57.5,238,211.1,-215.5,35.7,-13.6,33.2],"42":["FA795000995",130,119.8,25.6,28.8,78.5,128.5,170.4,332.3],"43":["FA315000995",-987.2,-1154.3,-3075,-3014.9,-1161.2,-2017.7,-2106.2,-1979.2],"44":["FA215000995",-276.8,-290,-125.5,183.1,192.4,-205,-260.1,-314.3],"45":["FA087005995",63.4,57,120.6,37.8,-0.4,325.9,296.3,229.6],"46":["FA265000905",445.8,454.1,570.7,876.5,1002.2,945.3,1177.1,1134.4],"47":["FA885000005",-332.8,688.8,-476.6,-505.6,-141.8,-776.6,-304.9,-429.8],"48":["FA155000005",818.1,1939.1,2889,1582.5,656,1744.8,1928.9,1400.5],"49":["FA115000005",-69.5,-99.9,-66.3,-86,-125.4,-140.9,-124.4,-97.5],"50":["FA105000005",-63.3,204.4,100.1,13.2,-40,74.6,-37.7,-99],"51":["FA795000005",81.2,60.8,20.8,415.3,371.1,87.7,196.2,491],"52":["FA315000005",-970.6,-1112.7,-3295.8,-2635.1,-1165.5,-2307,-1994.3,-1780.6],"53":["FA215000005",-128.8,-302.8,-124.4,204.4,161.9,-235.8,-273.6,-344.3],"54":["FA265000005",223.8,351,522.3,537,483,1045.6,910.1,802.4],"62":["FR152090005",-1408.2,8522,11361.5,18797.4,-7938.4,10087.4,10760.1,10548.7],"63":["FR112090095",-3,0,0,-7.5,-10.1,0,-8.9,-7.7],"64":["FR102090095",826.7,-6282.3,-8226.4,-8131.5,11417.9,-11116.2,-12538.7,-7869.9],"65":["FR792090095",263.4,-268.3,528.8,-2544.8,-1495.8,-151.5,-2024.9,-552.3],"66":["FR312090095",112.3,110.6,196.2,356.3,310.7,200.3,302.6,748],"67":["FR212090095",249.1,1016,902.9,2065.2,556.6,799.5,888.2,1592.5],"68":["FR265000005",1267.8,1333.9,2448,2799,-3290,2904.6,4950.1,50.8],"69":["FC152090005",-59.2,11692.4,14985.6,20941.4,-7895.8,12576.7,13481.9,13106.1],"70":["FC112090095",0,0,0,0,0,0,0,0],"71":["FC102090095",1681,-5702.6,-7771.8,-7620.3,12528.7,-10543.6,-11969.6,-7226.7],"72":["FC792090095",431.7,-268.4,572.2,-2052.1,-1086.4,68.4,-1745.8,64.1],"73":["FC312090095",-854.9,-1060.1,-2988.2,-2061.6,-783.8,-2138.4,-1557.6,-968.5],"74":["FC212090095",205.1,847.1,881.1,2277.8,2000.1,556,704,1376],"75":["FC262090095",1864.5,1779.6,2993.6,3945.3,-2936.5,4214.8,5729.6,740.1],"76":["FL152090005",103978.6,115671,130656.5,151597.9,143702,156278.8,169760.7,182866.8],"77":["FL112090095",0,0,0,0,0,0,0,0],"78":["FL102090095",-12556.7,-18259.3,-26031.1,-33651.4,-21122.8,-31666.4,-43636,-50862.7],"79":["FL792090095",-72.5,-340.9,231.4,-1820.8,-2907.2,-2838.8,-4584.6,-4520.4],"80":["FL312090095",-13740.4,-14800.4,-17788.7,-19850.3,-20634.1,-22772.5,-24330.1,-25298.6],"81":["FL212090095",6247.9,7095,7976.2,10253.9,12254,12810,13514,14890],"82":["FL262090095",9227,11006.5,14000.1,17945.4,15009,19223.8,24953.4,25693.5]},"nation":{"1":["FA896902505",20593.1,21483,21254.7,23687.8,26055,27485.7,29001.7,30532.5],"2":["FA886300091",3312.6,3477.5,3622.8,3870.8,4307.4,4570.7,4796.7,5065],"3":["FA896902601",17280.5,18005.4,17631.8,19817,21747.6,22914.9,24205,25467.4],"4":["FA896025001",10967.7,11458.5,11605.7,12569.6,13462.2,14228.4,15049.1,15749.6],"5":["FA896020001",8910.1,9337,9472.9,10326.2,11141.6,11753.4,12410,12981.4],"7":["FA896240101",1393.8,1460.7,822.8,1074,1706.5,1758.8,1860.4,2101.7],"8":["FA896402101",4919,5086.3,5203.3,6173.5,6578.9,6927.8,7295.4,7616.1],"9":["FA266904095",1138.7,1174.7,989.1,1083.3,1219.8,1397.9,1485.6,1556.4],"10":["FA266904195",848.4,892.8,777.5,932.5,1067.7,1312.2,1493.9,1521.3],"11":["FA896140001",17570.8,18287.3,17843.4,19967.9,21899.7,23000.6,24196.7,25502.6],"39":["FA896012005",17432.4,18135.5,17685.8,19797,21684.3,22763.6,23923.6,25259.2],"40":["FA896901001",16794.2,17449.6,17411.5,19496.1,21253.5,22599,23887.8,25120.2],"41":["FA896006001",638.2,685.9,274.3,300.9,430.8,164.6,35.8,139],"43":["FA087005995",63.4,57,120.6,37.8,-0.4,325.9,296.3,229.6],"44":["FA086902005",20656.5,21540,21375.3,23725.6,26054.6,27811.5,29298,30762.1]},"trade":{"1":["FL893170005",7776.1,8115.5,8679.8],"3":["FL103170005",3852.2,3934,4341.8],"4":["FL113170005",824.8,844.8,870.3],"5":["FL313170005",585,620.9,671.5],"11":["FL893070005",8521.6,8931.9,9521.4],"13":["FL103070005",5244.7,5386.8,5800.8],"14":["FL113070003",1264.4,1321.4,1409.3],"21":["FL903070005",-745.5,-816.4,-841.6]}};
const source = 'https://www.federalreserve.gov/releases/z1/20260611/html/';
const tablesByName={sector:'S1_2_i_a',nation:'S1_1_i_a',trade:'F81_s'};
const sectorNames=['家庭与非营利机构','非公司制企业','非金融公司','金融机构','联邦政府','州与地方政府','海外部门'];
const ids=['households','unincorporated','corporations','finance','federal','local','world'];
const roles=['家庭消费、住房和储蓄，含服务家庭的非营利机构。','独资、合伙等非公司制非金融企业。与非金融公司合起来才是下方商业信用研究的范围。','公司制非金融企业。扩大到所有非金融企业时，需加上非公司制企业。','提供支付、融资、保险和资产管理等服务。部门净额不显示机构间的风险集中。','联邦层面的收入与支出。这里的净借入与预算赤字统计口径不同。','州政府、地方政府及所属机构，在国内投资中单独列示。','从海外部门一侧计量与美国的往来。它不在美国国内总量之内。'];
const views={map:'整体',sector:'部门对照',boundary:'自由边界',income:'生产与收入',flow:'商业信用',sources:'证据',library:'研究对象'};
const metrics={capital:['资本账户',38,39,40,41,42,43,44,46],financial:['金融账户',47,48,49,50,51,52,53,54],production:['增加值',1,2,3,4,5,6,7,null],investment:['固定投资',21,22,23,24,25,26,27,null],worth:['年末净值',null,76,77,78,79,80,81,82]};
const nation={1:'增加值 · 收入法',2:'固定资本消耗',3:'净增加值',4:'雇员报酬',5:'其中工资薪金',7:'生产及进口税净额',8:'净营业盈余',9:'来自海外的收入',10:'支付海外的收入',11:'国民净收入',39:'可支配净收入',40:'最终消费',41:'净储蓄',43:'统计差额',44:'国内生产总值 · 支出法'};
const tradeNames={1:'总应付',3:'非金融公司应付',4:'非公司制企业应付',5:'联邦应付',11:'总应收',13:'非金融公司应收',14:'非公司制企业应收',21:'统计差额'};
const usd=(x,n=1)=>x==null?'未分列':x.toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:n});
const tn=x=>usd(x/1000,4);
const round=x=>Math.round(x*1e6)/1e6;
const get=(t,r,y)=>r==null?null:tables[t][r][y-(t==='trade'?2022:2017)];
const pick=(arr,k,d)=>arr.includes(k)?k:d;
// Each boundary is a set of stable sector identifiers. A reference preserves
// both sets, independent of the chart, year or order in which they were edited.
function group(raw,fallback){
 const keys=new Set((raw||'').split(','));
 return ids.filter(id=>keys.has(id)).join(',')||fallback;
}
function membersOf(key){return key.split(',').map(id=>ids.indexOf(id))}
function caption(key){return membersOf(key).map(i=>sectorNames[i]).join(' + ')}
function net(key,year){
 return ['capital','financial'].map(m=>round(membersOf(key).reduce((total,i)=>total+get('sector',metrics[m][i+2],year),0)));
}
function changes(s){
 const a=net(s.base,s.year),b=net(s.scope,s.year);
 return {a,b,delta:b.map((v,i)=>round(v-a[i]))};
}
function boundaryNote(s){
 const {a,b,delta}=changes(s);
 return [s.year+' 年 · 资本账户 / 金融账户净贷出，十亿美元，负数表示净借入。',
 '参照 A　'+caption(s.base)+'　'+a.map(n=>usd(n)).join(' / '),
 '观察 B　'+caption(s.scope)+'　'+b.map(n=>usd(n)).join(' / '),
 '边界差 B − A　'+delta.map(n=>usd(n)).join(' / '),
 '部门净额加总，不识别成员间交易。美国金融账户 2026 年 6 月版 S1.2.i.a 第 39–44、46、48–54 行。',source+'S1_2_i_a.htm'].join('\n');
}
function boundary(s){
 const options=ids.map((id,i)=>{
  const chosen=membersOf(s.scope).includes(i),only=chosen&&s.scope===id;
  const next=group((chosen?s.scope.split(',').filter(k=>k!==id):[s.scope,id]).join(','),s.scope);
  return only?`<button disabled title="至少保留一个部门">✓ ${sectorNames[i]}</button>`:chip(s,{scope:next},(chosen?'✓ ':'＋ ')+sectorNames[i],chosen);
 }).join('');
 const rows=Array.from({length:8},(_,j)=>{
  const year=2025-j,{a,b}=changes({...s,year});
  const names=['资本','金融'].filter((_,i)=>a[i]*b[i]<0);
  return `<tr class="${s.year===year?'selected':''}"><th>${choose(s,{year},year+' ↗')}</th>${[...a,...b].map((v,k)=>`<td class="${a[k%2]*b[k%2]<0?'disagree':''}">${usd(v)}</td>`).join('')}<td>${names.length===2?'两者':names[0]||'—'}</td></tr>`;
 }).join('');
 return `<div class="ax-note"><b>A　${caption(s.base)}</b><br>B　${caption(s.scope)}</div>
 <div class="ax-tabs">${options}</div>
 <div class="ax-tabs">${choose(s,{base:s.scope},'把 B 固定为参照','solid')}${chip(s,{scope:s.base},'还原 B',false)}${chip(s,{base:s.scope,scope:s.base},'交换 A / B',false)}</div>
 <div class="ax-scroll"><table aria-label="自由边界八年对照"><thead><tr><th>净贷出</th><th colspan="2">A · 参照</th><th colspan="2">B · 观察</th><th>正负翻转</th></tr><tr><th>年份</th><th>资本</th><th>金融</th><th>资本</th><th>金融</th><th>A → B</th></tr></thead><tbody>${rows}</tbody></table></div>
 <p class="ax-small">单位为十亿美元。正值表示净贷出，负值表示净借入。橙色表示同一账户在两种边界下发生方向翻转。海外部门按海外一侧计量。</p>`;
}
function boundaryDetail(s){
 const {delta}=changes(s);
 const diff=ids.flatMap((id,i)=>{
  const sign=Number(membersOf(s.scope).includes(i))-Number(membersOf(s.base).includes(i));
  return sign?[`<div>${sign>0?'纳入':'移出'} ${sectorNames[i]}<br><b>${net(id,s.year).map(v=>usd(sign*v)).join('　/　')}</b></div>`]:[];
 });
 const candidates=ids.flatMap((id,i)=>{
  const has=membersOf(s.scope).includes(i);
  const next=group(has?s.scope.split(',').filter(k=>k!==id).join(','):s.scope+','+id,s.scope);
  const before=net(s.scope,s.year),after=net(next,s.year);
  const flips=before.filter((v,j)=>v*after[j]<0).length;
  return flips?[choose(s,{base:s.scope,scope:next},(has?'移出':'纳入')+sectorNames[i]+' · '+flips+' 项翻转 ↗')]:[];
 });
 return `<div class="ax-tag">${s.year}　B − A · 资本 / 金融</div><h2>${delta.map(v=>usd(v)).join(' / ')}</h2>
 <div class="ax-note">${diff.join('<hr>')||'两组相同。增减一个部门即可比较。'}</div>
 <b>从 B 再改一个部门</b><p class="ax-small">以下选择会把当前 B 固定为 A，并改变至少一项净借贷方向。</p>
 ${candidates.join('')||'<p>单独改变一个部门无法翻转方向。</p>'}
 <p>部门净额可相加，不能据此推出谁向谁放贷。切换统计边界也不代表发生了交易。</p>
 ${inspect(s,'sector',41)}`;
}

function read(hash=location.hash){
 const a=new URLSearchParams(hash.slice(1));
 const num=(k,d)=>!a.get(k)||!Number.isFinite(+a.get(k))?d:+a.get(k);
 return {base:group(a.get("base"),"corporations"),scope:group(a.get("scope"),"unincorporated,corporations"),object:pick([...ids,'us','trade-credit','national-income'],a.get('object'),'us'),
   lens:pick(Object.keys(views),a.get('lens'),'map'), year:pick([2018,2019,2020,2021,2022,2023,2024,2025],num('year',2025),2025),
   metric:pick(Object.keys(metrics),a.get('metric'),'capital'),line:pick(Object.keys(nation),a.get('line'),'44'),
   focus:pick(ids,a.get('focus'),''),x24:num('x24',4000),x25:num('x25',4100),known:a.get('known')!=='0'?1:0,edge:pick([0,1,2,3],num('edge',0),0)};
}
function bounds(y,known){
 const f=n=>get('trade',n,y), d=round(f(3)+f(4)), r=round(f(13)+f(14)), t=f(11);
 // The balancing row is outside the target sector. This is a restriction,
 // not an attribution of the statistical discrepancy to any actual agent.
 const z=known?(y===2024?215.468:229.238):0;
 return {d,r,t,z,low:Math.max(0,round(d+r-t+z)),high:Math.min(d,r)};
}
function model(s){
 const b=[2024,2025].map(y=>bounds(y,s.known));
 const xs=b.map(({low,high},i)=>Math.max(low,Math.min(high,s['x'+(24+i)])));
 const {d,r,t}=b[1], x=xs[1];
 return {b,xs,amounts:[x,d-x,r-x,t-d-r+x].map(round),delta:round(x-xs[0])};
}
function address(s){
 const {xs}=model(s);
 return '#'+new URLSearchParams({object:s.object,...s,focus:ids.includes(s.object)?s.object:(s.object==='us'?'':s.focus),x24:xs[0],x25:xs[1],edition:'20260611'}).toString();
}
const title=s=>s.lens==='boundary'?'边界 · '+caption(s.scope):s.object==='trade-credit'?edgeNames[s.edge]:sectorNames[ids.indexOf(s.object)]||({'us':'美国经济','trade-credit':'非金融企业之间的欠款','national-income':nation[s.line]})[s.object];
const choose=(s,patch,label,cls='')=>`<a class="ax-link ${cls}" href="${h(address({...s,...patch}))}">${h(label)}</a>`;
const chip=(s,p,label,on)=>choose(s,p,label,on?'on':'');
const flowLink=s=>choose(s,{lens:'flow',object:'trade-credit'},'展开企业间欠款 ↗','solid');
function inspect(s,kind,row){
 const code=tables[kind][row][0],link=tablesByName[kind];
 return `<a target="_blank" rel="noopener" href="${source+link}.htm">${link.replaceAll('_','.')} · 第 ${row} 行　${code} ↗</a>`;
}
function times(s,kind,row){
 if(!row)return '';
 const values=tables[kind][row].slice(1),start=kind==='trade'?2023:2018;
 const min=Math.min(0,...values),max=Math.max(0,...values),range=max-min||1;
 const y=v=>77-72*(v-min)/range;
 return `<svg class="ax-time" viewBox="0 0 304 104" role="img" aria-label="逐年数据，点柱形切换年份"><path stroke="#b9c9bf" d="M0 ${y(0)}H304"/>${values.map((v,i)=>{
 const a=i+start;
 return `<a href="${h(address({...s,year:a}))}"><title>${a} · ${usd(v)} 十亿美元</title><rect width="36" height="103" fill="transparent" x="${38*i}"/><rect fill="${a===s.year?'#007461':'#a3bcb3'}" x="${6+38*i}" width="24" y="${Math.min(y(v),y(0))}" height="${Math.max(.8,Math.abs(y(v)-y(0)))}"/><text x="${18+38*i}" y="96" text-anchor="middle" font-size="11">${a}</text></a>`;
 }).join('')}</svg>`;
}
const rowFor=(s,i)=>metrics[s.metric][i+2];
function map(s){
 const positions=[[126,104],[130,353],[398,220],[665,105],[396,444],[669,365],[395,58]];
 const links=[[0,2,'劳动与消费'],[1,2,'账期'],[2,3,'贷款与存款'],[2,4,'联邦采购'],[2,5,'地方投资'],[3,6,'跨境资本'],[6,0,'进口'],[1,0,'经营所得'],[4,1,'税收'],[4,5,'转移支付'],[3,5,'地方融资']];
 const v=positions.map((_,i)=>get('sector',rowFor(s,i),s.year));
 return `<div class="ax-pane"><svg class="ax-map" viewBox="0 0 792 507" aria-label="美国经济七个部门，点选查看各部门的测量">
 <defs><pattern id="ax-grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#d5dfd8"/></pattern></defs><rect width="100%" height="100%" fill="url(#ax-grid)"/>
 ${links.map(([i,j,l])=>{
 let [x,y]=positions[i],[u,w]=positions[j],a=(x+u)/2,b=(y+w)/2;
 return `<path d="M${x} ${y} L${u} ${w}" stroke="#98afa8" stroke-width="1.6"/><rect x="${a-40}" y="${b-12}" width="80" height="24" rx="5" fill="#fafaf5"/><text x="${a}" y="${b+5}" font-size="14" text-anchor="middle" fill="#4a675e">${l}</text>`;
 }).join('')}
 ${positions.map(([x,y],i)=>{
 const on=ids[i]===s.object;
 return `<a href="${h(address({...s,object:ids[i]}))}" transform="translate(${x} ${y})"><rect x="-87" y="-38" width="174" height="76" rx="14" fill="${on?'#154940':'#f0f4ee'}" stroke="${on?'#154940':'#bdcec1'}"/><g fill="${on?'white':'#183a34'}" text-anchor="middle"><text font-size="16" font-weight="600" y="-6">${sectorNames[i]}</text><text font-size="19" y="21">${usd(v[i])}</text></g></a>`;
 }).join('')}
 <a href="${h(address({...s,lens:'flow',object:'trade-credit'}))}"><path d="M300 249 Q372 324 472 254" fill="none" stroke="#008270" stroke-width="3"/><rect x="302" y="271" width="180" height="32" rx="16" fill="#007564"/><text text-anchor="middle" x="392" y="292" font-size="15" fill="white">企业之间的欠款 ↗</text></a></svg></div>
 <div class="ax-small">连线示意参与关系，未给出双边流量。选择一个部门，可带着它切换账户。海外单列。</div>`;
}
// Compare the *same* measurement across two nested definitions of business.
// Never cancel a disagreement by averaging the two accounts.
function boundaries(s){
 const series=Array.from({length:8},(_,i)=>{
  const y=2018+i,g=r=>get('sector',r,y),a=g(41),b=g(50);
  return {y,values:[a,b,round(a+g(40)),round(b+g(49))]};
 });
 const split=i=>series.filter(({values:v})=>v[i]*v[i+1]<0).map(({y})=>y).join('、');
 return `<h2>扩大企业的边界后呢？</h2>
 <p>只看非金融公司，两个账户在 ${split(0)} 年方向相反。合入非公司制企业后，分歧发生在 ${split(2)} 年。</p>
 <div class="ax-scroll"><table aria-label="企业边界与测量口径的八年交叉对照"><thead>
 <tr><th>十亿美元</th><th colspan="2">非金融公司</th><th colspan="2">两类企业合计</th></tr>
 <tr><th>年份</th><th>资本</th><th>金融</th><th>资本</th><th>金融</th></tr></thead>
 <tbody>${series.map(({y,values:v})=>`<tr class="${y===s.year?'selected':''}">
 <th>${choose(s,{year:y,object:'corporations'},y+' ↗')}</th>
 ${v.map((amount,i)=>`<td class="${v[i]*v[i^1]<0?'disagree':''}">${usd(amount)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
 <p class="ax-small">同一年度分别按口径相加。来自 S1.2.i.a 第 40、41、49、50 行。方向一致也可能有大额差异。</p>`;
}
function sector(s){
 const list=[-1,0,1,2,3,4,5,6];
 return `<div class="ax-scroll"><table><thead><tr><th>部门</th><th>资本账户</th><th>金融账户</th><th>资本 − 金融</th></tr></thead><tbody>${list.map(i=>{
 const a=get('sector',metrics.capital[i+2],s.year),b=get('sector',metrics.financial[i+2],s.year),o=ids[i]||'us';
 return `<tr class="${s.object===o?'selected':''}"><th>${choose(s,{object:o},sectorNames[i]||'美国国内合计')}</th>${[a,b].map((v,j)=>`<td>${choose(s,{object:o,metric:j?'financial':'capital'},usd(v),a*b<0?'disagree':'')}</td>`).join('')}<td>${usd(round(a-b))}</td></tr>`;
 }).join('')}</tbody></table></div>
 <p>正数表示净贷出，负数表示净借入。橙色标出方向不同的读数。两种账户从储蓄与投资、金融资产与负债交易分别测量，差额本身无法解释成因。</p>
 <div class="ax-note">把公司和非公司制企业合在一起，净额方向还会相反吗？ ${choose(s,{lens:'boundary',base:'corporations',scope:'unincorporated,corporations'},'检查企业边界 →')}</div>${boundaries(s)}`;
}
function sectorDetail(s){
 const i=ids.indexOf(s.object),row=rowFor(s,i),v=get('sector',row,s.year),b=get('sector',metrics.financial[i+2],s.year),a=get('sector',metrics.capital[i+2],s.year);
 const combined=m=>usd(get('sector',metrics[m][3],s.year)+get('sector',metrics[m][4],s.year));
 return `<div class="ax-tag">${metrics[s.metric][0]} · ${s.year} · 十亿美元</div><div class="ax-number">${usd(v)}</div>
 ${row?times(s,'sector',row)+inspect(s,'sector',row):'<p>这张表未按该边界列示此值，不能当成零。</p>'}
 <p>${roles[i]||'国内合计包含六个部门。海外部门单列。净借贷按正贷出、负借入显示。'}</p>
 <b>净贷出 / 净借入</b><p>资本账户 ${usd(a)}　金融账户 ${usd(b)}<br>两者相差 ${usd(Math.abs(round(a-b)))} 十亿美元。</p>
 ${i===1||i===2?`<div class="ax-note">合并两类非金融企业<br>资本 ${combined('capital')}　金融 ${combined('financial')}<br>单位均为十亿美元。内部企业间欠款另按余额研究。</div>`:''}
 ${s.lens==='sector'?choose(s,{lens:'map'},'在整体中定位 →'):choose(s,{lens:'sector',metric:s.metric==='financial'?'financial':'capital'},'对照两个账户 →')}`;
}
function income(s){
 const groups=[['国内生产与分配',[44,43,1,2,3,4,5,7,8]],['从国内到国民',[9,10,11]],['消费与储蓄',[39,40,41]]];
 return groups.map(([label,lines])=>`<div class="ax-tag">${label}</div>${lines.map(r=>{
 const v=get('nation',r,s.year);
 return `<a class="ax-strip ${+s.line===r?'selected':''}" href="${h(address({...s,line:r}))}"><span>${nation[r]}</span><i><u style="width:${Math.min(100,Math.abs(v)/320)}%"></u></i><strong>${usd(v)}</strong></a>`;
 }).join('')}`).join('');
}
function incomeDetail(s){
 const g=r=>get('nation',r,s.year);
 return `<div class="ax-tag">${s.year} · 十亿美元</div><div class="ax-number">${usd(g(s.line))}</div>${times(s,'nation',s.line)}${inspect(s,'nation',s.line)}
 <p>条形按绝对值比较，行间有包含关系，不能整列相加。均为当年价。</p>
 <div class="ax-note">收入法增加值 + 统计差额 ≈ GDP<br>${usd(g(1))} + (${usd(g(43))}) ≈ ${usd(g(44))}</div>
 <p>净储蓄 ≈ 可支配净收入 − 最终消费<br>${usd(g(39))} − ${usd(g(40))} ≈ ${usd(g(41))}</p>${choose(s,{object:'us',lens:'map',metric:'production'},'沿增加值展开到部门 →')}`;
}
const edgeNames=['企业彼此欠款','企业欠其他部门','其他及平衡项对企业','其他及平衡项对其他部门'];
function ribbons(s){
 const {amounts:q,b:[,{d,r,t}]}=model(s),k=32/1000,y=65,g=40;
 const left=[y,y+q[0]*k,y+d*k+g,y+(d+q[2])*k+g];
 const right=[y,y+r*k+g,y+q[0]*k,y+(r+q[1])*k+g];
 const colors=['#007866','#437aaf','#8ab5a4','#baa992'];
 const band=i=>{
 const u=left[i],w=right[i],size=q[i]*k;
 const path=`M152 ${u} C340 ${u} 460 ${w} 648 ${w} v${size} C460 ${w+size} 340 ${u+size} 152 ${u+size}Z`;
 return `<a href="${h(address({...s,edge:i}))}"><title>${edgeNames[i]} · ${tn(q[i])}</title><path d="${path}" fill="${colors[i]}" opacity="${i===s.edge?1:.78}" stroke="${i===s.edge?'#123f35':'#fafaf5'}" stroke-width="1.8"/></a>`;
 };
 return `<svg class="ax-flow" viewBox="0 0 800 430" aria-label="贸易欠款在四类关系间的分配，单位万亿美元">
 <text x="12" y="32">欠款方</text><text x="786" y="32" text-anchor="end">持有方</text>
 <text x="400" y="32" text-anchor="middle" fill="#566b61">2025 年末余额 · 万亿美元</text>
 ${[3,2,1,0].map(band).join('')}
 ${[[d,0],[t-d,0],[r,1],[t-r,1]].map(([v,side],i)=>{
 const x=side?662:139,mid=y+v*k/2+(i%2?(side?r:d)*k+g:0);
 return `<rect x="${side?648:145}" width="7" y="${mid-v*k/2}" height="${v*k}" fill="#20433b"/><g text-anchor="${side?'start':'end'}"><text x="${x}" y="${mid-5}">${i%2?side?'其他部门':'其他及差额':'非金融企业'}</text><text font-size="22" x="${x}" y="${mid+21}">${tn(v)}</text></g>`;
 }).join('')}
 <g pointer-events="none" fill="white" text-anchor="middle"><text x="400" y="${y+q[0]*k/2-6}">企业彼此欠款</text><text x="400" y="${y+q[0]*k/2+26}" font-size="26">${tn(q[0])}</text></g></svg>
 <div class="ax-edges">${q.map((v,i)=>`<a href="${h(address({...s,edge:i}))}" class="${s.edge===i?'selected':''}"><i style="background:${colors[i]}"></i>${edgeNames[i]} <strong>${tn(v)}</strong></a>`).join('')}</div>`;
}
function flow(s){
 const {b,xs}=model(s);
 return `<div class="ax-tabs">${chip(s,{x24:4000,x25:4100},'A　增加 1,000 亿',xs[0]===4000&&xs[1]===4100)}
 ${chip(s,{x24:4000,x25:3900},'B　减少 1,000 亿',xs[0]===4000&&xs[1]===3900)}
 ${chip(s,{x24:4000,x25:4000},'不变',xs[0]===4000&&xs[1]===4000)}</div>
 <div id="ax-ribbons">${ribbons(s)}</div>
 ${b.map(({low,high},i)=>`<label class="ax-slider">${2024+i} 年
 <input aria-label="${2024+i} 年企业间欠款" type="range" data-year="${24+i}" step="0.001" min="${low}" max="${high}" value="${xs[i]}"><output>${tn(xs[i])}</output></label>`).join('')}
 <label class="ax-check"><input id="ax-known" type="checkbox" ${s.known?'checked':''}> 纳入联邦政府对海外的已知欠款，收紧可行范围</label>
 <p class="ax-small">带宽表示假设余额，拖动任一年度会重算年差。两端总额取自原表，内部四项均为推演。差额另设平衡行。</p>`;
}
function flowDetail(s){
 const {b,xs,delta,amounts}=model(s);
 const cross=(b[1].d-xs[1])-(b[0].d-xs[0]);
 return `<div class="ax-tag">2025 相比 2024 · 推演</div><div class="ax-number">${delta===0?'不变':(delta>0?'+':'−')+usd(Math.abs(delta*10),1)+' 亿'}</div>
 <p>企业间欠款从 ${tn(xs[0])} 到 ${tn(xs[1])} 万亿美元。</p>
 <div class="ax-note">选中 · ${edgeNames[s.edge]}<br><b>${tn(amounts[s.edge])} 万亿美元</b><br>${['企业应付 − 欠其他部门','企业应付 − 彼此欠款','企业应收 − 彼此欠款','总应收 − 企业应收 − 企业应付 + 彼此欠款'][s.edge]}</div>
 <p>应付增量为 4,333 亿美元。对其他部门的应付变化为 ${usd(cross*10)} 亿。前者减后者即企业间增量。</p>
 <b>条件范围 · 万亿美元</b>${b.map((v,i)=>`<div>${2024+i}　${tn(v.low)} – ${tn(v.high)}</div>`).join('')}
 <p>无法确定真实方向。去找跨部门的欠款变化，或能限制它的独立证据。</p>
 ${choose(s,{lens:'sources'},'查看原表和约束 →')}`;
}
function sources(s){
 return `<div class="ax-tag">F81.s · 年末存量 · 十亿美元</div><div class="ax-scroll"><table><thead><tr><th>表中项目</th><th>2024</th><th>2025</th></tr></thead>${Object.entries(tradeNames).map(([r,l])=>`<tr><th>${l}<br><small>${inspect(s,'trade',r)}</small></th><td>${usd(get('trade',r,2024))}</td><td>${usd(get('trade',r,2025))}</td></tr>`).join('')}</table></div>
 <p>海外对联邦政府的应收款为 215.468 和 229.238 十亿美元。<a target="_blank" rel="noopener" href="https://fred.stlouisfed.org/series/BOGZ1FL263070313A">FRED 来源 ↗</a> 动态序列可能修订，本研究冻结在 2026 年 6 月。</p>`;
}
function method(s){
 const {b}=model(s);
 return `<b>借用运输分配的方法</b><p>行是欠款方，列是持有方。另补统计差额一行，放在目标部门之外。每一格必须非负。</p>
 <p>企业应付 D = 第 3 + 4 行<br>企业应收 R = 第 13 + 14 行<br>全部应收 T = 第 11 行<br>联邦对海外欠款 Z = ${b[1].z}（2025）</p>
 <div class="ax-note">下界 max(0, D + R − T + Z)<br>上界 min(D, R)<br>2025　${tn(b[1].low)} – ${tn(b[1].high)} 万亿</div>
 <p>只约束汇总金额，未加合同、期限与跨年连续性。不能据此预测现金短缺或就业。<a target="_blank" rel="noopener" href="https://www.federalreserve.gov/releases/efa/fwtw.htm">对照美联储双边估算 ↗</a></p>${flowLink(s)}`;
}
const stamp='Concresco · ';
function marker(v){
 const hash=v.body?.split('\n').find(l=>l.startsWith(stamp+'#object='))?.slice(stamp.length);
 if(!hash||hash.length>500||new URLSearchParams(hash.slice(1)).get('edition')!=='20260611')return '';
 return address(read(hash));
}
function resume(v){
 const hash=marker(v);
 return hash?`<a class="ax-return" href="${h(hash)}">回到研究对象 · ${h(title(read(hash)))} ↗</a>`:'';
}
function library(){
 const saved=state.items.flatMap(i=>i.versions.filter(marker).map(v=>[i,v])).reverse();
 return `<div class="ax-tag">从工作区继续 · ${saved.length} 个版本</div>${saved.map(([i,v])=>`<div class="ax-saved">${researchLink(i.id,v.id,members(i.id)[0]?.id||'',v.title)} ${resume(v)}<p>${h(short(v.body.split(stamp)[0],160))}</p></div>`).join('')||'<p>在任意视角选择「保留为对象」，记录问题、依据和当前参数。已保存的对象可以进入原有空间、继续回应或提出新版本。</p>'}
 <div class="ax-tag">跨空间引用 · 同一记录</div>${state.items.filter(i=>members(i.id).length>1).map(i=>`<div class="ax-saved"><b>${h(i.versions[0].title)}</b><div>${members(i.id).map(m=>researchLink(i.id,ref(m,i.id).versionId,m.id,m.name+' · '+numberOf(i.id,ref(m,i.id).versionId))).join(' ')}</div></div>`).join('')||'<p>尚无跨空间引用。</p>'}`;
}
function target(s,lens){
 const prev=s.object;
 if(lens==='boundary'&&!new URLSearchParams(location.hash.slice(1)).has('scope')&&ids.includes(prev))return {...s,lens,base:prev,scope:prev};
 return {...s,lens,focus:ids.includes(prev)?prev:s.focus,object:['sources','flow'].includes(lens)?'trade-credit':lens==='income'?'national-income':ids.includes(prev)?prev:(s.focus||'us'),
 metric:lens==='sector'&&s.metric!=='financial'?'capital':s.metric};
}
function note(s){
 if(s.lens==="boundary")return boundaryNote(s);
 const {xs,delta,b}=model(s),i=ids.indexOf(s.object);
 if(s.object==='trade-credit')return `推演 · 选中“${edgeNames[s.edge]}”，2025 年假设余额 ${tn(model(s).amounts[s.edge])} 万亿美元。非金融企业间贸易欠款，单位万亿美元。2024 假设 ${tn(xs[0])}，2025 假设 ${tn(xs[1])}，年差 ${tn(delta)}。2025 条件范围 ${tn(b[1].low)} 至 ${tn(b[1].high)}。差额单列，${s.known?'已':'未'}约束联邦对海外欠款。真实方向未定。\n${source}F81_s.htm`;
 if(s.object==='national-income')return `${s.year} 年 ${title(s)} · ${usd(get('nation',s.line,s.year))} 十亿美元，第 ${s.line} 行。\n${source}S1_1_i_a.htm`;
 return `${s.year} 年 · ${title(s)} · ${metrics[s.metric][0]} ${usd(get('sector',rowFor(s,i),s.year))}。资本账户净贷出 ${usd(get('sector',metrics.capital[i+2],s.year))}，金融账户净贷出 ${usd(get('sector',metrics.financial[i+2],s.year))}。负值表示净借入，单位十亿美元。\n${source}S1_2_i_a.htm`;
}
function keep(){
 if(workspaceAction('new-item'))return;
 const s=read(),summary=note(s),hash=address(s);
 modal('保留为研究对象',field('名称','name',title(s)+' · '+(s.object==='trade-credit'?'2024–25 推演':s.year),'input','required maxlength="140"')+
 field('疑问或观察','question','','textarea','maxlength="3000"')+selectField('所在空间','scope',[['','独立对象'],...state.spaces.map(m=>[m.id,m.name])])+
 `<p class="desc">${h(summary)}</p>`,submitFoot('保存到工作区'),async f=>{
 const name=trim(f.get('name'));if(!name)throw Error('请输入名称');
 const id=f.get('scope'),body=[trim(f.get('question')),summary,stamp+hash].filter(Boolean).join('\n\n');
 const data={title:name,kind:'object',body,...(id?{spaceId:id}:{})};
 if(workspace.busy||workspace.dirty)throw Error('请先完成当前保存');
 if(workspace.enabled){
  workspace.busy=true;workspaceStatus();
  try{await workspace.createStudy(data)}finally{workspace.busy=false;workspaceStatus()}
  closeModal();
  try{setWorkspaceState(await workspace.read())}catch{toast('已写入，请重新读取工作区。');return}
 }else{createItem({...data,author:state.author});await save();closeModal();if(!storageOK)return toast('浏览器空间不足，请导出。')}
 history.pushState(null,'',address(target(s,'library')));navigate('all','home');toast('研究对象已保存。');
 });
}
function renderAtlas(){
 const s=read(), l=s.lens, isMap=l==='map'||l==='sector',credit=l==='flow'||l==='sources',lib=l==='library';
 const headings={boundary:'改变边界，结论还成立吗？',map:'美国经济',sector:'谁在借入，谁在贷出？',income:'生产怎样成为可用收入？',flow:'企业之间的欠款增加了吗？',sources:'总额怎样约束未知关系？',library:'从上次的发现继续'};
 const outlines={boundary:'固定 A，点选部门增减 B。两组都能重新定义。',map:'从七个部门出发，沿关系进入内部。',sector:'同一部门，两套账户。保留无法对齐的部分。',income:'收入、消费和储蓄，沿一行回看八年变化。',flow:'固定两端的总额，改变中间的连接。',sources:'从原始读数到有条件的上下界。',library:'同一条记录在不同空间里，可以采用不同的版本。'};
 const body=({map,sector,boundary,income,flow,sources,library})[l](s);
 const detail=l==='boundary'?boundaryDetail(s):isMap?sectorDetail(s):l==='income'?incomeDetail(s):l==='flow'?flowDetail(s):lib?
 '<p>点标题进入原记录，查看原文、版本与回应。点「回到研究对象」恢复保存时的观察位置和推演。</p>':method(s);
 const total=get('sector',rowFor(s,-1),s.year);
 const {xs,b}=model(s);
 return `<section class="atlas" aria-label="对象研究"><div class="ax-nav">${Object.entries(views).map(([k,v])=>chip(s,target(s,k),v,l===k)).join('')}<span></span><button data-act="home">工作区总览 ↗</button></div>
 <div class="ax-columns"><div class="ax-work"><div class="ax-tag">美国经济　/　${lib?'工作区':credit?'2024 – 2025 · 期末存量':s.year+' · '+(s.metric==='worth'&&isMap?'期末净值':'年度流量')+' · 十亿美元'}</div>
 <h1>${headings[l]}</h1><div class="ax-description">${outlines[l]}</div>
 ${lib||credit?'':`<div class="ax-tabs">${isMap?Object.entries(metrics).slice(0,l==='sector'?2:5).map(([key,[name]])=>chip(s,{metric:key},name,key===s.metric)).join(''):''}
 <select id="ax-year" aria-label="数据年度">${Array.from({length:8},(_,i)=>`<option ${s.year===2025-i?'selected':''}>${2025-i}</option>`).join('')}</select></div>`}
 ${l==='map'?`<div class="ax-small">${total!=null?'国内合计 '+usd(total)+'　·　':''}${['capital','financial'].includes(s.metric)?'正为净贷出，负为净借入':'均为名义值'}</div>`:''}
 ${body}
 ${isMap?`<div class="ax-bridge">${ids.includes(s.object)?choose(s,{lens:"boundary",base:s.object,scope:s.object},"从当前部门划定边界 ↗","solid"):""}${flowLink(s)}<span>2025 假设 ${tn(xs[1])}　/　范围 ${tn(b[1].low)} – ${tn(b[1].high)} 万亿美元</span></div>`:''}
 </div><div class="ax-inspector"><div class="ax-tag">${lib?'继续研究':credit?'关系也是对象':'当前对象'}</div><h2>${lib?'原文与现场':title(s)}</h2><div id="ax-detail">${detail}</div>
 ${lib?'':'<button class="ax-save primary" data-act="keep-object">＋ 保留为对象</button>'}
 <div class="ax-small">美国金融账户 · 2026 年 6 月 11 日版<br>固定历史截面，未联网刷新</div></div></div></section>`;
}
function move(s,replace=false){
 history[replace?'replaceState':'pushState'](null,'',address(s));
}
if(typeof document!=='undefined'&&document.getElementById('main')){
document.addEventListener('input',e=>{
 if(!e.target.matches('.ax-slider input'))return;
 const s=read();s['x'+e.target.dataset.year]=Number(e.target.value);
 move(s,true);
 $('ax-ribbons').innerHTML=ribbons(s);$('ax-detail').innerHTML=flowDetail(s);
 e.target.nextElementSibling.textContent=tn(Number(e.target.value));
 document.querySelectorAll('.atlas a[href^="#object="]:not(#ax-ribbons a)').forEach(a=>{
  const v=read(a.hash);
  if(a.closest('.ax-nav'))a.href=address(target(s,v.lens));
  if(v.lens==='sources')a.href=address({...s,lens:'sources'});
 });
 document.querySelectorAll('.atlas .ax-tabs .on').forEach(a=>a.classList.remove('on'));
});
document.addEventListener('change',e=>{
 if(!['ax-known','ax-year'].includes(e.target.id))return;
 const s=read();
 if(e.target.id==='ax-year')s.year=+e.target.value;
 else{
  s.known=Number(e.target.checked);
  if(model(s).xs.some((x,i)=>x!==s['x'+(24+i)]))toast('原分配不满足新条件，已移到最近的可行边界。');
 }
 move(s);renderMain();
});
document.addEventListener('click',e=>{
 const link=e.target.closest('a[href^="#object="]');
 if(!link||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
 e.preventDefault();
 const stay=!!link.closest('.atlas')&&read(link.getAttribute('href')).lens===read().lens;
 move(read(link.getAttribute('href')));
 if(tab==='home'&&stay)renderMain();else navigate('all','home');
});
}
return {render:renderAtlas,keep,resume,model,read,address};
})();
