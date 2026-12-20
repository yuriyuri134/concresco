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
