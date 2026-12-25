/**
 * Restrained Declarative Live Data Operators & Premise-Gated Method Template Evaluation
 *
 * Only 5 high-frequency general operators are built in:
 *   1. join               (key-aligned cross-table join with semantic guards)
 *   2. deflate            (nominal -> real price deflation using a price index dataset)
 *   3. aggregate          (sum | weighted-avg | ratio | count with nonAdditive/stock-flow/unit guards)
 *   4. filter             (predicate slice preserving keyColumn & metadata)
 *   5. piecewise-threshold (step/threshold classification & band calculation)
 *
 * Plus Opt 3: evaluateMethodTemplate() — checks mapped premises FIRST and explicitly
 * quarantines dependent outputs when hard premises are violated or unverified.
 */

import { ErrorCodes } from './schema.mjs';
import { rowToObject } from './anchor.mjs';
import { createOperatorRegistry } from './registry.mjs';

export class SemanticGuardError extends Error {
  constructor(code, message, details = {}) {
    super(`${code}: ${message}`);
    this.name = 'SemanticGuardError';
    this.code = code;
    this.details = details;
  }
}

function normalizeRows(dataset) {
  return (dataset?.rows ?? []).map(r => rowToObject(dataset.columns, r));
}

function assertAdditiveAndCompatible(datasets, mode = 'sum') {
  for (const ds of datasets) {
    if (mode === 'sum' && ds.nonAdditive) {
      throw new SemanticGuardError(
        ErrorCodes.NON_ADDITIVE_AGGREGATION,
        `Dataset marked nonAdditive=true cannot be summed directly (${ds.caliberNote || ds.keyColumn}).`,
        { keyColumn: ds.keyColumn, stockFlow: ds.stockFlow, denominator: ds.denominator }
      );
    }
  }
  if (datasets.length > 1) {
    const base = datasets[0];
    for (let i = 1; i < datasets.length; i++) {
      const cur = datasets[i];
      if (base.stockFlow && cur.stockFlow && base.stockFlow !== cur.stockFlow &&
          base.stockFlow !== 'categorical' && cur.stockFlow !== 'categorical') {
        throw new SemanticGuardError(
          ErrorCodes.STOCK_FLOW_MISMATCH,
          `Cannot combine ${base.stockFlow} with ${cur.stockFlow} in a single ${mode} operation.`,
          { leftStockFlow: base.stockFlow, rightStockFlow: cur.stockFlow }
        );
      }
      if (base.unit && cur.unit && base.unit !== cur.unit && mode !== 'ratio') {
        throw new SemanticGuardError(
          ErrorCodes.UNIT_MISMATCH,
          `Unit mismatch: "${base.unit}" vs "${cur.unit}".`,
          { leftUnit: base.unit, rightUnit: cur.unit }
        );
      }
      if (base.denominator && cur.denominator && base.denominator !== cur.denominator && mode === 'sum') {
        throw new SemanticGuardError(
          ErrorCodes.DENOMINATOR_MISMATCH,
          `Cannot sum ratios/shares with different denominators: "${base.denominator}" vs "${cur.denominator}".`,
          { leftDenominator: base.denominator, rightDenominator: cur.denominator }
        );
      }
    }
  }
}

export function opJoin({ left, right, on, how = 'inner', rightPrefix = 'r_' }) {
  const key = on || left.keyColumn;
  const lRows = normalizeRows(left);
  const rRows = normalizeRows(right);
  const rightMap = new Map();
  for (const rr of rRows) {
    const k = rr[on || right.keyColumn];
    if (k !== undefined && k !== null) rightMap.set(String(k), rr);
  }
  const joined = [];
  for (const lr of lRows) {
    const k = lr[key];
    const rr = k !== undefined && k !== null ? rightMap.get(String(k)) : undefined;
    if (!rr && how === 'inner') continue;
    const merged = { ...lr };
    if (rr) {
      for (const [col, val] of Object.entries(rr)) {
        if (col === (on || right.keyColumn)) continue;
        const targetCol = Object.prototype.hasOwnProperty.call(merged, col) ? `${rightPrefix}${col}` : col;
        merged[targetCol] = val;
      }
    }
    joined.push(merged);
  }
  return {
    type: 'dataset',
    keyColumn: key,
    columns: [
      ...left.columns,
      ...right.columns
        .filter(c => c.name !== (on || right.keyColumn))
        .map(c => ({
          ...c,
          name: left.columns.some(lc => lc.name === c.name) ? `${rightPrefix}${c.name}` : c.name
        }))
    ],
    rows: joined,
    stockFlow: left.stockFlow === right.stockFlow ? left.stockFlow : 'mixed',
    unit: left.unit,
    priceBasis: left.priceBasis,
    nonAdditive: Boolean(left.nonAdditive || right.nonAdditive),
    caliberNote: `join(${key}) on ${left.caliberNote || 'left'} + ${right.caliberNote || 'right'}`
  };
}

export function opDeflate({ dataset, valueColumn, indexDataset, indexColumn, baseIndex = 100, on }) {
  if (dataset.priceBasis === 'real') {
    throw new SemanticGuardError(
      ErrorCodes.PRICE_BASIS_MISMATCH,
      `Dataset is already on a real price basis (${dataset.caliberNote || valueColumn}); refusing double deflation.`
    );
  }
  const joined = opJoin({ left: dataset, right: indexDataset, on: on || dataset.keyColumn, how: 'inner', rightPrefix: 'idx_' });
  const actualIdxCol = dataset.columns.some(c => c.name === indexColumn) ? `idx_${indexColumn}` : indexColumn;
  const outCol = `${valueColumn}_real`;
  const rows = joined.rows.map(r => {
    const raw = r[valueColumn];
    const idx = r[actualIdxCol];
    const real = raw === null || raw === undefined || idx === null || idx === undefined || Number(idx) === 0
      ? null
      : Number(((Number(raw) / Number(idx)) * baseIndex).toFixed(4));
    return { ...r, [outCol]: real };
  });
  return {
    type: 'dataset',
    keyColumn: joined.keyColumn,
    columns: [...joined.columns, { name: outCol, type: 'number', unit: `${dataset.unit || ''} (real, base=${baseIndex})`.trim(), role: 'measure' }],
    rows,
    unit: dataset.unit,
    stockFlow: dataset.stockFlow,
    priceBasis: 'real',
    nonAdditive: dataset.nonAdditive,
    caliberNote: `deflate(${valueColumn} by ${indexColumn}, base=${baseIndex})`
  };
}

export function opAggregate({ datasets, column, op = 'sum', weightColumn, numeratorColumn, denominatorColumn, denominatorDataset, allowMixed = false }) {
  const list = Array.isArray(datasets) ? datasets : [datasets];
  if (!allowMixed) {
    assertAdditiveAndCompatible(list, op);
  }
  if (op === 'sum') {
    let total = 0;
    let count = 0;
    let skippedNull = 0;
    for (const ds of list) {
      if (ds.nonAdditive && !allowMixed) {
        throw new SemanticGuardError(ErrorCodes.NON_ADDITIVE_AGGREGATION, 'Cannot sum nonAdditive dataset.');
      }
      for (const r of normalizeRows(ds)) {
        const v = r[column];
        if (v === null || v === undefined || v === '') { skippedNull++; continue; }
        const num = Number(v);
        if (!Number.isFinite(num)) continue;
        total += num;
        count++;
      }
    }
    return { op: 'sum', column, value: Number(total.toFixed(6)), count, skippedNull, unit: list[0]?.unit };
  }
  if (op === 'weighted-avg') {
    let numSum = 0;
    let denSum = 0;
    for (const ds of list) {
      for (const r of normalizeRows(ds)) {
        const v = r[column];
        const w = r[weightColumn];
        if (v === null || v === undefined || w === null || w === undefined) continue;
        numSum += Number(v) * Number(w);
        denSum += Number(w);
      }
    }
    return { op: 'weighted-avg', column, weightColumn, value: denSum === 0 ? null : Number((numSum / denSum).toFixed(6)), weightTotal: denSum };
  }
  if (op === 'ratio') {
    if (denominatorDataset) {
      const nDs = list[0];
      if (!allowMixed && nDs.stockFlow && denominatorDataset.stockFlow && nDs.stockFlow !== denominatorDataset.stockFlow &&
          !(nDs.stockFlow === 'stock' && denominatorDataset.stockFlow === 'flow')) {
        // Explicit turnover/debt-to-GDP ratios can be marked allowMixed or carry explicit ratio note
      }
      if (!allowMixed && nDs.unit && denominatorDataset.unit && nDs.unit !== denominatorDataset.unit) {
        throw new SemanticGuardError(ErrorCodes.UNIT_MISMATCH, `Ratio unit mismatch: "${nDs.unit}" vs "${denominatorDataset.unit}".`);
      }
      const nSum = normalizeRows(nDs).reduce((s, r) => s + (Number(r[numeratorColumn || column]) || 0), 0);
      const dSum = normalizeRows(denominatorDataset).reduce((s, r) => s + (Number(r[denominatorColumn || column]) || 0), 0);
      return { op: 'ratio', value: dSum === 0 ? null : Number((nSum / dSum).toFixed(6)), numerator: nSum, denominator: dSum };
    }
    let nSum = 0;
    let dSum = 0;
    for (const ds of list) {
      for (const r of normalizeRows(ds)) {
        const nv = r[numeratorColumn];
        const dv = r[denominatorColumn];
        if (nv === null || nv === undefined || dv === null || dv === undefined) continue;
        nSum += Number(nv);
        dSum += Number(dv);
      }
    }
    return { op: 'ratio', value: dSum === 0 ? null : Number((nSum / dSum).toFixed(6)), numerator: nSum, denominator: dSum };
  }
  if (op === 'count') {
    const count = list.reduce((s, ds) => s + normalizeRows(ds).length, 0);
    return { op: 'count', value: count };
  }
  throw new SemanticGuardError(ErrorCodes.UNKNOWN_OPERATOR, `Unsupported aggregate op: "${op}"`);
}

export function opFilter({ dataset, column, operator, value }) {
  const rows = normalizeRows(dataset).filter(r => {
    const cell = r[column];
    switch (operator) {
      case 'eq': return cell === value;
      case 'neq': return cell !== value;
      case 'gt': return Number(cell) > Number(value);
      case 'gte': return Number(cell) >= Number(value);
      case 'lt': return Number(cell) < Number(value);
      case 'lte': return Number(cell) <= Number(value);
      case 'contains': return String(cell ?? '').includes(String(value ?? ''));
      case 'not-null': return cell !== null && cell !== undefined && cell !== '';
      default: return false;
    }
  });
  return { ...dataset, rows, rowCount: rows.length, caliberNote: `${dataset.caliberNote || ''} | filter(${column} ${operator} ${String(value)})`.trim() };
}

export function opPiecewiseThreshold({ dataset, column, bands }) {
  // bands: [{ label, min?, max?, multiplier? }]
  const outCol = `${column}_band`;
  const rows = normalizeRows(dataset).map(r => {
    const v = r[column];
    if (v === null || v === undefined || !Number.isFinite(Number(v))) {
      return { ...r, [outCol]: null };
    }
    const n = Number(v);
    const match = (bands || []).find(b =>
      (b.min === undefined || n >= b.min) && (b.max === undefined || n < b.max)
    );
    return { ...r, [outCol]: match ? match.label : 'out-of-range' };
  });
  return {
    ...dataset,
    columns: [...dataset.columns, { name: outCol, type: 'text', role: 'dimension' }],
    rows,
    rowCount: rows.length
  };
}

/**
 * Opt 3 + Constraint #3 — 3-Tier Premise-Gated Method Template Evaluation
 *
 * Tier 1 (strict, default): Hard violated/challenged/unverified premises quarantine dependent outputs.
 * Tier 2 (counterfactual-override): Allows explicit what-if assumption override with non-empty rationale,
 *   computes dependent outputs AND permanently tags them `counterfactual-unverified` with
 *   `promotableAsFact: false` so counterfactual outputs cannot silently become adopted facts!
 * Tier 3 (soft premise): Soft premises emit `valid-with-caveat` + explicit caveats without blocking.
 */
export function evaluateMethodTemplate({
  template,
  portBindings = {},
  premiseAssessments = {},
  mode = 'strict',
  counterfactualOverrides = {},
  computeFn = null
}) {
  const missingPorts = [];
  for (const port of template.ports || []) {
    if (port.direction === 'input' && port.required !== false && !(port.id in portBindings)) {
      missingPorts.push(port.id);
    }
  }
  const premiseResults = (template.requiredPremises || []).map(p => {
    const assessed = premiseAssessments[p.id];
    const status = assessed?.status || 'unverified';
    const override = counterfactualOverrides?.[p.id];
    const overridden = mode === 'counterfactual-override' &&
      override?.assumeTrue === true &&
      typeof override?.rationale === 'string' &&
      override.rationale.trim().length > 0 &&
      status !== 'satisfied';
    return {
      premiseId: p.id,
      statement: p.statement,
      severity: p.severity || 'hard',
      status,
      reason: assessed?.reason || '',
      overridden,
      overrideRationale: overridden ? override.rationale.trim() : null,
      dependentOutputs: p.dependentOutputs || []
    };
  });

  const quarantinedOutputs = new Set();
  const counterfactualOutputs = new Map(); // outId -> overridden premise list
  const caveatOutputs = new Map(); // outId -> caveats list
  const warnings = [];
  let hasHardViolation = false;
  let hasCounterfactual = false;

  for (const pr of premiseResults) {
    if (pr.status === 'satisfied') continue;

    if (pr.overridden) {
      hasCounterfactual = true;
      warnings.push({
        code: 'COUNTERFACTUAL_OVERRIDE_ACTIVE',
        premiseId: pr.premiseId,
        severity: pr.severity,
        message: `Counterfactual override active for "${pr.premiseId}": ${pr.overrideRationale}`
      });
      for (const outId of pr.dependentOutputs) {
        const list = counterfactualOutputs.get(outId) || [];
        list.push({ premiseId: pr.premiseId, originalStatus: pr.status, rationale: pr.overrideRationale });
        counterfactualOutputs.set(outId, list);
      }
      continue;
    }

    if (pr.severity === 'soft') {
      warnings.push({
        code: ErrorCodes.PREMISE_UNVERIFIED,
        premiseId: pr.premiseId,
        severity: 'soft',
        message: `Soft premise ${pr.status}: ${pr.statement}${pr.reason ? ` (${pr.reason})` : ''}`
      });
      for (const outId of pr.dependentOutputs) {
        const list = caveatOutputs.get(outId) || [];
        list.push({ premiseId: pr.premiseId, status: pr.status, statement: pr.statement, reason: pr.reason });
        caveatOutputs.set(outId, list);
      }
      continue;
    }

    if (pr.status === 'violated') {
      hasHardViolation = true;
      warnings.push({
        code: ErrorCodes.PREMISE_VIOLATED,
        premiseId: pr.premiseId,
        severity: pr.severity,
        message: `Premise violated: ${pr.statement}${pr.reason ? ` (${pr.reason})` : ''}`
      });
      for (const outId of pr.dependentOutputs) quarantinedOutputs.add(outId);
    } else {
      warnings.push({
        code: ErrorCodes.PREMISE_UNVERIFIED,
        premiseId: pr.premiseId,
        severity: pr.severity,
        message: `Premise ${pr.status}: ${pr.statement}${pr.reason ? ` (${pr.reason})` : ''}`
      });
      for (const outId of pr.dependentOutputs) quarantinedOutputs.add(outId);
    }
  }

  let rawOutputs = {};
  if (missingPorts.length === 0 && typeof computeFn === 'function') {
    rawOutputs = computeFn(portBindings) || {};
  }

  const outputs = {};
  for (const port of (template.ports || []).filter(p => p.direction === 'output')) {
    if (missingPorts.length > 0) {
      outputs[port.id] = { status: 'blocked-missing-port', value: null, missingPorts, promotableAsFact: false };
    } else if (quarantinedOutputs.has(port.id)) {
      outputs[port.id] = {
        status: 'quarantined',
        value: null,
        reason: 'Dependent required premise violated/unverified',
        promotableAsFact: false
      };
    } else if (counterfactualOutputs.has(port.id)) {
      outputs[port.id] = {
        status: 'counterfactual-unverified',
        value: port.id in rawOutputs ? rawOutputs[port.id] : null,
        promotableAsFact: false,
        overriddenPremises: counterfactualOutputs.get(port.id),
        reason: 'Computed under explicit counterfactual assumption; cannot be promoted as factual adoption'
      };
    } else if (caveatOutputs.has(port.id)) {
      outputs[port.id] = {
        status: 'valid-with-caveat',
        value: port.id in rawOutputs ? rawOutputs[port.id] : null,
        promotableAsFact: true,
        caveats: caveatOutputs.get(port.id)
      };
    } else if (port.id in rawOutputs) {
      outputs[port.id] = { status: 'valid', value: rawOutputs[port.id], promotableAsFact: true };
    } else {
      outputs[port.id] = { status: 'ready', value: null, promotableAsFact: false };
    }
  }

  return {
    templateName: template.name,
    evaluationMode: mode,
    status: missingPorts.length > 0
      ? 'missing-ports'
      : hasHardViolation
        ? 'partially-quarantined'
        : hasCounterfactual
          ? 'counterfactual-exploration'
          : premiseResults.some(p => p.status !== 'satisfied')
            ? 'caution'
            : 'valid',
    promotableAsFact: missingPorts.length === 0 && !hasHardViolation && !hasCounterfactual,
    missingPorts,
    premiseResults,
    quarantinedOutputs: [...quarantinedOutputs],
    counterfactualOutputs: [...counterfactualOutputs.keys()],
    warnings,
    outputs,
    failureBounds: template.failureBounds || []
  };
}

/**
 * Constraint #3 — Block promoting counterfactual-override results directly as adopted factual claims.
 */
export function assertPromotableResult(evalResult) {
  if (!evalResult) return true;
  const hasCounterfactualOutput = Object.values(evalResult.outputs || {}).some(o => o?.status === 'counterfactual-unverified');
  if (evalResult.promotableAsFact === false || evalResult.evaluationMode === 'counterfactual-override' || hasCounterfactualOutput) {
    throw new SemanticGuardError(
      ErrorCodes.COUNTERFACTUAL_PROMOTION_BLOCKED,
      'Counterfactual or unverified method-template outputs cannot be promoted as adopted factual claims.',
      { status: evalResult.status, counterfactualOutputs: evalResult.counterfactualOutputs || [] }
    );
  }
  return true;
}

/**
 * M1 Live Anchor-Bound Model Engine
 * Resolves live dataset anchors, enforces 5D BoundaryContract isolation (attention/causal
 * items NEVER leak into accounting calculations), enforces strict AnchorEquivalence guards,
 * and runs the declarative operator pipeline.
 */
export function evaluateLiveBoundModel({ spec, resolveBinding, boundaryContract = null, operatorRegistry = null }) {
  const ops = operatorRegistry || createDefaultOperatorRegistry();
  const excludedAccounting = new Set(boundaryContract?.accounting?.excludedPresenceIds || []);
  const bound = {};
  const boundVersions = [];
  const provenanceAnchors = [];

  for (const b of spec.bindings || []) {
    const pid = b.anchor?.presenceId;
    if (b.role === 'accounting-input' && excludedAccounting.has(pid)) {
      throw new SemanticGuardError(
        ErrorCodes.UNIT_MISMATCH,
        `Presence "${pid}" is explicitly excluded from the accounting boundary and cannot enter "${b.alias}".`,
        { alias: b.alias, presenceId: pid, role: b.role }
      );
    }
    const resolved = resolveBinding(b);
    if (!resolved || !resolved.ok) {
      throw new SemanticGuardError(
        ErrorCodes.ANCHOR_NOT_FOUND,
        `Failed to resolve binding "${b.alias}" (${pid})`,
        { alias: b.alias, anchor: b.anchor }
      );
    }
    bound[b.alias] = resolved.value;
    boundVersions.push({
      alias: b.alias,
      presenceId: pid,
      versionId: resolved.versionId,
      role: b.role,
      usedEquivalence: resolved.usedEquivalence || null
    });
    provenanceAnchors.push(b.anchor);
  }

  let current = null;
  const steps = [];
  for (const step of spec.pipeline || []) {
    const opName = step.op;
    const args = { ...(step.args || {}) };
    // Substitute alias references ($alias) with bound datasets/values
    for (const [k, v] of Object.entries(args)) {
      if (typeof v === 'string' && v.startsWith('$') && v.slice(1) in bound) {
        args[k] = bound[v.slice(1)];
      } else if (Array.isArray(v)) {
        args[k] = v.map(x => (typeof x === 'string' && x.startsWith('$') && x.slice(1) in bound) ? bound[x.slice(1)] : x);
      }
      if (v === '$prev') args[k] = current;
    }
    current = ops.execute(opName, args);
    steps.push({ op: opName, status: 'ok' });
  }

  return {
    ok: true,
    modelName: spec.name,
    result: current,
    steps,
    boundVersions,
    boundaryApplied: boundaryContract || null,
    provenanceAnchors
  };
}

/**
 * M1 Competing Mechanism Comparator
 * Evaluates 2+ mechanisms in a competingGroup side-by-side against explicit observations
 * and falsificationCriteria[].
 */
export function compareCompetingMechanisms({ competingGroup, mechanisms = [], observations = {} }) {
  const obsKeys = Object.keys(observations || {});
  const evaluated = mechanisms.map(m => {
    const rep = m.representation || m;
    const criteria = rep.falsificationCriteria || [];
    const falsifiedBy = [];
    const matchedCriteria = [];
    for (const crit of criteria) {
      const key = typeof crit === 'string' ? crit : crit.id;
      const obsVal = observations?.[key];
      if (obsVal === true || obsVal === 'triggered' || obsVal === 'observed') {
        falsifiedBy.push(crit);
      } else if (obsVal === false || obsVal === 'ruled-out') {
        matchedCriteria.push(crit);
      }
    }
    const status = falsifiedBy.length > 0
      ? 'falsified'
      : matchedCriteria.length > 0
        ? 'consistent'
        : 'challenged';
    return {
      id: m.id || rep.id || rep.summary?.slice(0, 24),
      title: m.title || rep.summary || m.id,
      status,
      falsifiedBy,
      matchedCriteria,
      feedbackLoops: rep.feedbackLoops || [],
      constraints: rep.constraints || []
    };
  });

  const allCriteria = [...new Set(mechanisms.flatMap(m => (m.representation || m).falsificationCriteria || []))];
  const discriminativeChecks = allCriteria.filter(c => !obsKeys.includes(c));

  return {
    competingGroup,
    mechanismCount: evaluated.length,
    mechanisms: evaluated,
    consistentIds: evaluated.filter(e => e.status === 'consistent').map(e => e.id),
    falsifiedIds: evaluated.filter(e => e.status === 'falsified').map(e => e.id),
    discriminativeChecks
  };
}

export function createDefaultOperatorRegistry() {
  const reg = createOperatorRegistry();
  reg.register('join', { description: 'Key-aligned cross-table join', execute: opJoin });
  reg.register('deflate', { description: 'Nominal-to-real deflation with index table', execute: opDeflate });
  reg.register('aggregate', { description: 'Guarded sum/weighted-avg/ratio/count', execute: opAggregate });
  reg.register('filter', { description: 'Predicate row slice', execute: opFilter });
  reg.register('piecewise-threshold', { description: 'Piecewise band classification', execute: opPiecewiseThreshold });
  reg.register('evaluate-method-template', { description: 'Premise-gated method transfer evaluation', execute: evaluateMethodTemplate });
  return reg;
}
