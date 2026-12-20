import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('../src/data-table.js',import.meta.url),'utf8'),ctx);
const run=s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)));
test('table cells remain typed and malformed numbers are rejected',()=>{
 assert.deepEqual(run('parseTable("label|text\\namount|number","A\\t10\\nB\\t20").rows'),[['A',10],['B',20]]);
 assert.throws(()=>run('parseTable("n|number","not-a-number")'));
 assert.throws(()=>run('parseTable("n|number\\nx|text","1")'));
});
test('summary and multiplier calculate without mutating input',()=>{
 const x=run(`(()=>{const p=parseTable('g|number\\nc|number','10\\t0.5\\n10\\t0.75');const before=JSON.stringify(p);return {summary:computeTable(p,'summary',[0]).rows,multiplier:computeTable(p,'multiplier',[0,1]).rows,unchanged:before===JSON.stringify(p)}})()`);
 assert.deepEqual(x.summary,[['样本数',2],['合计',20],['均值',10],['最小值',10],['最大值',10]]);
 assert.deepEqual(x.multiplier,[[1,10,0.5,20],[2,10,0.75,40]]);assert.equal(x.unchanged,true);
 assert.throws(()=>run(`computeTable(parseTable('g|number\\nc|number','10\\t1'),'multiplier',[0,1])`));
});
test('nullable numeric cells and table coverage metadata stay explicit',()=>{
 const parsed=run(`parseTable("sector|text\\nvalue|number\\njobs|number","房地产\\t4230\\t2450\\n采矿\\t398.7\\t\\n农林渔猎\\t255.9\\t—\\n缺值\\tnull\\tN/A",{source:"BEA/BLS",edition:"2025",coverage:"20 industries",missingNotes:"BLS 农业未列入非农就业",nonAdditive:true,units:"十亿美元 / 千人"})`);
 assert.deepEqual(parsed.rows,[['房地产',4230,2450],['采矿',398.7,null],['农林渔猎',255.9,null],['缺值',null,null]]);
 assert.equal(parsed.meta.nonAdditive,true);
 assert.equal(parsed.meta.edition,'2025');
 assert.throws(()=>run(`validatePayload({type:'table',columns:[{name:'n',type:'number'}],rows:[[1]],meta:{unknown:'x'}})`));
 assert.throws(()=>run(`validatePayload({type:'table',columns:[{name:'n',type:'number'}],rows:[[1]],meta:{nonAdditive:'yes'}})`));
 assert.throws(()=>run(`parseTable("n|number","bad")`));
 const summary=run(`computeTable(parseTable("s|text\\nv|number","a\\t10\\nb\\t\\nc\\t20"),'summary',[1]).rows`);
 assert.deepEqual(summary,[['有效样本数',2],['缺失数',1],['合计',30],['均值',15],['最小值',10],['最大值',20]]);
 assert.throws(()=>run(`computeTable(parseTable("v|number","\\nnull"),'summary',[0])`));
 const mult=run(`computeTable(parseTable("g|number\\nc|number","10\\t0.5\\n10\\t\\n\\t0.5"),'multiplier',[0,1]).rows`);
 assert.deepEqual(mult,[[1,10,0.5,20],[2,10,null,null],[3,null,0.5,null]]);
});
