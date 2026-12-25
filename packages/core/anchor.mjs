/**
 * Anchor Resolution & Drift Detection (Primitive 2)
 *
 * Ensures table:row / table:cell anchors stay pinned by stable rowKey across row
 * reordering and column insertion (Counterexample #1), and prose:quote anchors
 * detect quoteHash drift across edits.
 *
 * Pure module using Web-standard/Node-crypto SHA-256 via globalThis or node:crypto.
 */

import { createHash } from 'node:crypto';
import { ErrorCodes } from './schema.mjs';

export function sha256Hex(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

export function computeQuoteHash(quoteText) {
  const normalized = String(quoteText ?? '').replace(/\s+/g, ' ').trim();
  return sha256Hex(normalized).slice(0, 16);
}

/**
 * Normalize a dataset row (array or object) into an object keyed by column name.
 */
export function rowToObject(columns, row) {
  if (!row) return null;
  if (!Array.isArray(row)) return row;
  const obj = {};
  for (let i = 0; i < columns.length; i++) {
    obj[columns[i].name] = row[i];
  }
  return obj;
}

export function extractRowKey(dataset, row) {
  const keyCol = dataset.keyColumn;
  if (!Array.isArray(row)) return row[keyCol] !== undefined ? String(row[keyCol]) : undefined;
  const idx = dataset.columns.findIndex(c => c.name === keyCol);
  if (idx < 0) return undefined;
  return row[idx] !== undefined && row[idx] !== null ? String(row[idx]) : undefined;
}

/**
 * Resolve an anchor against a concrete PresenceVersion.
 * Optional rowFetcher(dataset, rowKey) allows chunked large-table lookup without loading all rows.
 */
export function resolveAnchor(version, anchor, rowFetcher = null) {
  if (!version) {
    return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: 'PresenceVersion missing' };
  }
  const loc = anchor?.locator || { kind: 'whole' };
  if (loc.kind === 'whole') {
    return { ok: true, kind: 'whole', versionId: version.id, value: version };
  }
  if (loc.kind === 'prose:quote') {
    const text = String(version.representation?.body ?? version.body ?? '');
    if (loc.quote) {
      const idx = text.indexOf(loc.quote);
      const computed = computeQuoteHash(loc.quote);
      if (idx >= 0) {
        return {
          ok: true,
          kind: 'prose:quote',
          versionId: version.id,
          value: loc.quote,
          start: idx,
          end: idx + loc.quote.length,
          quoteHash: computed,
          hashMatches: computed.startsWith(loc.quoteHash) || loc.quoteHash.startsWith(computed)
        };
      }
      // Fallback: check normalized substring
      const normText = text.replace(/\s+/g, ' ');
      const normQuote = loc.quote.replace(/\s+/g, ' ').trim();
      const normIdx = normText.indexOf(normQuote);
      if (normIdx >= 0) {
        return {
          ok: true,
          kind: 'prose:quote',
          versionId: version.id,
          value: normQuote,
          quoteHash: computed,
          normalizedMatch: true
        };
      }
      return { ok: false, code: ErrorCodes.ANCHOR_DRIFTED, reason: `Quote no longer found in version ${version.id}`, expectedHash: loc.quoteHash };
    }
    if (Number.isInteger(loc.start) && Number.isInteger(loc.end) && loc.end <= text.length) {
      const slice = text.slice(loc.start, loc.end);
      const computed = computeQuoteHash(slice);
      if (computed.startsWith(loc.quoteHash) || loc.quoteHash.startsWith(computed)) {
        return { ok: true, kind: 'prose:quote', versionId: version.id, value: slice, start: loc.start, end: loc.end, quoteHash: computed };
      }
      return { ok: false, code: ErrorCodes.ANCHOR_DRIFTED, reason: `Hash mismatch at [${loc.start}, ${loc.end}]`, expectedHash: loc.quoteHash, actualHash: computed };
    }
    return { ok: false, code: ErrorCodes.ANCHOR_DRIFTED, reason: 'prose:quote anchor lacks quote text or valid range for verification' };
  }
  if (loc.kind === 'table:row' || loc.kind === 'table:cell') {
    const ds = version.representation;
    if (!ds || ds.type !== 'dataset') {
      return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: `Version ${version.id} is not a dataset representation` };
    }
    let foundRow = null;
    let foundIndex = -1;
    if (Array.isArray(ds.rows)) {
      for (let i = 0; i < ds.rows.length; i++) {
        if (extractRowKey(ds, ds.rows[i]) === loc.rowKey) {
          foundRow = ds.rows[i];
          foundIndex = i;
          break;
        }
      }
    } else if (typeof rowFetcher === 'function') {
      const fetched = rowFetcher(ds, loc.rowKey);
      if (fetched) {
        foundRow = fetched.row ?? fetched;
        foundIndex = fetched.index ?? -1;
      }
    }
    if (!foundRow) {
      return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: `rowKey "${loc.rowKey}" not found in version ${version.id}` };
    }
    const rowObj = rowToObject(ds.columns, foundRow);
    if (loc.kind === 'table:row') {
      return { ok: true, kind: 'table:row', versionId: version.id, rowKey: loc.rowKey, rowIndex: foundIndex, value: rowObj };
    }
    if (!Object.prototype.hasOwnProperty.call(rowObj, loc.col)) {
      return { ok: false, code: ErrorCodes.ANCHOR_DRIFTED, reason: `Column "${loc.col}" missing on rowKey "${loc.rowKey}" in version ${version.id}` };
    }
    return {
      ok: true,
      kind: 'table:cell',
      versionId: version.id,
      rowKey: loc.rowKey,
      col: loc.col,
      rowIndex: foundIndex,
      value: rowObj[loc.col],
      row: rowObj
    };
  }
  if (loc.kind === 'table:slice') {
    const ds = version.representation;
    if (!ds || ds.type !== 'dataset') {
      return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: `Version ${version.id} is not a dataset representation` };
    }
    return { ok: true, kind: 'table:slice', versionId: version.id, query: loc.query, keyColumn: ds.keyColumn };
  }
  if (loc.kind === 'participation:edge' || loc.kind === 'participation:participant') {
    return { ok: true, kind: loc.kind, participationId: loc.participationId, role: loc.role ?? null };
  }
  if (loc.kind === 'spatiotemporal') {
    return { ok: true, kind: 'spatiotemporal', spec: loc.spec };
  }
  return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: `Unsupported locator kind ${loc.kind}` };
}

/**
 * Compare an anchor across an old and new PresenceVersion.
 * Returns { status: 'stable' | 'value-changed' | 'position-shifted' | 'drifted' | 'missing', ... }
 */
export function checkAnchorDrift(oldVersion, newVersion, anchor, rowFetcher = null) {
  const before = resolveAnchor(oldVersion, anchor, rowFetcher);
  const after = resolveAnchor(newVersion, anchor, rowFetcher);
  if (!before.ok && !after.ok) return { status: 'missing', before, after };
  if (before.ok && !after.ok) return { status: after.code === ErrorCodes.ANCHOR_DRIFTED ? 'drifted' : 'missing', before, after };
  if (!before.ok && after.ok) return { status: 'reappeared', before, after };

  if (anchor.locator.kind === 'table:row' || anchor.locator.kind === 'table:cell') {
    const valChanged = JSON.stringify(before.value) !== JSON.stringify(after.value);
    const shifted = before.rowIndex !== after.rowIndex;
    if (valChanged) return { status: 'value-changed', shifted, oldIndex: before.rowIndex, newIndex: after.rowIndex, before: before.value, after: after.value };
    if (shifted) return { status: 'position-shifted', shifted: true, oldIndex: before.rowIndex, newIndex: after.rowIndex, value: after.value };
    return { status: 'stable', shifted: false, value: after.value };
  }
  if (anchor.locator.kind === 'prose:quote') {
    const same = before.quoteHash === after.quoteHash;
    return { status: same ? 'stable' : 'drifted', before: before.value, after: after.value };
  }
  return { status: 'stable', before: before.value, after: after.value };
}

/**
 * Constraint #4 — Strict AnchorEquivalence Guard
 * Conceptual or contested equivalences may be traversed for reading/inquiry lineage,
 * but are MACHINE-BLOCKED from feeding numeric accounting computations!
 */
export function resolveAnchorWithEquivalence({
  anchor,
  versionLookup,
  equivalences = [],
  equivalenceId = null,
  purpose = 'read',
  rowFetcher = null
}) {
  const getVer = a => (typeof versionLookup === 'function' ? versionLookup(a) : versionLookup?.[a.presenceId]);
  const directVer = getVer(anchor);
  const directRes = resolveAnchor(directVer, anchor, rowFetcher);

  // If no equivalence is specified or direct resolution succeeds without needing equivalence mapping
  if (!equivalenceId) {
    if (directRes.ok) return { ...directRes, usedEquivalence: null };
    // Try finding an equivalence targeting/sourcing this presence
    const matched = equivalences.find(eq =>
      eq.sourceAnchor?.presenceId === anchor.presenceId || eq.targetAnchor?.presenceId === anchor.presenceId
    );
    if (!matched) return { ...directRes, usedEquivalence: null };
    equivalenceId = matched.id;
  }

  const eq = equivalences.find(e => e.id === equivalenceId);
  if (!eq) {
    return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: `AnchorEquivalence "${equivalenceId}" not found` };
  }

  const isNumericPurpose = purpose === 'accounting-compute' || purpose === 'numeric-compute';
  if (isNumericPurpose) {
    if (eq.semanticPreservation === 'conceptual' || eq.semanticPreservation === 'contested') {
      const err = new Error(
        `${ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED}: Equivalence "${eq.id}" has semanticPreservation="${eq.semanticPreservation}" and cannot feed numeric accounting computation.`
      );
      err.code = ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED;
      err.details = { equivalenceId: eq.id, semanticPreservation: eq.semanticPreservation, basis: eq.basis };
      throw err;
    }
    if (eq.semanticPreservation === 'unit-converted' && !(Number.isFinite(eq.conversionFactor) && eq.conversionFactor > 0)) {
      const err = new Error(
        `${ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED}: unit-converted equivalence "${eq.id}" requires a positive numeric conversionFactor.`
      );
      err.code = ErrorCodes.PSEUDO_EQUIVALENCE_BLOCKED;
      err.details = { equivalenceId: eq.id, semanticPreservation: eq.semanticPreservation };
      throw err;
    }
  }

  const hopAnchor = eq.sourceAnchor.presenceId === anchor.presenceId ? eq.targetAnchor : eq.sourceAnchor;
  const hopVer = getVer(hopAnchor);
  const hopRes = resolveAnchor(hopVer, hopAnchor, rowFetcher);
  return {
    ...hopRes,
    usedEquivalence: {
      id: eq.id,
      equivalenceKind: eq.equivalenceKind,
      semanticPreservation: eq.semanticPreservation,
      conversionFactor: eq.conversionFactor ?? null,
      basis: eq.basis
    }
  };
}

/**
 * Constraint #2 — Lazy Reification Anchor Continuity
 * Ensures participation:edge / participation:participant anchors remain valid and continuous
 * BOTH before and after a relation lazily materializes into a full Presence.
 */
export function resolveParticipationAnchor({ anchor, participationsById, presencesById = null }) {
  const loc = anchor?.locator;
  if (!loc || (loc.kind !== 'participation:edge' && loc.kind !== 'participation:participant')) {
    return { ok: false, code: ErrorCodes.ANCHOR_NOT_FOUND, reason: 'Anchor is not a participation locator' };
  }
  const part = participationsById instanceof Map
    ? participationsById.get(loc.participationId)
    : participationsById?.[loc.participationId];
  if (!part) {
    return { ok: false, code: ErrorCodes.PARTICIPATION_NOT_FOUND, reason: `Participation "${loc.participationId}" not found` };
  }
  let reifiedPresence = null;
  if (part.reifiedPresenceId && presencesById) {
    reifiedPresence = presencesById instanceof Map
      ? presencesById.get(part.reifiedPresenceId) || null
      : presencesById?.[part.reifiedPresenceId] || null;
  }
  return {
    ok: true,
    kind: loc.kind,
    participationId: part.id,
    participation: part,
    reified: Boolean(part.reifiedPresenceId),
    reifiedPresenceId: part.reifiedPresenceId || null,
    reifiedPresence,
    continuousAnchor: true
  };
}

