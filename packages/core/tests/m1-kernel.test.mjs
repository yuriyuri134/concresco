import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ErrorCodes,
  SemanticGuardError,
  formatDecodedConcrescoUri,
  formatHumanAnchorLabel,
  resolveAnchorWithEquivalence,
  resolveParticipationAnchor,
  evaluateMethodTemplate,
  assertPromotableResult,
  evaluateLiveBoundModel,
  compareCompetingMechanisms,
  classifyProposalSurfacing
} from '../index.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const loadFixture = name => JSON.parse(readFileSync(resolve(HERE, '../fixtures', `${name}.json`), 'utf8'));

test('Bug #3 Fix: decoded UTF-8 URIs and natural human anchor labels eliminate percent-encoding noise', () => {
  const anchor = {
    presenceId: '9410b86f',
    versionRef: { mode: 'exact', versionId: 'v1' },
    locator: { kind: 'table:cell', rowKey: '非金融企业债务', col: '对象' }
  };
  const decoded = formatDecodedConcrescoUri(anchor);
  assert.ok(!decoded.includes('%E9'));
  assert.ok(decoded.includes('非金融企业债务/对象'));

  const label = formatHumanAnchorLabel(anchor, {
    fallbackTitle: '金融体系与货币信用 · 量级表与入口'
  });
  assert.equal(label, '金融体系与货币信用 · 量级表与入口 › 非金融企业债务 › 对象');
});

test('Constraint #4: AnchorEquivalence blocks conceptual/contested equivalences from numeric compute', () => {
  const econ = loadFixture('us-economy');
  const vaVer = econ.presences.find(p => p.id === 'fx-us-va-table').versions[1];
  const anchor = {
    presenceId: 'virtual-alias',
    versionRef: { mode: 'head' },
    locator: { kind: 'table:cell', rowKey: '2025', col: 'manufacturing_va' }
  };
  const targetAnchor = {
    presenceId: 'fx-us-va-table',
    versionRef: { mode: 'exact', versionId: 'fx-us-va-v2' },
    locator: { kind: 'table:cell', rowKey: '2025', col: 'manufacturing_va' }
  };
  const lookup = a => (a.presenceId === 'fx-us-va-table' ? vaVer : null);

  // conceptual equivalence allowed for read, BLOCKED for accounting-compute
  const eqConceptual = [{
    id: 'eq-c',
    sourceAnchor: anchor,
    targetAnchor,
    equivalenceKind: 'alias',
    semanticPreservation: 'conceptual',
    basis: 'Similar topic only',
    recordedAt: '2026-12-25T00:00:00.000Z'
  }];
  assert.equal(resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqConceptual, purpose: 'read' }).ok, true);
  assert.throws(
    () => resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqConceptual, purpose: 'accounting-compute' }),
    err => err instanceof SemanticGuardError || err.code === ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED
  );

  // contested equivalence BLOCKED for numeric compute
  const eqContested = [{ ...eqConceptual[0], id: 'eq-x', semanticPreservation: 'contested' }];
  assert.throws(
    () => resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqContested, purpose: 'accounting-compute' }),
    err => err.code === ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED
  );

  // exact-numeric equivalence ALLOWED for accounting-compute
  const eqExact = [{ ...eqConceptual[0], id: 'eq-ok', semanticPreservation: 'exact-numeric' }];
  const ok = resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqExact, purpose: 'accounting-compute' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value, 3020);

  // unit-converted without conversionFactor BLOCKED; with positive factor ALLOWED
  const eqUnitBad = [{ ...eqConceptual[0], id: 'eq-ub', semanticPreservation: 'unit-converted' }];
  assert.throws(
    () => resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqUnitBad, purpose: 'accounting-compute' }),
    err => err.code === ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED
  );
  const eqUnitOk = [{ ...eqUnitBad[0], id: 'eq-ug', conversionFactor: 1000 }];
  assert.equal(resolveAnchorWithEquivalence({ anchor, versionLookup: lookup, equivalences: eqUnitOk, purpose: 'accounting-compute' }).ok, true);
});

test('Constraint #2: participation:edge anchor resolves continuously before and after lazy reification', () => {
  const edgeAnchor = {
    presenceId: 'a',
    versionRef: { mode: 'head' },
    locator: { kind: 'participation:edge', participationId: 'part-1' }
  };
  const before = resolveParticipationAnchor({
    anchor: edgeAnchor,
    participationsById: new Map([['part-1', { id: 'part-1', relationType: 'causes' }]])
  });
  assert.equal(before.ok, true);
  assert.equal(before.reified, false);
  assert.equal(before.continuousAnchor, true);

  const after = resolveParticipationAnchor({
    anchor: edgeAnchor,
    participationsById: new Map([['part-1', { id: 'part-1', relationType: 'causes', reifiedPresenceId: 'pres-1' }]]),
    presencesById: new Map([['pres-1', { id: 'pres-1', title: 'Causal Study' }]])
  });
  assert.equal(after.ok, true);
  assert.equal(after.reified, true);
  assert.equal(after.reifiedPresence.id, 'pres-1');
  assert.equal(after.continuousAnchor, true);
});

test('Constraint #3: 3-tier premise gating (strict / counterfactual-override / soft caveat)', () => {
  const econ = loadFixture('us-economy');
  const tpl = econ.presences.find(p => p.id === 'fx-method-bottleneck-balance').versions[0].representation;
  const tplWithSoft = {
    ...tpl,
    ports: [...tpl.ports, { id: 'comfort_note', label: '体验估计', direction: 'output', expectedType: 'number' }],
    requiredPremises: [
      ...tpl.requiredPremises,
      { id: 'normal-weather', statement: '无极端天气', severity: 'soft', dependentOutputs: ['comfort_note'] }
    ]
  };
  const assessments = {
    'flow-conservation': { status: 'satisfied' },
    'price-clearing': { status: 'violated', reason: '刚性公益分诊价格固定' },
    'normal-weather': { status: 'challenged', reason: '寒潮导致客流上升' }
  };
  const compute = ports => ({
    net_backlog_delta: ports.inflow - ports.capacity,
    price_clearing_signal: 1.35,
    comfort_note: 42
  });

  // Tier 1 strict: hard violated quarantined, soft challenged emits valid-with-caveat!
  const strict = evaluateMethodTemplate({
    template: tplWithSoft,
    portBindings: { inflow: 27, capacity: 20 },
    premiseAssessments: assessments,
    mode: 'strict',
    computeFn: compute
  });
  assert.equal(strict.outputs.net_backlog_delta.status, 'valid');
  assert.equal(strict.outputs.price_clearing_signal.status, 'quarantined');
  assert.equal(strict.outputs.comfort_note.status, 'valid-with-caveat');
  assert.equal(strict.outputs.comfort_note.value, 42);

  // Tier 2 counterfactual-override: computes value BUT marks counterfactual-unverified & blocks factual promotion!
  const cf = evaluateMethodTemplate({
    template: tplWithSoft,
    portBindings: { inflow: 27, capacity: 20 },
    premiseAssessments: assessments,
    mode: 'counterfactual-override',
    counterfactualOverrides: {
      'price-clearing': { assumeTrue: true, rationale: '假设医院引入拥堵动态挂号费做反事实推演' }
    },
    computeFn: compute
  });
  assert.equal(cf.evaluationMode, 'counterfactual-override');
  assert.equal(cf.promotableAsFact, false);
  assert.equal(cf.outputs.price_clearing_signal.status, 'counterfactual-unverified');
  assert.equal(cf.outputs.price_clearing_signal.value, 1.35);
  assert.equal(cf.outputs.price_clearing_signal.promotableAsFact, false);
  assert.throws(
    () => assertPromotableResult(cf),
    err => err instanceof SemanticGuardError && err.code === ErrorCodes.COUNTERFACTUAL_PROMOTION_BLOCKED
  );
});

test('Live anchor-bound model respects 5D accounting boundary exclusion & detects upstream versions', () => {
  const econ = loadFixture('us-economy');
  const energy = econ.presences.find(p => p.id === 'fx-us-energy-imports').versions[0];
  const va = econ.presences.find(p => p.id === 'fx-us-va-table').versions[1];
  const cpi = econ.presences.find(p => p.id === 'fx-us-cpi-table').versions[0];

  const badSpec = {
    name: '试图将排除在统计边界外的进口能源计入国内核算',
    bindings: [
      { alias: 'va', anchor: { presenceId: 'fx-us-va-table', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'accounting-input' },
      { alias: 'energy', anchor: { presenceId: 'fx-us-energy-imports', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'accounting-input' }
    ],
    pipeline: []
  };
  assert.throws(
    () => evaluateLiveBoundModel({
      spec: badSpec,
      boundaryContract: econ.boundaryContract,
      resolveBinding: b => ({ ok: true, versionId: 'v1', value: b.alias === 'va' ? va.representation : energy.representation })
    }),
    err => err instanceof SemanticGuardError
  );

  // Valid live-bound join + deflate
  const goodSpec = {
    name: '制造业实际增加值（CPI 平减）',
    bindings: [
      { alias: 'va', anchor: { presenceId: 'fx-us-va-table', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'accounting-input' },
      { alias: 'cpi', anchor: { presenceId: 'fx-us-cpi-table', versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'deflator' }
    ],
    pipeline: [
      { op: 'deflate', args: { dataset: '$va', valueColumn: 'manufacturing_va', indexDataset: '$cpi', indexColumn: 'cpi', baseIndex: 100 } }
    ]
  };
  const live = evaluateLiveBoundModel({
    spec: goodSpec,
    boundaryContract: econ.boundaryContract,
    resolveBinding: b => ({
      ok: true,
      versionId: b.alias === 'va' ? va.id : cpi.id,
      value: b.alias === 'va' ? va.representation : cpi.representation
    })
  });
  assert.equal(live.ok, true);
  assert.equal(live.boundVersions[0].versionId, 'fx-us-va-v2');
  assert.equal(live.result.priceBasis, 'real');
});

test('Competing mechanisms compare side-by-side against falsification criteria', () => {
  const econ = loadFixture('us-economy');
  const m1 = econ.presences.find(p => p.id === 'fx-us-mech-demand');
  const m2 = econ.presences.find(p => p.id === 'fx-us-mech-credit');
  const cmp = compareCompetingMechanisms({
    competingGroup: 'us-capex-cycle-2025',
    mechanisms: [
      { id: m1.id, title: m1.versions[0].title, representation: m1.versions[0].representation },
      { id: m2.id, title: m2.versions[0].title, representation: m2.versions[0].representation }
    ],
    observations: {
      '高利差期间净借入与资本开支同步扩张': true
    }
  });
  assert.deepEqual(cmp.falsifiedIds, ['fx-us-mech-credit']);
  assert.equal(cmp.discriminativeChecks.length, 1);
});

test('Bug #2 Fix: classifyProposalSurfacing distinguishes real proposal semantics accurately', () => {
  assert.equal(classifyProposalSurfacing({
    id: 'p1', kind: 'bundle', title: '实证复盘｜用美国电费反推', reason: '',
    bundle: { relations: [{ type: 'audit:identifies-gap' }] }
  }).kind, 'evidence-extension');

  assert.equal(classifyProposalSurfacing({
    id: 'p2', kind: 'bundle', title: '采纳后浮现—回应—回流机制', reason: '',
    bundle: { relations: [{ type: 'mechanism:extends' }] }
  }).kind, 'mechanism-extension');

  assert.equal(classifyProposalSurfacing({
    id: 'p3', kind: 'bundle', title: 'Muse 的大规划', reason: '并列竞争',
    bundle: { relations: [{ type: 'plan:competes-with' }] }
  }).kind, 'competing-proposal');

  assert.equal(classifyProposalSurfacing({
    id: 'p4', kind: 'bundle', title: '美国电费｜四项一手反例', reason: '',
    bundle: { relations: [{ type: 'rebuts:nominal-vs-real' }] }
  }).kind, 'counterexample');

  assert.equal(classifyProposalSurfacing({
    id: 'p5', kind: 'single', title: '修正批次说明', reason: '纠正 6 月版口径',
    bundle: null
  }).kind, 'correction');
});
