/**
 * Unified Concresco v4 Dual-Layer Store (M1 Complete 5-Primitive Read/Write Engine)
 *
 * Authoritative Layer: immutable CAS (v4-artifacts, v4-row-chunks, v4-revisions, v4-transitions)
 * Index Layer:         reconstructable SQLite + FTS5 + indexed surfacing_queue (<5ms reads)
 *
 * Implements M1 atomic transactions:
 *   - createPresence / revisePresence (append-only immutable history)
 *   - patchDatasetRows (Constraint #6: incremental chunk CoW reusing untouched SHA-256 digests)
 *   - promoteAnchor + addAnchorEquivalence (Constraint #4)
 *   - createParticipation + reifyParticipation (Constraint #2: lazy reification preserving anchors)
 *   - addIdentityAssertion (bidirectional split/merge/same-as/contested)
 *   - saveWorkingContext + promoteWorkingContextToProposal (Constraint #1 & #3)
 *   - createProposal + decideProposal (human-only AI 403 block + full v3/v4 atomic bundle materialization, Constraint #8)
 *   - updateSurfacingStatus (human adjudicator separation)
 */

import { randomUUID } from 'node:crypto';
import { openCasStore, INITIAL_V4_REVISION } from './cas.mjs';
import { openSqliteIndex } from './sqlite-index.mjs';
import {
  ErrorCodes,
  PresenceSchema,
  ParticipationSchema,
  IdentityAssertionSchema,
  AnchorEquivalenceSchema,
  ProposalSchema,
  SurfacingItemSchema,
  validateWithSchema,
  assertPromotableResult
} from '../core/index.mjs';

function makeError(status, code, message, details = null) {
  const err = new Error(`${code}: ${message}`);
  err.status = status;
  err.code = code;
  if (details) err.details = details;
  return err;
}

function assertHumanAdoptActor(actor, action = 'adopt') {
  if (!actor || actor.role === 'ai' || !Array.isArray(actor.scopes) || !actor.scopes.includes('adopt')) {
    throw makeError(
      403,
      ErrorCodes.AI_AUTO_ADOPT_FORBIDDEN,
      `AI or unauthorized actor cannot ${action}; human adjudicator with "adopt" scope is required.`,
      { actorId: actor?.id || 'unknown', role: actor?.role || 'unknown' }
    );
  }
}

export async function openV4Store(directory, { autoRebuild = true } = {}) {
  const cas = await openCasStore(directory);
  const index = openSqliteIndex(cas.root);

  const head = await cas.currentRevision();
  const indexed = index.getIndexedRevision();
  let schemaCurrent = index.hasSchema();
  if (schemaCurrent) {
    try {
      // Ensure M1 surfacing_queue table exists (auto-upgrades M0 index deterministically)
      index.getSurfacingCounts();
    } catch {
      schemaCurrent = false;
    }
  }
  if (autoRebuild && (indexed !== head || !schemaCurrent)) {
    await index.rebuildFromCas(cas, head);
  }

  async function loadPresenceFromCas(presenceId) {
    const rev = await cas.currentRevision();
    const manifest = await cas.readManifest(rev);
    const ref = (manifest.groups?.presences || []).find(r => r.id === presenceId);
    if (!ref) return null;
    return cas.readArtifact(ref.digest);
  }

  async function loadParticipationFromCas(participationId) {
    const rev = await cas.currentRevision();
    const manifest = await cas.readManifest(rev);
    const ref = (manifest.groups?.participations || []).find(r => r.id === participationId);
    if (!ref) return null;
    return cas.readArtifact(ref.digest);
  }

  async function loadScopeFromCas(scopeId) {
    const rev = await cas.currentRevision();
    const manifest = await cas.readManifest(rev);
    const ref = (manifest.groups?.scopes || []).find(r => r.id === scopeId);
    if (!ref) return null;
    return cas.readArtifact(ref.digest);
  }

  async function saveWorkingContext(ctx) {
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'workingContexts', [ctx], { type: 'save-working-context', id: ctx.id });
    index.upsertWorkingContext(ctx);
    index.setIndexedRevision(revision);
    return { revision, context: ctx };
  }

  async function capturePresence(presence) {
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'presences', [presence], { type: 'capture-presence', id: presence.id });
    const saved = await loadPresenceFromCas(presence.id);
    index.upsertPresence(saved);
    index.setIndexedRevision(revision);
    return { revision, presence: saved };
  }

  async function createPresence(input = {}) {
    const now = new Date().toISOString();
    const id = input.id || `p-${randomUUID().slice(0, 8)}`;
    const existing = await loadPresenceFromCas(id);
    if (existing) throw makeError(409, ErrorCodes.REVISION_CONFLICT, `Presence "${id}" already exists`);
    const versionId = input.versionId || `${id}-v1`;
    const rep = input.representation || { type: 'document', body: String(input.body || ''), format: 'plain' };
    const presence = validateWithSchema(PresenceSchema, {
      id,
      ...(input.legacyKind ? { legacyKind: input.legacyKind } : {}),
      maturity: input.maturity || (input.representation?.type === 'method-template' ? 'method'
        : input.representation?.type === 'dataset' ? 'structured'
          : input.representation?.type === 'model' ? 'operational'
            : input.originAnchor ? 'observation' : 'spark'),
      ...(input.originAnchor ? { originAnchor: input.originAnchor } : {}),
      createdAt: input.at || now,
      versions: [{
        id: versionId,
        parent: null,
        title: typeof input.title === 'string' ? input.title : '',
        body: String(input.body || ''),
        author: input.author || 'local-researcher',
        at: input.at || now,
        ...(input.note !== undefined ? { note: input.note } : {}),
        representationType: input.representationType || rep.type || 'document',
        representation: rep,
        ...(input.validTime ? { validTime: input.validTime } : {}),
        ...(input.releaseVintage ? { releaseVintage: input.releaseVintage } : {}),
        ...(input.epistemic ? { epistemic: input.epistemic } : {}),
        changeKind: input.changeKind || (input.originAnchor ? 'promotion' : 'initial')
      }],
      identityAssertionIds: []
    }, 'Presence');

    const base = await cas.currentRevision();
    const patch = { presences: [presence] };
    if (input.scopeId) {
      const sc = await loadScopeFromCas(input.scopeId);
      if (!sc) throw makeError(404, 'not_found', `Scope "${input.scopeId}" not found`);
      patch.scopes = [{
        ...sc,
        pointers: [...(sc.pointers || []), { presenceId: id, versionId, adoptedAt: now, adoptedBy: input.author || 'local' }]
      }];
    }
    const { revision } = await cas.commitMultiGroup(base, patch, { type: 'create-presence', id });
    const saved = await loadPresenceFromCas(id);
    index.upsertPresence(saved);
    const savedVer = saved.versions[saved.versions.length - 1];
    if (savedVer?.representation?.type === 'dataset') {
      const loadedChunks = [];
      for (const ch of savedVer.representation.rowChunks || []) {
        const loaded = await cas.readRowChunk(ch.digest);
        loadedChunks.push({ digest: ch.digest, rows: loaded.rows });
      }
      index.indexDatasetRowsForVersion(id, versionId, savedVer.representation, loadedChunks);
    }
    if (patch.scopes) index.syncScope(patch.scopes[0]);
    index.setIndexedRevision(revision);
    return { revision, presence: saved, versionId };
  }

  async function revisePresence(presenceId, input = {}) {
    const existing = await loadPresenceFromCas(presenceId);
    if (!existing) throw makeError(404, 'not_found', `Presence "${presenceId}" not found`);
    const parentId = input.parentVersionId || existing.versions[existing.versions.length - 1].id;
    const parentVer = existing.versions.find(v => v.id === parentId);
    if (!parentVer) {
      throw makeError(409, ErrorCodes.IMMUTABLE_HISTORY, `Parent version "${parentId}" not found on "${presenceId}"`);
    }
    const now = new Date().toISOString();
    const nextVersionId = input.versionId || `${presenceId}-v${existing.versions.length + 1}-${randomUUID().slice(0, 6)}`;
    if (existing.versions.some(v => v.id === nextVersionId)) {
      throw makeError(422, ErrorCodes.IMMUTABLE_HISTORY, `Version "${nextVersionId}" already exists; history is immutable`);
    }
    const rep = input.representation ?? parentVer.representation;
    const nextVer = {
      id: nextVersionId,
      parent: parentId,
      title: input.title !== undefined ? input.title : parentVer.title,
      body: input.body !== undefined ? input.body : parentVer.body,
      author: input.author || 'local-researcher',
      at: input.at || now,
      ...(input.note !== undefined ? { note: input.note } : {}),
      representationType: input.representationType || rep?.type || parentVer.representationType,
      representation: rep,
      ...(input.validTime ?? parentVer.validTime ? { validTime: input.validTime ?? parentVer.validTime } : {}),
      ...(input.releaseVintage ?? parentVer.releaseVintage ? { releaseVintage: input.releaseVintage ?? parentVer.releaseVintage } : {}),
      ...(input.epistemic ?? parentVer.epistemic ? { epistemic: input.epistemic ?? parentVer.epistemic } : {}),
      changeKind: input.changeKind || 'structure-change'
    };
    const updated = validateWithSchema(PresenceSchema, {
      ...existing,
      ...(input.maturity ? { maturity: input.maturity } : {}),
      versions: [...existing.versions, nextVer]
    }, 'Presence');

    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'presences', [updated], { type: 'revise-presence', presenceId, versionId: nextVersionId });
    const saved = await loadPresenceFromCas(presenceId);
    index.upsertPresence(saved);
    const savedVer = saved.versions[saved.versions.length - 1];
    if (savedVer?.representation?.type === 'dataset') {
      const loadedChunks = [];
      for (const ch of savedVer.representation.rowChunks || []) {
        const loaded = await cas.readRowChunk(ch.digest);
        loadedChunks.push({ digest: ch.digest, rows: loaded.rows });
      }
      index.indexDatasetRowsForVersion(presenceId, savedVer.id, savedVer.representation, loadedChunks);
    }
    index.refreshSurfacingQueue();
    index.setIndexedRevision(revision);
    return { revision, presence: saved, version: savedVer };
  }

  /**
   * M1 Constraint #6 — Incremental Copy-on-Write patch for chunked large datasets.
   * Reuses untouched chunk SHA-256 digests verbatim and updates SQLite in O(touched).
   */
  async function patchDatasetRows(presenceId, baseVersionId, mutations = {}) {
    const existing = await loadPresenceFromCas(presenceId);
    if (!existing) throw makeError(404, 'not_found', `Presence "${presenceId}" not found`);
    const baseVer = existing.versions.find(v => v.id === baseVersionId) || existing.versions[existing.versions.length - 1];
    if (!baseVer || baseVer.representation?.type !== 'dataset') {
      throw makeError(422, ErrorCodes.SCHEMA_VALIDATION, `Version "${baseVersionId}" is not a dataset`);
    }
    const baseRep = baseVer.representation;
    if (!Array.isArray(baseRep.rowChunks) || baseRep.rowChunks.length === 0) {
      throw makeError(422, ErrorCodes.SCHEMA_VALIDATION, 'patchDatasetRows requires a chunked dataset (rowChunks)');
    }

    const patchRes = await cas.patchDatasetChunks(baseRep, {
      upsertRows: mutations.upsertRows || [],
      deleteRowKeys: mutations.deleteRowKeys || [],
      caliberNote: mutations.caliberNote,
      releaseVintage: mutations.releaseVintage,
      validPeriod: mutations.validPeriod
    });

    const now = new Date().toISOString();
    const newVersionId = mutations.newVersionId || `${presenceId}-v${existing.versions.length + 1}-${randomUUID().slice(0, 6)}`;
    const nextVer = {
      ...baseVer,
      id: newVersionId,
      parent: baseVer.id,
      title: mutations.title ?? baseVer.title,
      author: mutations.author || 'local-researcher',
      at: now,
      changeKind: (mutations.upsertRows?.length || mutations.deleteRowKeys?.length) ? 'numeric-data-change' : 'caliber-prose-only-change',
      representation: patchRes.nextRepresentation
    };
    const updated = {
      ...existing,
      versions: [...existing.versions, nextVer]
    };

    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'presences', [updated], {
      type: 'patch-dataset-rows',
      presenceId,
      baseVersionId: baseVer.id,
      newVersionId,
      touchedChunks: patchRes.touchedChunks,
      reusedChunks: patchRes.reusedChunks
    });
    index.upsertPresence(updated);
    index.syncDatasetRowPatch(presenceId, baseVer.id, newVersionId, patchRes.nextRepresentation, patchRes.rowChanges, patchRes.rewrittenChunks);
    index.setIndexedRevision(revision);
    return {
      revision,
      presenceId,
      baseVersionId: baseVer.id,
      newVersionId,
      rowCount: patchRes.nextRepresentation.rowCount,
      touchedChunks: patchRes.touchedChunks,
      reusedChunks: patchRes.reusedChunks,
      totalChunks: patchRes.totalChunks,
      rowChanges: patchRes.rowChanges.length
    };
  }

  async function addAnchorEquivalence(input = {}) {
    const now = new Date().toISOString();
    const ae = validateWithSchema(AnchorEquivalenceSchema, {
      ...input,
      id: input.id || `eq-${randomUUID().slice(0, 8)}`,
      recordedAt: input.recordedAt || now
    }, 'AnchorEquivalence');
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'anchorEquivalences', [ae], { type: 'add-anchor-equivalence', id: ae.id });
    index.syncAnchorEquivalence(ae);
    index.setIndexedRevision(revision);
    return { revision, equivalence: ae };
  }

  async function promoteAnchor({
    sourceAnchor,
    title = '',
    body = '',
    author = 'local-researcher',
    equivalenceKind = 'promoted-from',
    semanticPreservation = 'exact-numeric',
    conversionFactor = undefined,
    basis = ''
  }) {
    const now = new Date().toISOString();
    const id = `prom-${randomUUID().slice(0, 8)}`;
    const versionId = `${id}-v1`;
    const presence = validateWithSchema(PresenceSchema, {
      id,
      maturity: 'observation',
      originAnchor: sourceAnchor,
      createdAt: now,
      versions: [{
        id: versionId,
        parent: null,
        title,
        body,
        author,
        at: now,
        representationType: 'document',
        representation: { type: 'document', body, format: 'plain' },
        changeKind: 'promotion'
      }],
      identityAssertionIds: []
    }, 'Presence');
    const eq = validateWithSchema(AnchorEquivalenceSchema, {
      id: `eq-${randomUUID().slice(0, 8)}`,
      sourceAnchor,
      targetAnchor: { presenceId: id, versionRef: { mode: 'exact', versionId }, locator: { kind: 'whole' } },
      equivalenceKind,
      semanticPreservation,
      ...(conversionFactor !== undefined ? { conversionFactor } : {}),
      basis: basis || 'Promoted anchor preserving originAnchor',
      recordedAt: now
    }, 'AnchorEquivalence');

    const base = await cas.currentRevision();
    const { revision } = await cas.commitMultiGroup(base, {
      presences: [presence],
      anchorEquivalences: [eq]
    }, { type: 'promote-anchor', id });
    index.upsertPresence(presence);
    index.syncAnchorEquivalence(eq);
    index.setIndexedRevision(revision);
    return { revision, presence, equivalence: eq };
  }

  async function createParticipation(input = {}) {
    const now = new Date().toISOString();
    const from = input.from || input.participants?.[0]?.anchor?.presenceId;
    const to = input.to || input.participants?.[1]?.anchor?.presenceId;
    const participants = input.participants || [
      { anchor: { presenceId: from, versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'source' },
      { anchor: { presenceId: to, versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'target' }
    ];
    const part = validateWithSchema(ParticipationSchema, {
      ...input,
      id: input.id || `part-${randomUUID().slice(0, 8)}`,
      participants,
      from,
      to,
      relationType: input.relationType || input.type || 'related',
      recordedAt: input.recordedAt || now
    }, 'Participation');
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'participations', [part], { type: 'create-participation', id: part.id });
    index.syncParticipation(part);
    index.refreshSurfacingQueue();
    index.setIndexedRevision(revision);
    return { revision, participation: part };
  }

  /**
   * M1 Constraint #2 — Lazy Reification of Participation
   * Materializes a full Presence for an existing Participation edge WITHOUT changing
   * participation.id or breaking any pre-existing participation:edge anchor!
   */
  async function reifyParticipation(participationId, { title = '', body = '', author = 'local-researcher', representation = null } = {}) {
    const part = await loadParticipationFromCas(participationId);
    if (!part) throw makeError(404, ErrorCodes.PARTICIPATION_NOT_FOUND, `Participation "${participationId}" not found`);
    if (part.reifiedPresenceId) {
      const existing = await loadPresenceFromCas(part.reifiedPresenceId);
      return { revision: await cas.currentRevision(), participation: part, presence: existing, alreadyReified: true };
    }
    const now = new Date().toISOString();
    const hostPid = part.from || part.participants?.[0]?.anchor?.presenceId || participationId;
    const pid = `edge-pres-${randomUUID().slice(0, 8)}`;
    const vid = `${pid}-v1`;
    const rep = representation || { type: 'document', body, format: 'plain' };
    const presence = validateWithSchema(PresenceSchema, {
      id: pid,
      maturity: 'grounded',
      originAnchor: {
        presenceId: hostPid,
        versionRef: { mode: 'head' },
        locator: { kind: 'participation:edge', participationId }
      },
      createdAt: now,
      versions: [{
        id: vid,
        parent: null,
        title: title || `关系：${part.relationType}`,
        body,
        author,
        at: now,
        representationType: rep.type || 'document',
        representation: rep,
        changeKind: 'promotion'
      }],
      identityAssertionIds: []
    }, 'Presence');
    const updatedPart = { ...part, reifiedPresenceId: pid };
    const base = await cas.currentRevision();
    const { revision } = await cas.commitMultiGroup(base, {
      presences: [presence],
      participations: [updatedPart]
    }, { type: 'reify-participation', participationId, presenceId: pid });
    index.upsertPresence(presence);
    index.syncParticipation(updatedPart);
    index.setIndexedRevision(revision);
    return { revision, participation: updatedPart, presence, alreadyReified: false };
  }

  async function addIdentityAssertion(input = {}) {
    const now = new Date().toISOString();
    const ia = validateWithSchema(IdentityAssertionSchema, {
      ...input,
      id: input.id || `ia-${randomUUID().slice(0, 8)}`,
      recordedAt: input.recordedAt || now
    }, 'IdentityAssertion');
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'identityAssertions', [ia], { type: 'add-identity-assertion', id: ia.id });
    index.syncIdentityAssertion(ia);
    index.setIndexedRevision(revision);
    return { revision, assertion: ia };
  }

  async function createProposal(input = {}) {
    const now = new Date().toISOString();
    const id = input.id || `prop-${randomUUID().slice(0, 8)}`;
    const prop = validateWithSchema(ProposalSchema, {
      ...input,
      id,
      status: 'open',
      at: input.at || now,
      kind: input.kind || (input.bundle ? 'bundle' : 'single')
    }, 'Proposal');
    const evt = {
      id: `evt-${randomUUID().slice(0, 8)}`,
      at: now,
      scopeId: prop.scopeId || null,
      author: prop.author || 'contributor',
      text: `提交提案「${prop.title || prop.id}」（${prop.kind}）`
    };
    const base = await cas.currentRevision();
    const { revision } = await cas.commitMultiGroup(base, {
      proposals: [prop],
      events: [evt]
    }, { type: 'create-proposal', id });
    index.syncProposal(prop);
    index.syncEvent(evt);
    index.refreshSurfacingQueue();
    index.setIndexedRevision(revision);
    return { revision, proposal: prop };
  }

  /**
   * M1 Constraint #1 & #3 — Promote WorkingContext -> Proposal (NEVER auto-adopts!)
   * Blocks counterfactual-override outputs from being promoted as factual adoption.
   */
  async function promoteWorkingContextToProposal({
    contextId,
    targetScopeId,
    title,
    reason,
    changes = null,
    evaluationResults = [],
    actor
  }) {
    for (const evalRes of evaluationResults) {
      assertPromotableResult(evalRes);
    }
    const ctx = index.getWorkingContext(contextId);
    if (!ctx) throw makeError(404, 'not_found', `WorkingContext "${contextId}" not found`);
    const scopeId = targetScopeId || ctx.scopeId;
    if (!scopeId) throw makeError(422, ErrorCodes.SCHEMA_VALIDATION, 'targetScopeId is required');
    const scope = await loadScopeFromCas(scopeId);
    if (!scope) throw makeError(404, 'not_found', `Target AdoptionScope "${scopeId}" not found`);

    return createProposal({
      scopeId,
      itemId: changes?.itemId || ctx.focusAnchor?.presenceId,
      kind: changes?.bundle ? 'bundle' : 'single',
      title: title || `晋升工作境：${ctx.name}`,
      reason: reason || `从 WorkingContext ${ctx.id} 提请共同体审阅采纳`,
      author: actor?.id || 'local-researcher',
      base: changes?.base,
      next: changes?.next,
      bundle: changes?.bundle,
      legacyMeta: { sourceWorkingContextId: ctx.id, boundarySnapshot: ctx.boundary }
    });
  }

  /**
   * M1 Constraint #1 & #8 — Human-Gated Atomic Proposal & Full Bundle Adoption
   * Handles single proposals AND full v3/v4 bundles:
   *   records (ref/ref: alias resolution), updates (base check), relations,
   *   relationUpdates (base check + null delete), placements (incl. new parts),
   *   partLinks, new structure revision, and optional supersedesProposalIds[].
   */
  async function decideProposal(proposalId, { decision = 'adopted', actor, reason = '', supersedesProposalIds = [] } = {}) {
    assertHumanAdoptActor(actor, 'decide/adopt proposals');
    const rev = await cas.currentRevision();
    const { state } = await cas.readRevision(rev);

    const propIdx = state.proposals.findIndex(p => p.id === proposalId);
    if (propIdx < 0) throw makeError(404, 'not_found', `Proposal "${proposalId}" not found`);
    const proposal = structuredClone(state.proposals[propIdx]);
    if (proposal.status !== 'open') {
      throw makeError(409, ErrorCodes.PROPOSAL_BASE_CONFLICT, `Proposal "${proposalId}" is already ${proposal.status}`);
    }

    const now = new Date().toISOString();
    const patch = {
      scopes: [],
      presences: [],
      participations: [],
      proposals: [],
      events: []
    };

    if (decision === 'adopted') {
      const scope = structuredClone(state.scopes.find(s => s.id === proposal.scopeId));
      if (!scope) throw makeError(404, 'not_found', `Target scope "${proposal.scopeId}" not found`);
      const presMap = new Map(state.presences.map(p => [p.id, structuredClone(p)]));
      const partMap = new Map(state.participations.map(p => [p.id, structuredClone(p)]));

      if (proposal.kind === 'bundle' && proposal.bundle) {
        const b = proposal.bundle;
        const records = b.records || [];
        const updates = b.updates || [];
        const relations = b.relations || [];
        const relationUpdates = b.relationUpdates || [];
        const placements = b.placements || [];
        const partLinks = b.partLinks || [];

        const aliasMap = new Map();
        for (const rec of records) {
          const ids = { presenceId: randomUUID(), versionId: randomUUID() };
          if (rec.ref) {
            if (presMap.has(rec.ref)) throw makeError(422, ErrorCodes.INVALID_BUNDLE, `Ref collides with existing ID: ${rec.ref}`);
            aliasMap.set(rec.ref, ids);
            aliasMap.set(`ref:${rec.ref}`, ids);
          }
          rec._ids = ids;
        }
        const resolveId = raw => aliasMap.get(raw)?.presenceId || raw;
        const resolveVerRef = refObj => {
          if (!refObj || typeof refObj !== 'object') return refObj;
          const m = aliasMap.get(refObj.itemId);
          return m ? { itemId: m.presenceId, versionId: m.versionId } : refObj;
        };
        const resolvePayload = raw => {
          if (raw === undefined) return undefined;
          const pl = structuredClone(raw);
          if (pl?.type === 'formula-model' && pl.chain) {
            if (pl.chain.source) pl.chain.source = resolveVerRef(pl.chain.source);
            if (pl.chain.table) pl.chain.table = resolveVerRef(pl.chain.table);
          }
          if (pl?.type === 'mapping') {
            if (pl.modelRef) pl.modelRef = resolveVerRef(pl.modelRef);
            if (pl.targetRef) pl.targetRef = resolveVerRef(pl.targetRef);
          }
          return pl;
        };

        // Check update base conflicts before mutating
        for (const upd of updates) {
          const ptr = (scope.pointers || []).find(p => p.presenceId === upd.itemId);
          if (!ptr || ptr.versionId !== upd.base) {
            throw makeError(409, ErrorCodes.PROPOSAL_BASE_CONFLICT, `Scope adopted version mismatch for ${upd.itemId}`);
          }
        }

        const adoptedRecords = [];
        for (const rec of records) {
          const { presenceId, versionId } = rec._ids;
          const payload = resolvePayload(rec.payload);
          let repType = 'document';
          let rep = { type: 'document', body: rec.body || '', format: 'plain' };
          if (payload?.type === 'table') {
            repType = 'dataset';
            const cols = (payload.columns || [{ name: 'key', type: 'text' }]).map((c, idx) => ({
              name: typeof c === 'string' ? c : (c.name || `col_${idx}`),
              type: ['number', 'date', 'boolean', 'json'].includes(c?.type) ? c.type : 'text',
              role: idx === 0 ? 'key' : (c?.type === 'number' ? 'measure' : 'dimension')
            }));
            rep = {
              type: 'dataset',
              keyColumn: cols[0].name,
              columns: cols,
              rowCount: (payload.rows || []).length,
              rows: payload.rows || [],
              stockFlow: 'categorical',
              nonAdditive: false,
              caliberNote: '',
              legacyRaw: payload
            };
          } else if (payload?.type === 'formula-model' || payload?.type === 'boundary-model' || payload?.type === 'run') {
            repType = 'model';
            rep = { type: 'model', modelKind: payload.type, title: payload.title || rec.title, spec: payload };
          }
          const newPres = {
            id: presenceId,
            legacyKind: rec.kind,
            maturity: repType === 'model' ? 'operational' : repType === 'dataset' ? 'structured' : 'grounded',
            createdAt: proposal.at,
            versions: [{
              id: versionId,
              parent: null,
              title: rec.title || '',
              body: rec.body || '',
              author: proposal.author,
              at: proposal.at,
              representationType: repType,
              representation: rep,
              ...(rec.epistemic ? { epistemic: { ...rec.epistemic, adoption: 'adopted' } } : {}),
              changeKind: 'initial'
            }],
            identityAssertionIds: []
          };
          presMap.set(presenceId, newPres);
          patch.presences.push(newPres);
          scope.pointers.push({ presenceId, versionId, adoptedAt: now, adoptedBy: actor.id });
          adoptedRecords.push({ ...(rec.ref ? { ref: rec.ref } : {}), itemId: presenceId, versionId });
          delete rec._ids;
        }

        const adoptedUpdates = [];
        for (const upd of updates) {
          const p = presMap.get(upd.itemId);
          if (!p) throw makeError(404, 'not_found', `Update target "${upd.itemId}" not found`);
          const baseVer = p.versions.find(v => v.id === upd.base);
          if (!baseVer) throw makeError(409, ErrorCodes.PROPOSAL_BASE_CONFLICT, `Base version "${upd.base}" not found`);
          const nextId = randomUUID();
          const payload = upd.payload !== undefined ? resolvePayload(upd.payload) : baseVer.representation?.legacyRaw;
          const nextVer = {
            ...baseVer,
            id: nextId,
            parent: upd.base,
            title: upd.title ?? baseVer.title,
            body: upd.body ?? baseVer.body,
            note: proposal.reason,
            author: proposal.author,
            at: proposal.at,
            ...(payload ? { representation: { ...baseVer.representation, legacyRaw: payload } } : {})
          };
          p.versions.push(nextVer);
          if (!patch.presences.some(x => x.id === p.id)) patch.presences.push(p);
          const ptr = scope.pointers.find(x => x.presenceId === upd.itemId);
          if (ptr) { ptr.versionId = nextId; ptr.adoptedAt = now; ptr.adoptedBy = actor.id; }
          adoptedUpdates.push({ itemId: upd.itemId, base: upd.base, next: nextId });
        }

        const adoptedRelations = [];
        for (const rel of relations) {
          const from = resolveId(rel.from);
          const to = resolveId(rel.to);
          if (!presMap.has(from) || !presMap.has(to)) {
            throw makeError(422, ErrorCodes.INVALID_BUNDLE, `Relation endpoint missing: ${from} -> ${to}`);
          }
          const relId = randomUUID();
          const part = {
            id: relId,
            participants: [
              { anchor: { presenceId: from, versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'source' },
              { anchor: { presenceId: to, versionRef: { mode: 'head' }, locator: { kind: 'whole' } }, role: 'target' }
            ],
            from,
            to,
            relationType: rel.type,
            lensId: rel.framework || 'default',
            polarity: 'asserted',
            participationMode: /correct|rebut|纠正|反例/i.test(rel.type) ? 'counterexample' : (rel.dependency ? 'causal-factor' : 'live-claim'),
            dependency: Boolean(rel.dependency),
            dependencyDirection: rel.dependencyDirection || (rel.dependency ? 'to-depends-on-from' : 'none'),
            ...(rel.conditions ? { conditions: rel.conditions } : {}),
            ...(rel.basis ? { basis: rel.basis } : {}),
            recordedAt: proposal.at
          };
          partMap.set(relId, part);
          patch.participations.push(part);
          adoptedRelations.push(relId);
        }

        const adoptedRelationUpdates = [];
        for (const ru of relationUpdates) {
          const existing = partMap.get(ru.relationId);
          if (!existing) throw makeError(422, ErrorCodes.INVALID_BUNDLE, `Relation update target missing: ${ru.relationId}`);
          for (const [k, v] of Object.entries(ru.set || {})) {
            if (v === null) {
              if (k === 'framework') existing.lensId = 'default';
              else delete existing[k];
            } else {
              if (k === 'framework') existing.lensId = v;
              else existing[k] = v;
            }
          }
          if (!patch.participations.some(x => x.id === existing.id)) patch.participations.push(existing);
          adoptedRelationUpdates.push({ relationId: existing.id, set: ru.set });
        }

        let structureRevisionId = null;
        if (placements.length > 0 || partLinks.length > 0) {
          const headRev = (scope.structure?.revisions || []).find(r => r.id === scope.structure.head) || { parts: [] };
          const parts = structuredClone(headRev.parts || []);
          let changed = false;
          for (const pl of placements) {
            const memberId = resolveId(pl.member);
            let pt = parts.find(x => x.id === pl.partId);
            if (!pt) {
              pt = { id: pl.partId, name: (pl.partName || pl.partId).trim(), note: pl.partNote || '', members: [], children: [] };
              parts.push(pt);
              changed = true;
            }
            if (!pt.members.includes(memberId)) { pt.members.push(memberId); changed = true; }
            if (pl.entry === true && pt.entryId !== memberId) { pt.entryId = memberId; changed = true; }
          }
          for (const lk of partLinks) {
            const parentPt = parts.find(x => x.id === lk.parentPartId);
            if (parentPt && !parentPt.children.includes(lk.childPartId)) {
              parentPt.children.push(lk.childPartId);
              changed = true;
            }
          }
          if (changed) {
            structureRevisionId = randomUUID();
            scope.structure.revisions.push({
              id: structureRevisionId,
              parent: scope.structure.head,
              parts,
              reason: `复合提案采纳：${proposal.title || proposal.id}`,
              author: proposal.author,
              at: proposal.at
            });
            if (!Array.isArray(scope.structure.proposals)) scope.structure.proposals = [];
            scope.structure.proposals.push({ revisionId: structureRevisionId, status: 'adopted', decidedBy: actor.id, decidedAt: now });
            scope.structure.head = structureRevisionId;
          }
        }

        proposal.adopted = {
          records: adoptedRecords,
          updates: adoptedUpdates,
          relations: adoptedRelations,
          ...(adoptedRelationUpdates.length ? { relationUpdates: adoptedRelationUpdates } : {}),
          ...(structureRevisionId ? { structureRevisionId } : {})
        };
      } else if (proposal.itemId && proposal.next) {
        // Single proposal adoption
        const p = presMap.get(proposal.itemId);
        if (!p) throw makeError(404, 'not_found', `Item "${proposal.itemId}" not found`);
        const nextVer = p.versions.find(v => v.id === proposal.next);
        if (!nextVer) throw makeError(404, 'not_found', `Next version "${proposal.next}" not found`);
        const ptr = scope.pointers.find(x => x.presenceId === proposal.itemId);
        if (ptr) {
          if (proposal.base && ptr.versionId !== proposal.base) {
            throw makeError(409, ErrorCodes.PROPOSAL_BASE_CONFLICT, `Base mismatch for ${proposal.itemId}: adopted=${ptr.versionId}, base=${proposal.base}`);
          }
          ptr.versionId = proposal.next;
          ptr.adoptedAt = now;
          ptr.adoptedBy = actor.id;
        } else {
          scope.pointers.push({ presenceId: proposal.itemId, versionId: proposal.next, adoptedAt: now, adoptedBy: actor.id });
        }
        proposal.adopted = { itemId: proposal.itemId, base: proposal.base, next: proposal.next };
      }

      patch.scopes.push(scope);
    }

    proposal.status = decision;
    proposal.decidedBy = actor.id;
    proposal.decidedAt = now;
    if (reason) proposal.decisionReason = reason;
    patch.proposals.push(proposal);

    for (const supId of supersedesProposalIds) {
      const sup = state.proposals.find(p => p.id === supId);
      if (sup && sup.status === 'open') {
        const cloned = structuredClone(sup);
        cloned.status = 'superseded';
        cloned.decidedBy = actor.id;
        cloned.decidedAt = now;
        cloned.supersededBy = proposal.id;
        patch.proposals.push(cloned);
      }
    }

    const evt = {
      id: `evt-${randomUUID().slice(0, 8)}`,
      at: now,
      scopeId: proposal.scopeId || null,
      author: actor.id,
      text: `裁决提案「${proposal.title || proposal.id}」→ ${decision}${supersedesProposalIds.length ? `（替代 ${supersedesProposalIds.length} 条）` : ''}`
    };
    patch.events.push(evt);

    const { revision } = await cas.commitMultiGroup(rev, patch, { type: 'decide-proposal', proposalId, decision, actor: actor.id });
    for (const p of patch.presences) {
      index.upsertPresence(p);
      for (const v of p.versions || []) {
        if (v.representation?.type === 'dataset') {
          const loadedChunks = [];
          for (const ch of v.representation.rowChunks || []) {
            const loaded = await cas.readRowChunk(ch.digest);
            loadedChunks.push({ digest: ch.digest, rows: loaded.rows });
          }
          index.indexDatasetRowsForVersion(p.id, v.id, v.representation, loadedChunks);
        }
      }
    }
    for (const pa of patch.participations) index.syncParticipation(pa);
    for (const sc of patch.scopes) index.syncScope(sc);
    for (const pr of patch.proposals) index.syncProposal(pr);
    for (const ev of patch.events) index.syncEvent(ev);
    index.refreshSurfacingQueue();
    index.setIndexedRevision(revision);
    return { revision, proposal, adopted: proposal.adopted || null, supersededCount: patch.proposals.length - 1 };
  }

  async function updateSurfacingStatus(surfacingId, { status, actor, note = '' }) {
    const existing = index.getSurfacingItemById(surfacingId);
    if (!existing) throw makeError(404, 'not_found', `Surfacing item "${surfacingId}" not found`);
    if (existing.obligation === 'blocking' && status === 'resolved') {
      assertHumanAdoptActor(actor, 'resolve blocking surfacing items');
    }
    const updated = validateWithSchema(SurfacingItemSchema, {
      ...existing,
      status,
      adjudicator: actor?.id || existing.adjudicator,
      summary: note ? `${existing.summary} | [${actor?.id}] ${note}` : existing.summary
    }, 'SurfacingItem');
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'surfacingItems', [updated], { type: 'update-surfacing', surfacingId, status });
    index.syncSurfacingItem(updated);
    index.refreshSurfacingQueue();
    index.setIndexedRevision(revision);
    return { revision, item: updated };
  }

  return {
    directory: cas.root,
    cas,
    index,
    INITIAL_V4_REVISION,
    currentRevision: () => cas.currentRevision(),
    rebuildIndex: (rev, opts) => index.rebuildFromCas(cas, rev, opts),
    queryDatasetRows: (presenceId, versionId, opts) => index.queryDatasetRows(cas, presenceId, versionId, opts),
    saveWorkingContext,
    capturePresence,
    createPresence,
    revisePresence,
    patchDatasetRows,
    promoteAnchor,
    addAnchorEquivalence,
    createParticipation,
    reifyParticipation,
    addIdentityAssertion,
    createProposal,
    promoteWorkingContextToProposal,
    decideProposal,
    updateSurfacingStatus,
    close: () => index.close()
  };
}
