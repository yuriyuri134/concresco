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
