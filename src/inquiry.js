// Deterministic finite models. Each row holds a label, observation, and one target per action.
(function () {
  'use strict';
  function check(m) {
    if (!Array.isArray(m?.rows) || m.rows.length < 2 || m.rows.length > 64 ||
        !Array.isArray(m.actions) || !m.actions.length || m.actions.length > 12) throw Error('需要 2–64 个状态和 1–12 个操作。');
    const valid = i => Number.isInteger(i) && i >= 0 && i < m.rows.length;
    if (!Array.isArray(m.pair) || m.pair.length !== 2 || !m.pair.every(valid) || m.pair[0]===m.pair[1]) throw Error('请选择两个不同的状态。');
    const names = a => a.every(s => typeof s === 'string' && s.trim() && s.length<=100) && new Set(a).size === a.length;
    if (!names(m.actions) || !names(m.rows.map(r=>r[0]))) throw Error('状态名与操作名须分别唯一，且不能为空。');
    if (!Array.isArray(m.enabled) || m.enabled.length !== m.actions.length || !m.enabled.every(x=>typeof x==='boolean')) throw Error('操作开关无效。');
    for (const r of m.rows) if (!Array.isArray(r) || typeof r[1]!=='string' || !r[1].trim() || r.length!==m.actions.length+2 || !r.slice(2).every(valid)) throw Error('每个状态都需要观察值和完整的转移。');
    return m;
  }
  // Breadth first search of the reachable product graph. The first mismatch is a shortest witness.
  function explore(model) {
    const m=check(model), queue=[{pair:m.pair, via:null, parent:-1}], seen=new Set([m.pair.join(',')]);
    for(let i=0;i<queue.length;i++){
      const v=queue[i], [a,b]=v.pair.map(j=>m.rows[j]);
      if(a[1]!==b[1]){
        const path=[];
        for(let j=i;j>=0;j=queue[j].parent) path.push(queue[j]);
        return {different:true,path:path.reverse(),checked:i+1};
      }
      m.enabled.forEach((on,k)=>{
        if(!on) return;
        const pair=[a[k+2],b[k+2]], key=pair.join(',');
        if(!seen.has(key)){seen.add(key);queue.push({pair,parent:i,via:k});}
      });
    }
    return {different:false,path:[queue[0]],checked:queue.length};
  }
  function describe(m) {
    const {different,path,checked}=explore(m), [a,b]=path.at(-1).pair.map(j=>m.rows[j][1]);
    const steps=path.slice(1).map(p=>m.actions[p.via]).join('、');
    const title=m.pair.map(i=>m.rows[i][0]).join(' 和 ');
    return different ? title+' 可以区分。'+(steps?'依次执行「'+steps+'」后':'初始时')+'，观察值分别为「'+a+'」和「'+b+'」。' :
      title+' 在当前模型和启用的操作下不可区分。已检查全部 '+checked+' 个可达状态对。';
  }
  function lamps(){return {actions:['交换位置','关掉 A'],enabled:[true,true],pair:[1,2],rows:[
    ['00','0 盏',0,0],['01','1 盏',2,1],['10','1 盏',1,0],['11','2 盏',3,1]
  ]}}
  function spaces(){return {actions:['甲采用新版','查看所处空间'],enabled:[true,false],pair:[0,1],rows:[
    ['从甲进入','原文 v1',2,0],['从乙进入','原文 v1',3,1],
    ['甲内旧引文','原文 v1',2,4],['乙内旧引文','原文 v1',3,3],['甲内新版','原文 v2',4,4]
  ]}}
  globalThis.Inquiry={check,explore,describe,lamps,spaces};
})();
