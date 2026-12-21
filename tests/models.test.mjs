import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/data-table.js';
import '../src/models.js';
import '../src/packs.js';
import '../src/domain.js';

const M = globalThis.ConcrescoModels;
const P = globalThis.ConcrescoPacks;
const D = globalThis.ConcrescoDomain;

test('state-model handles lamps, spaces, custom models and invalid transitions', () => {
  const lamps = M.lampsTemplate();
  const r1 = M.evaluateStateModel(lamps);
  assert.equal(r1.different, true);
  assert.equal(r1.path.length, 2);

  const r2 = M.evaluateStateModel(lamps, { enabled: [true, false] });
  assert.equal(r2.different, false);

  const sp = M.spacesTemplate();
  assert.equal(M.evaluateStateModel(sp, { enabled: [true, false] }).different, false);
  const sp2 = M.evaluateStateModel(sp, { enabled: [true, true] });
  assert.equal(sp2.different, true);
  assert.deepEqual(sp2.path.map(x => x.via), [null, 0, 1]);

  const custom = {
    type: 'state-model', caption: '三态测试', actions: ['下一步'], enabled: [true], pair: [0, 1],
    rows: [['A', 'same', 2], ['B', 'same', 1], ['C', 'diff', 2]]
  };
  assert.equal(M.evaluateStateModel(custom).different, true);
  assert.throws(() => M.checkStateModel({ ...custom, rows: [['A', 'x', 99], ['B', 'x', 0]] }));
});

test('boundary-model works on both custom non-US data and US economy Z.1 data', () => {
  const factories = {
    type: 'boundary-model',
    title: '三家工厂能耗与现金流',
    unit: '万元',
    years: [2024, 2025],
    metrics: [
      { id: 'cash', label: '营业现金', compareSign: true },
      { id: 'book', label: '账面净额', compareSign: true }
    ],
    entities: [
      { id: 'f1', name: '甲厂', values: { cash: [100, 120], book: [-30, -40] } },
      { id: 'f2', name: '乙厂', values: { cash: [-150, -180], book: [-20, -20] } },
      { id: 'f3', name: '丙厂', values: { cash: [200, 150], book: [120, 100] } }
    ],
    base: ['f1'],
    scope: ['f1', 'f2'],
    year: 2025,
    metric: 'cash'
  };
  const fEval = M.evaluateBoundary(factories);
  assert.equal(fEval.current.flipped, true);
  assert.deepEqual(fEval.current.flippedMetrics, ['营业现金']);
  assert.ok(fEval.flips.some(f => f.entityId === 'f3' && f.action === 'add'));

  const us = D.validate(P.usEconomyPack());
  const sectors = us.items.find(i => i.id === 'us-econ-sectors').versions[0].payload;
  const corpVsAll = M.evaluateBoundary(sectors, { base: ['corporations'], scope: ['unincorporated', 'corporations'], year: 2025 });
  const corpDiffYears = corpVsAll.byYear.filter(r => r.a[0] * r.a[1] < 0).map(r => r.year);
  const bothDiffYears = corpVsAll.byYear.filter(r => r.b[0] * r.b[1] < 0).map(r => r.year);
  assert.deepEqual(corpDiffYears, [2018, 2025]);
  assert.deepEqual(bothDiffYears, [2019, 2021]);

  const withFinance = M.evaluateBoundary(sectors, {
    base: ['unincorporated', 'corporations'],
    scope: ['unincorporated', 'corporations', 'finance'],
    year: 2025
  });
  assert.deepEqual(withFinance.current.a, [-76, -196.5]);
  assert.deepEqual(withFinance.current.b, [256.3, 294.5]);
  assert.deepEqual(withFinance.current.flippedMetrics, ['资本账户', '金融账户']);
  for (const yr of [2023, 2024, 2025]) {
    const row = withFinance.byYear.find(r => r.year === yr);
    assert.equal(row.flippedMetrics.length, 2);
  }
});

test('constraint-flow computes exact bounds and presets for both logistics and US trade credit', () => {
  const logistics = {
    type: 'constraint-flow',
    title: '仓库到商店物流流',
    unit: '吨',
    sideLabels: ['发货方', '收货方'],
    groupLabels: ['核心仓库', '其他及差额', '外部商店'],
    edgeLabels: ['核心内流', '核心至外部', '外部至核心', '外部间流'],
    periods: [
      { label: 'Q1', outflow: 100, inflow: 120, total: 180 },
      { label: 'Q2', outflow: 110, inflow: 130, total: 190 }
    ],
    assumptions: [60, 70],
    useKnown: false,
    selectedEdge: 0
  };
  const lRes = M.evaluateConstraintFlow(logistics);
  assert.deepEqual(lRes.bounds.map(b => [b.low, b.high]), [[40, 100], [50, 110]]);
  assert.equal(lRes.presets.length, 3);
  assert.equal(lRes.amounts[0] + lRes.amounts[1], 110);
  assert.equal(lRes.amounts[0] + lRes.amounts[2], 130);

  const us = D.validate(P.usEconomyPack());
  const flow = us.items.find(i => i.id === 'us-econ-trade-flow').versions[0].payload;
  const fRes = M.evaluateConstraintFlow(flow);
  assert.equal(fRes.bounds[0].low, 2770.568);
  assert.equal(fRes.bounds[0].high, 4778.8);
  assert.equal(fRes.bounds[1].low, 3130.038);
  assert.equal(fRes.bounds[1].high, 5212.1);

  const loosened = M.evaluateConstraintFlow(flow, { useKnown: false });
  assert.ok(loosened.bounds[1].low < fRes.bounds[1].low);
});

test('query-tool, mapping, impactAnalysis, freshness and legacy marker work cohesively', () => {
  const inq = D.validate(P.inquiryLabPack());
  const q1 = M.evaluateQuery(inq, 'inq-ignore-diff', ['反依据']);
  assert.equal(q1.count, 1);
  assert.equal(q1.paths[0][1], 'inq-ops-boundary');

  const q2 = M.evaluateQuery(inq, 'inq-ignore-diff', ['正组成', '正产出']);
  assert.equal(q2.count, 1);
  assert.equal(q2.paths[0][2], 'model-lamps');

  const impact = M.impactAnalysis(inq, 'model-lamps');
  assert.ok(impact.affected.some(a => a.itemId === 'inq-ignore-diff'));
  assert.ok(impact.affected.some(a => a.itemId === 'mapping-lamps-to-spaces'));

  // Freshness detection
  const runPayload = {
    type: 'run', engine: 'state-model',
    modelRef: { itemId: 'model-lamps', versionId: 'model-lamps-v1' },
    params: {}, summary: 'test', result: { different: true }, at: '2026-12-20T00:00:00.000Z'
  };
  assert.equal(M.checkRunFreshness(inq, runPayload).stale, false);
  const modified = structuredClone(inq);
  modified.items.find(i => i.id === 'model-lamps').versions.push({
    id: 'model-lamps-v2', parent: 'model-lamps-v1', title: 'v2', body: '', author: 't', at: '2026-12-20T01:00:00.000Z',
    payload: { ...M.lampsTemplate(), enabled: [true, false] }
  });
  const stale = M.checkRunFreshness(modified, runPayload);
  assert.equal(stale.stale, true);
  assert.ok(stale.reasons.length >= 1);

  // Legacy marker parsing
  const legacyAtlas = M.parseLegacyMarker('说明\n\nConcresco · #object=us&year=2025&edition=20260611');
  assert.equal(legacyAtlas.kind, 'legacy-atlas');
  assert.equal(legacyAtlas.params.year, '2025');

  const legacySm = M.parseLegacyMarker('正文\n\n[Concresco · 状态实验 v1]\n' + JSON.stringify({ model: M.lampsTemplate(), caption: '旧灯' }));
  assert.equal(legacySm.kind, 'legacy-state-model');
  assert.equal(legacySm.caption, '旧灯');

  // Validation rejects dangling refs in run & mapping
  const bad = structuredClone(inq);
  bad.items.push({
    id: 'bad-run', kind: 'research', versions: [{
      id: 'bad-run-v1', parent: null, title: 'bad', body: '', author: 't', at: '2026-12-20T00:00:00.000Z',
      payload: { ...runPayload, modelRef: { itemId: 'missing', versionId: 'missing-v1' } }
    }]
  });
  assert.throws(() => D.validate(bad));
});

test('evaluateExpression handles math, logic, ternary, functions and rejects unsafe inputs', () => {
  assert.equal(M.evaluateExpression('2 + 3 * 4 ^ 2'), 50);
  assert.equal(M.evaluateExpression('clamp(x * 2, 0, 10)', { x: 8 }), 10);
  assert.equal(M.evaluateExpression('if(c > 0 && d != 0, round(a / d, 2), -1)', { c: 1, a: 10, d: 3 }), 3.33);
  assert.equal(M.evaluateExpression('x > 5 ? 100 : 200', { x: 3 }), 200);
  assert.equal(M.evaluateExpression('abs(-7) + sqrt(9) + floor(2.9) + ceil(2.1)'), 15);
  assert.throws(() => M.evaluateExpression('1 / 0'));
  assert.throws(() => M.evaluateExpression('1 % 0'));
  assert.throws(() => M.evaluateExpression('sqrt(-1)'));
  assert.throws(() => M.evaluateExpression('eval("1+1")'));
  assert.throws(() => M.evaluateExpression('a'.repeat(501)));
});

test('formula-model validates and cascades formulas; boundary predicate filters dynamically; diff formats all 8 types', () => {
  const inq = D.validate(P.inquiryLabPack());
  const multItem = inq.items.find(i => i.id === 'model-multiplier-formula');
  assert.ok(multItem);
  const fEval = M.evaluateFormulaModel(multItem.versions[0].payload, { values: { dG: 20, c: 0.8 } });
  assert.equal(fEval.outputs[0].value, 5);
  assert.equal(fEval.outputs[1].value, 100);

  const customFm = {
    type: 'formula-model', title: '复利计算',
    inputs: [
      { id: 'principal', label: '本金', value: 1000, min: 0, max: 100000, step: 100, unit: '元' },
      { id: 'rate', label: '利率', value: 0.05, min: 0, max: 0.5, step: 0.01 },
      { id: 'years', label: '年数', value: 2, min: 1, max: 30, step: 1, unit: '年' }
    ],
    formulas: [
      { id: 'factor', label: '倍数', expr: '(1 + rate) ^ years' },
      { id: 'total', label: '终值', expr: 'round(principal * factor, 2)', unit: '元' }
    ]
  };
  const fmRes = M.evaluateFormulaModel(customFm);
  assert.equal(fmRes.outputs[1].value, 1102.5);
  assert.throws(() => M.checkFormulaModel({ ...customFm, formulas: [{ id: 'principal', label: '冲突', expr: '1' }] }));

  // Boundary predicate on US Z.1 2025: capital * financial < 0 hits only corporations
  const us = D.validate(P.usEconomyPack());
  const sectors = us.items.find(i => i.id === 'us-econ-sectors').versions[0].payload;
  const predEval = M.evaluateBoundary(sectors, { year: 2025, predicate: 'capital * financial < 0' });
  assert.deepEqual(predEval.matchedIds, ['corporations']);
  assert.deepEqual(predEval.scope, ['corporations']);
  assert.equal(predEval.predicateError, null);
  assert.equal(predEval.predicateEmpty, false);

  const emptyEval = M.evaluateBoundary(sectors, { year: 2025, predicate: 'capital > 999999' });
  assert.equal(emptyEval.predicateEmpty, true);
  assert.deepEqual(emptyEval.scope, sectors.scope);

  const errEval = M.evaluateBoundary(sectors, { year: 2025, predicate: 'capital @@ 1' });
  assert.ok(errEval.predicateError);

  // formatPayloadForDiff covers all non-table native types
  for (const pl of [
    M.lampsTemplate(),
    sectors,
    us.items.find(i => i.id === 'us-econ-trade-flow').versions[0].payload,
    customFm,
    { type: 'query-tool', title: '查', steps: ['反依赖'] },
    us.items.find(i => i.id === 'us-econ-logistics-mapping').versions[0].payload,
    { type: 'run', engine: 'formula-model', modelRef: { itemId: 'm', versionId: 'v' }, params: {}, summary: 'ok', result: {}, at: '2026-12-20T00:00:00Z' }
  ]) {
    const formatted = M.formatPayloadForDiff(pl);
    assert.ok(typeof formatted === 'string' && formatted.length > 5);
  }
});

test('dependency-marked framework relations join impact analysis; unmarked and legacy whitelist behave as before', () => {
  const item = id => ({ id, kind: 'object', versions: [{ id: id + '-v1', parent: null, title: id, body: '', author: 't', at: '2026-12-22T00:00:00.000Z' }] });
  const state = {
    items: ['hh', 'firm', 'bank', 'claim', 'mfg', 'gov'].map(item),
    relations: [
      // Flow-typed: arrow is household -> firm, but the firm depends on the
      // household, so the dependency direction is declared explicitly.
      { id: 'r1', from: 'hh', to: 'firm', type: 'nipa:consumption', framework: 'NIPA', dependency: true, dependencyDirection: 'to-depends-on-from' },
      // Unmarked framework relation stays invisible to impact analysis.
      { id: 'r2', from: 'firm', to: 'hh', type: 'io:labor-input', framework: 'IO' },
      // Marked, default direction: from (firm) depends on to (bank).
      { id: 'r3', from: 'firm', to: 'bank', type: 'io:credit', dependency: true },
      // Explicitly unmarked.
      { id: 'r4', from: 'claim', to: 'bank', type: 'io:credit', dependency: false },
      // Legacy whitelist types keep their exact previous meaning.
      { id: 'r5', from: 'claim', to: 'mfg', type: '依据' },
      { id: 'r6', from: 'hh', to: 'mfg', type: '依赖' },
      // An explicit mark overrides type inference in both directions:
      // dependency:false silences a whitelist type, and a declared reverse
      // direction wins over a whitelist type's implied direction
      // (claim depends on bank here, despite the bank -> claim arrow).
      { id: 'r7', from: 'gov', to: 'mfg', type: '依据', dependency: false },
      { id: 'r8', from: 'bank', to: 'claim', type: '依赖', dependency: true, dependencyDirection: 'to-depends-on-from' }
    ]
  };
  const ids = root => M.impactAnalysis(state, root).affected.map(a => a.itemId).sort();
  assert.deepEqual(ids('hh'), ['firm']); // hh --依赖--> mfg means hh depends on mfg, not the reverse
  assert.deepEqual(ids('bank'), ['claim', 'firm']);
  assert.deepEqual(ids('firm'), []);
  assert.deepEqual(ids('mfg'), ['claim', 'firm', 'hh']); // firm arrives transitively via hh
  const firmEntry = M.impactAnalysis(state, 'hh').affected.find(a => a.itemId === 'firm');
  assert.equal(firmEntry.via, 'nipa:consumption');
  assert.equal(firmEntry.dependency, true);
  const claimEntry = M.impactAnalysis(state, 'mfg').affected.find(a => a.itemId === 'claim');
  assert.equal(claimEntry.via, '依据');
  assert.equal(claimEntry.dependency, undefined);

  // Domain validation: dependency must be boolean, direction needs the mark.
  const badBool = D.seed();
  badBool.relations.push({ id: 'rx', from: 'architecture', to: 'product', type: 'nipa:x', dependency: 'yes' });
  assert.throws(() => D.validate(badBool), /Invalid relation dependency/);
  const badDir = D.seed();
  badDir.relations.push({ id: 'rx', from: 'architecture', to: 'product', type: 'nipa:x', dependencyDirection: 'to-depends-on-from' });
  assert.throws(() => D.validate(badDir), /Invalid relation dependencyDirection/);
  const badDirValue = D.seed();
  badDirValue.relations.push({ id: 'rx', from: 'architecture', to: 'product', type: 'nipa:x', dependency: true, dependencyDirection: 'sideways' });
  assert.throws(() => D.validate(badDirValue), /Invalid relation dependencyDirection/);
  const good = D.seed();
  good.relations.push({ id: 'rx', from: 'architecture', to: 'product', type: 'nipa:x', dependency: true, dependencyDirection: 'to-depends-on-from' });
  assert.doesNotThrow(() => D.validate(good));
});
