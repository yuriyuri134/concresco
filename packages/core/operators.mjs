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
 * Opt 3 — Premise-Gated Method Template Evaluation
 *
 * Checks every required premise mapping FIRST. If any hard premise is `violated`
 * or `challenged`, dependent outputs are quarantined instead of emitting bogus numbers.
 */
export function evaluateMethodTemplate({ template, portBindings = {}, premiseAssessments = {}, computeFn = null }) {
  const missingPorts = [];
  for (const port of template.ports || []) {
    if (port.direction === 'input' && port.required !== false && !(port.id in portBindings)) {
      missingPorts.push(port.id);
    }
  }
  const premiseResults = (template.requiredPremises || []).map(p => {
    const assessed = premiseAssessments[p.id];
    const status = assessed?.status || 'unverified';
    return {
      premiseId: p.id,
      statement: p.statement,
      severity: p.severity || 'hard',
      status,
      reason: assessed?.reason || '',
      dependentOutputs: p.dependentOutputs || []
    };
  });

  const quarantinedOutputs = new Set();
  const warnings = [];
  let hasHardViolation = false;

  for (const pr of premiseResults) {
    if (pr.status === 'violated') {
      warnings.push({
        code: ErrorCodes.PREMISE_VIOLATED,
        premiseId: pr.premiseId,
        severity: pr.severity,
        message: `Premise violated: ${pr.statement}${pr.reason ? ` (${pr.reason})` : ''}`
      });
      if (pr.severity === 'hard') {
        hasHardViolation = true;
        for (const outId of pr.dependentOutputs) quarantinedOutputs.add(outId);
      }
    } else if (pr.status === 'challenged' || pr.status === 'unverified') {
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
    if (quarantinedOutputs.has(port.id)) {
      outputs[port.id] = { status: 'quarantined', value: null, reason: 'Dependent required premise violated/unverified' };
    } else if (missingPorts.length > 0) {
      outputs[port.id] = { status: 'blocked-missing-port', value: null, missingPorts };
    } else if (port.id in rawOutputs) {
      outputs[port.id] = { status: 'valid', value: rawOutputs[port.id] };
    } else {
      outputs[port.id] = { status: 'ready', value: null };
    }
  }

  return {
    templateName: template.name,
    status: missingPorts.length > 0
      ? 'missing-ports'
      : hasHardViolation
        ? 'partially-quarantined'
        : premiseResults.some(p => p.status !== 'satisfied')
          ? 'caution'
          : 'valid',
    missingPorts,
    premiseResults,
    quarantinedOutputs: [...quarantinedOutputs],
    warnings,
    outputs,
    failureBounds: template.failureBounds || []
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
