import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PresenceSchema,
  ParticipationSchema,
  BoundaryContractSchema,
  IdentityAssertionSchema,
  AdoptionScopeSchema,
  SurfacingItemSchema,
  WorkingContextSchema,
  validateWithSchema,
  ErrorCodes,
  formatConcrescoUri,
  parseConcrescoUri,
  resolveAnchor,
  checkAnchorDrift,
  computeQuoteHash,
  createRepresentationRegistry,
  createDefaultOperatorRegistry,
  SemanticGuardError,
  computeFourTierImpact,
  projectSurfacingLedger,
  resolveIdentityLineage,
  mapLegacyRouteToV4
} from '../index.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const loadFixture = name => JSON.parse(readFileSync(resolve(HERE, '../fixtures', `${name}.json`), 'utf8'));

test('Concresco <-> Cognos stable coordinate URI round-trip', () => {
  const cases = [
    { presenceId: 'usa-20261220-kw-net', versionRef: { mode: 'exact', versionId: 'v2' }, locator: { kind: 'whole' } },
    { presenceId: 'eb6568be', versionRef: { mode: 'adopted', scopeId: '47f02455' }, locator: { kind: 'table:cell', rowKey: '制造业', col: '2025年增加值' } },
    { presenceId: 'kw-border', versionRef: { mode: 'head' }, locator: { kind: 'table:row', rowKey: '2024' } },
    { presenceId: 'cc-product', versionRef: { mode: 'exact', versionId: 'v1' }, locator: { kind: 'prose:quote', quoteHash: 'deadbeef1234', start: 10, end: 42 } },
    { presenceId: 'edge-host', versionRef: { mode: 'head' }, locator: { kind: 'participation:edge', participationId: 'fx-p-acct' } }
  ];
  for (const anchor of cases) {
    const uri = formatConcrescoUri(anchor, 'concresco-self');
    assert.ok(uri.startsWith('concresco://concresco-self/presence/'));
    const parsed = parseConcrescoUri(uri);
    assert.equal(parsed.workspace, 'concresco-self');
    assert.deepEqual(parsed.anchor, anchor);
  }
});

test('All 3 cross-domain fixtures validate cleanly under the exact same 5-primitive schemas', () => {
  const repReg = createRepresentationRegistry();
  for (const name of ['us-economy', 'concresco-self', 'physical-process']) {
    const fx = loadFixture(name);
    validateWithSchema(AdoptionScopeSchema, fx.scope, `${name}.scope`);
    for (const p of fx.presences) {
      validateWithSchema(PresenceSchema, p, `${name}.presence:${p.id}`);
      for (const v of p.versions) {
        if (v.representation) repReg.validatePayload(v.representation);
      }
    }
    for (const part of fx.participations || []) {
      validateWithSchema(ParticipationSchema, part, `${name}.participation:${part.id}`);
    }
    for (const ia of fx.identityAssertions || []) {
      validateWithSchema(IdentityAssertionSchema, ia, `${name}.identity:${ia.id}`);
    }
    for (const sf of fx.surfacingItems || []) {
      validateWithSchema(SurfacingItemSchema, sf, `${name}.surfacing:${sf.id}`);
    }
    if (fx.boundaryContract) {
      validateWithSchema(BoundaryContractSchema, fx.boundaryContract, `${name}.boundary`);
    }
  }
});

test('Counterexample #1: table row reordering and column insertion preserve rowKey anchor resolution', () => {
  const oldVer = {
    id: 'v1',
    representationType: 'dataset',
    representation: {
      type: 'dataset',
      keyColumn: 'sector',
      columns: [{ name: 'sector', type: 'text' }, { name: 'va', type: 'number' }],
      rows: [
        ['农业', 200],
        ['制造业', 3020],
        ['服务业', 21450]
      ]
    }
  };
  const newVer = {
    id: 'v2',
    representationType: 'dataset',
    representation: {
      type: 'dataset',
      keyColumn: 'sector',
      columns: [{ name: 'sector', type: 'text' }, { name: 'region_note', type: 'text' }, { name: 'va', type: 'number' }],
      rows: [
        ['服务业', '全国', 21450],
        ['新能源', '新增', 500],
        ['制造业', '重排后仍命中', 3020],
        ['农业', '全国', 200]
      ]
    }
  };
  const cellAnchor = {
    presenceId: 't1',
    versionRef: { mode: 'head' },
    locator: { kind: 'table:cell', rowKey: '制造业', col: 'va' }
  };
  const drift = checkAnchorDrift(oldVer, newVer, cellAnchor);
  assert.equal(drift.status, 'position-shifted');
  assert.equal(drift.oldIndex, 1);
  assert.equal(drift.newIndex, 2);
  assert.equal(drift.value, 3020);

  // Prose quote anchor drift check
  const proseAnchor = {
    presenceId: 'd1',
    versionRef: { mode: 'exact', versionId: 'v1' },
    locator: { kind: 'prose:quote', quote: '净借入需要注明数据批次', quoteHash: computeQuoteHash('净借入需要注明数据批次') }
  };
  const docV1 = { id: 'v1', body: '结论指出净借入需要注明数据批次。' };
  const docV2 = { id: 'v2', body: '该结论已改为净贷出。' };
  assert.equal(resolveAnchor(docV1, proseAnchor).ok, true);
  assert.equal(resolveAnchor(docV2, proseAnchor).code, ErrorCodes.ANCHOR_DRIFTED);
});

test('Counterexample #2: caliber-prose-only revision differentiates downstream impact via participationMode', () => {
  const econ = loadFixture('us-economy');
  const map = new Map(econ.presences.map(p => [p.id, p]));

  const numImpact = computeFourTierImpact({
    sourcePresenceId: 'fx-us-va-table',
    changeType: 'numeric-data-change',
    participations: econ.participations,
    presencesById: map
  });
  assert.equal(numImpact.counts.recalculate, 1); // fx-us-study-acct
  assert.equal(numImpact.counts.review, 1); // fx-us-study-live
  assert.equal(numImpact.counts.unaffected, 2); // historical-snapshot + attentional-context
  assert.equal(numImpact.counts.unknown, 1); // fx-us-study-unknown

  const caliberImpact = computeFourTierImpact({
    sourcePresenceId: 'fx-us-va-table',
    changeType: 'caliber-prose-only-change',
    participations: econ.participations,
    presencesById: map
  });
  // On caliber-only revision (numbers unchanged): accounting-input shifts to review, not blind recalculate!
  assert.equal(caliberImpact.counts.recalculate, 0);
  assert.equal(caliberImpact.counts.review, 2);
  assert.equal(caliberImpact.counts.unaffected, 2);
  assert.equal(caliberImpact.counts.unknown, 1);
});

test('Counterexample #3: 1->3 split & merge-then-resplit retain complete bidirectional identity lineage', () => {
  const cc = loadFixture('concresco-self');
  const fromMonolith = resolveIdentityLineage(cc.identityAssertions, 'fx-cc-monolith');
  assert.ok(fromMonolith.descendants.includes('fx-cc-core'));
  assert.ok(fromMonolith.descendants.includes('fx-cc-store'));
  assert.ok(fromMonolith.descendants.includes('fx-cc-runtime'));
  assert.ok(fromMonolith.descendants.includes('fx-cc-merged-engine'));
  assert.ok(fromMonolith.descendants.includes('fx-cc-query-layer'));
  assert.equal(fromMonolith.contestedAssertions.length, 1);

  const fromResplit = resolveIdentityLineage(cc.identityAssertions, 'fx-cc-query-layer');
  assert.ok(fromResplit.ancestors.includes('fx-cc-merged-engine'));
  assert.ok(fromResplit.ancestors.includes('fx-cc-core'));
  assert.ok(fromResplit.ancestors.includes('fx-cc-store'));
  assert.ok(fromResplit.ancestors.includes('fx-cc-monolith'));
});

test('Counterexample #4: declarative operators block nonAdditive, stock+flow, and mismatched denominators', () => {
  const econ = loadFixture('us-economy');
  const ops = createDefaultOperatorRegistry();
  const va = econ.presences.find(p => p.id === 'fx-us-va-table').versions[1].representation;
  const cpi = econ.presences.find(p => p.id === 'fx-us-cpi-table').versions[0].representation;
  const debt = econ.presences.find(p => p.id === 'fx-us-debt-stock').versions[0].representation;
  const share = econ.presences.find(p => p.id === 'fx-us-share-nonadd').versions[0].representation;

  // nonAdditive sum blocked
  assert.throws(
    () => ops.execute('aggregate', { datasets: [share], column: 'share_pct', op: 'sum' }),
    err => err instanceof SemanticGuardError && err.code === ErrorCodes.NON_ADDITIVE_AGGREGATION
  );

  // stock + flow sum blocked
  assert.throws(
    () => ops.execute('aggregate', { datasets: [va, debt], column: 'manufacturing_va', op: 'sum' }),
    err => err instanceof SemanticGuardError && (err.code === ErrorCodes.NON_ADDITIVE_AGGREGATION || err.code === ErrorCodes.STOCK_FLOW_MISMATCH)
  );

  // Different denominators blocked
  const shareAlt = { ...share, nonAdditive: false, denominator: 'national_income' };
  const shareBase = { ...share, nonAdditive: false, denominator: 'state_income' };
  assert.throws(
    () => ops.execute('aggregate', { datasets: [shareBase, shareAlt], column: 'share_pct', op: 'sum' }),
    err => err instanceof SemanticGuardError && err.code === ErrorCodes.DENOMINATOR_MISMATCH
  );

  // Valid cross-table join + deflate succeeds and refuses double-deflation
  const deflated = ops.execute('deflate', {
    dataset: va,
    valueColumn: 'manufacturing_va',
    indexDataset: cpi,
    indexColumn: 'cpi',
    baseIndex: 100
  });
  assert.equal(deflated.priceBasis, 'real');
  assert.equal(deflated.rows.length, 3);
  const row2025 = deflated.rows.find(r => r.year === '2025');
  assert.equal(row2025.manufacturing_va_real, Number(((3020 / 106) * 100).toFixed(4)));
  assert.throws(
    () => ops.execute('deflate', { dataset: deflated, valueColumn: 'manufacturing_va_real', indexDataset: cpi, indexColumn: 'cpi' }),
    err => err instanceof SemanticGuardError && err.code === ErrorCodes.PRICE_BASIS_MISMATCH
  );

  // Piecewise threshold
  const banded = ops.execute('piecewise-threshold', {
    dataset: va,
    column: 'manufacturing_va',
    bands: [{ label: 'low', max: 2900 }, { label: 'mid', min: 2900, max: 3000 }, { label: 'high', min: 3000 }]
  });
  assert.equal(banded.rows.find(r => r.year === '2025').manufacturing_va_band, 'high');
});

test('Counterexample #5: untitled, spaceless, uncategorized raw text matures progressively without rewrite', () => {
  const spark = validateWithSchema(PresenceSchema, {
    id: 'raw-spark-001',
    versions: [{
      id: 'v1',
      parent: null,
      title: '',
      body: '刚才看报表觉得电费异常升高，先记一下。',
      at: '2026-12-25T10:00:00.000Z'
    }]
  });
  assert.equal(spark.maturity, 'spark');
  assert.equal(spark.versions[0].title, '');

  const matured = validateWithSchema(PresenceSchema, {
    ...spark,
    maturity: 'grounded',
    versions: [
      ...spark.versions,
      {
        id: 'v2',
        parent: 'v1',
        title: '夏季住宅电费峰值信号',
        body: '补齐州级均价表引用与假设',
        at: '2026-12-26T10:00:00.000Z',
        representationType: 'document'
      }
    ]
  });
  assert.equal(matured.versions.length, 2);
  assert.equal(matured.versions[0].title, '');
  assert.equal(matured.versions[1].parent, 'v1');
});

test('Premise-gated method template transfer (Fixture A -> Fixture C) quarantines violated economic outputs', () => {
  const econ = loadFixture('us-economy');
  const clinic = loadFixture('physical-process');
  const ops = createDefaultOperatorRegistry();
  const tpl = econ.presences.find(p => p.id === 'fx-method-bottleneck-balance').versions[0].representation;
  const mapping = clinic.transferMapping;

  const evalRes = ops.execute('evaluate-method-template', {
    template: tpl,
    portBindings: mapping.portBindings,
    premiseAssessments: mapping.premiseAssessments,
    computeFn: ports => ({
      net_backlog_delta: ports.inflow - ports.capacity,
      price_clearing_signal: 1.2
    })
  });
  assert.equal(evalRes.status, 'partially-quarantined');
  assert.deepEqual(evalRes.quarantinedOutputs, ['price_clearing_signal']);
  assert.equal(evalRes.outputs.net_backlog_delta.status, 'valid');
  assert.equal(evalRes.outputs.net_backlog_delta.value, 7);
  assert.equal(evalRes.outputs.price_clearing_signal.status, 'quarantined');
  assert.equal(evalRes.outputs.price_clearing_signal.value, null);
});

test('Counterexample #7: legacy bookmark routes map deterministically into /v4', () => {
  const r1 = mapLegacyRouteToV4('#read=47f02455-e761-4ab6-b7eb-ce7d10b17c61&atlas=0&ey=2025');
  assert.equal(r1.legacyMatched, true);
  assert.ok(r1.route.startsWith('/v4#'));
  assert.ok(r1.route.includes('scope=47f02455-e761-4ab6-b7eb-ce7d10b17c61'));
  assert.ok(r1.route.includes('lens=read'));

  const r2 = mapLegacyRouteToV4('#record=usa-20261220-kw-net');
  assert.equal(r2.legacyMatched, true);
  assert.ok(r2.route.includes('focus=usa-20261220-kw-net'));

  const r3 = mapLegacyRouteToV4('/studio.html');
  assert.equal(r3.legacyMatched, true);
  assert.ok(r3.route.startsWith('/v4#'));
});

test('WorkingContext schema & Correction-First surfacing ordering', () => {
  const ctx = validateWithSchema(WorkingContextSchema, {
    id: 'ctx-test',
    name: 'Test',
    mode: 'sandbox',
    activeLens: 'flow',
    pathStack: Array.from({ length: 20 }, (_, i) => ({ presenceId: `n-${i}`, label: `Layer ${i}` })),
    createdAt: '2026-12-25T00:00:00.000Z',
    updatedAt: '2026-12-25T00:00:00.000Z'
  });
  assert.equal(ctx.pathStack.length, 20);

  const cc = loadFixture('concresco-self');
  const queue = projectSurfacingLedger({
    scopeId: cc.scope.id,
    presences: cc.presences,
    participations: cc.participations,
    proposals: cc.proposals,
    surfacingItems: cc.surfacingItems
  });
  assert.ok(queue.length >= 3);
  assert.equal(queue[0].kind, 'correction');
  assert.equal(queue[0].obligation, 'blocking');
});
