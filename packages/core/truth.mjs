/**
 * Single-Source Unified Truth Projections (Browser / MCP / Space Agent share 100%)
 *
 * Pure functions:
 *   1. computeFourTierImpact()   — recalculate | review | unaffected | unknown
 *   2. projectSurfacingLedger()  — Correction-First pure-function queue (4 timestamps)
 *   3. resolveIdentityLineage()  — symmetric bidirectional lineage across split/merge/same-as/contested
 *   4. mapLegacyRouteToV4()      — lossless compatibility mapping for #read=, #record=, /studio.html
 */

/**
 * Determine downstream impact tiers when a source PresenceVersion changes.
 *
 * Participations declare `participationMode`:
 *   - 'historical-snapshot'  -> unaffected (pinned historical evidence)
 *   - 'attentional-context'  -> unaffected (contextual mention only)
 *   - 'accounting-input'     -> recalculate on numeric/structure change; review on caliber-prose-only change
 *   - 'causal-factor'        -> recalculate on numeric change; review on caliber-prose-only change
 *   - 'live-claim'           -> review
 *   - 'method-premise'       -> review
 *   - 'counterexample'       -> review
 *   - missing / unrecognized -> unknown
 */
export function computeFourTierImpact({
  sourcePresenceId,
  changeType = 'numeric-data-change',
  participations = [],
  presencesById = new Map()
}) {
  const buckets = {
    recalculate: [],
    review: [],
    unaffected: [],
    unknown: []
  };

  for (const p of participations) {
    // Identify whether sourcePresenceId participates as an upstream input
    const participants = p.participants || [];
    const involvesSource = p.from === sourcePresenceId ||
      p.to === sourcePresenceId ||
      participants.some(part => part.anchor?.presenceId === sourcePresenceId);
    if (!involvesSource) continue;

    // Respect explicit dependencyDirection for binary/directed edges
    let downstreamIds = [];
    if (p.dependencyDirection === 'to-depends-on-from') {
      if (p.from !== sourcePresenceId) continue;
      downstreamIds = [p.to];
    } else if (p.dependencyDirection === 'from-depends-on-to') {
      if (p.to !== sourcePresenceId) continue;
      downstreamIds = [p.from];
    } else {
      // Collect other participant presenceIds
      downstreamIds = participants
        .map(part => part.anchor?.presenceId)
        .filter(id => id && id !== sourcePresenceId);
      if (!downstreamIds.length && p.to && p.to !== sourcePresenceId) downstreamIds = [p.to];
      if (!downstreamIds.length && p.from && p.from !== sourcePresenceId) downstreamIds = [p.from];
    }

    for (const targetId of new Set(downstreamIds)) {
      const mode = p.participationMode;
      let tier = 'unknown';
      let reason = '';

      if (mode === 'historical-snapshot') {
        tier = 'unaffected';
        reason = 'Pinned historical snapshot — unaffected by later revisions';
      } else if (mode === 'attentional-context') {
        tier = 'unaffected';
        reason = 'Attentional/contextual link only — no computational or claim dependency';
      } else if (mode === 'accounting-input') {
        if (changeType === 'numeric-data-change') {
          tier = 'recalculate';
          reason = 'Accounting input with numeric data change — must recalculate';
        } else if (changeType === 'caliber-prose-only-change') {
          tier = 'review';
          reason = 'Caliber/methodology prose changed (numbers unchanged) — review scope applicability';
        } else {
          tier = 'recalculate';
          reason = 'Accounting input structure changed — recalculate';
        }
      } else if (mode === 'causal-factor') {
        if (changeType === 'numeric-data-change') {
          tier = 'recalculate';
          reason = 'Causal input numeric value changed — rerun mechanism/model';
        } else {
          tier = 'review';
          reason = 'Causal input caliber/prose changed — review mechanism assumptions';
        }
      } else if (mode === 'live-claim' || mode === 'method-premise' || mode === 'counterexample') {
        tier = 'review';
        reason = `Participation mode "${mode}" requires human/AI review after ${changeType}`;
      } else {
        tier = 'unknown';
        reason = 'No explicit participationMode declared — cannot determine safely';
      }

      const targetPresence = presencesById instanceof Map ? presencesById.get(targetId) : presencesById?.[targetId];
      const latestTitle = targetPresence?.versions?.[targetPresence.versions.length - 1]?.title || targetId;

      buckets[tier].push({
        presenceId: targetId,
        title: latestTitle,
        participationId: p.id,
        relationType: p.relationType,
        participationMode: mode || null,
        lensId: p.lensId || 'default',
        changeType,
        reason
      });
    }
  }

  return {
    sourcePresenceId,
    changeType,
    counts: {
      recalculate: buckets.recalculate.length,
      review: buckets.review.length,
      unaffected: buckets.unaffected.length,
      unknown: buckets.unknown.length
    },
    ...buckets
  };
}

/**
 * M0 Bug #2 Fix: Semantic Surfacing Classifier
 * Classifies open proposals by their real relation semantics and context instead of
 * labeling every pending proposal as "competing-proposal".
 */
export function classifyProposalSurfacing(proposal, allOpenProposals = []) {
  const relTypes = (proposal.bundle?.relations || []).map(r => String(r.type || ''));
  const text = `${proposal.title || ''} ${proposal.reason || ''}`;

  // 1. Explicit relation types take precedence over free-text keywords!
  if (relTypes.some(t => /^corrects:/i.test(t))) {
    return { kind: 'correction', obligation: 'blocking', priority: 95 };
  }
  if (relTypes.some(t => /^rebuts:/i.test(t))) {
    return { kind: 'counterexample', obligation: 'blocking', priority: 90 };
  }
  if (relTypes.some(t => /^audit:/i.test(t))) {
    return { kind: 'evidence-extension', obligation: 'action-needed', priority: 80 };
  }
  if (relTypes.some(t => /^plan:competes-with/i.test(t))) {
    return { kind: 'competing-proposal', obligation: 'action-needed', priority: 72 };
  }
  if (relTypes.some(t => /^mechanism:extends/i.test(t))) {
    return { kind: 'mechanism-extension', obligation: 'action-needed', priority: 75 };
  }

  // 2. Sibling open proposals targeting the exact same itemId are competing
  if (proposal.itemId) {
    const siblings = allOpenProposals.filter(o => o.id !== proposal.id && o.itemId && o.itemId === proposal.itemId);
    if (siblings.length > 0) {
      return { kind: 'competing-proposal', obligation: 'action-needed', priority: 72 };
    }
  }

  // 3. Fallback text heuristics only when no explicit semantic relation prefix exists
  if (/纠正|勘误|错误修正/.test(text)) {
    return { kind: 'correction', obligation: 'blocking', priority: 95 };
  }
  if (/一手反例|counterexample|推翻/.test(text)) {
    return { kind: 'counterexample', obligation: 'blocking', priority: 90 };
  }
  if (/实证复盘|证据补充|交叉复核/.test(text)) {
    return { kind: 'evidence-extension', obligation: 'action-needed', priority: 80 };
  }
  if (/并列竞争|竞争方案|竞争提案|competes/i.test(text)) {
    return { kind: 'competing-proposal', obligation: 'action-needed', priority: 72 };
  }
  if (/浮现—回应—回流|机制扩展|回合账设计/.test(text)) {
    return { kind: 'mechanism-extension', obligation: 'action-needed', priority: 75 };
  }
  if (proposal.kind === 'bundle') {
    const hasDesign = (proposal.bundle?.records || []).some(r => r.kind === 'design');
    return {
      kind: hasDesign ? 'mechanism-extension' : 'evidence-extension',
      obligation: 'action-needed',
      priority: hasDesign ? 70 : 68
    };
  }
  return { kind: 'evidence-extension', obligation: 'informational', priority: 60 };
}

/**
 * Pure-function Correction-First Surfacing Ledger.
 * Ensures active corrections and counterexamples ALWAYS surface BEFORE general items.
 */
export function projectSurfacingLedger({
  scopeId = null,
  focusPresenceId = null,
  presences = [],
  participations = [],
  proposals = [],
  surfacingItems = [],
  adoptionPointers = []
}) {
  const items = [];
  const seenIds = new Set();

  function pushUnique(item) {
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    items.push(item);
  }

  // 1. Explicit surfacing items (from v4 core/fixtures)
  for (const s of surfacingItems) {
    if (scopeId && s.scopeId && s.scopeId !== scopeId) continue;
    if (focusPresenceId && s.targetPresenceId && s.targetPresenceId !== focusPresenceId) continue;
    pushUnique(s);
  }

  const presenceTitle = id => {
    const p = presences.find(x => x.id === id);
    const v = p?.versions?.[p.versions.length - 1];
    return v?.title || id;
  };

  // 2. Derive Correction-First items from counterexample / corrects:* participations
  for (const part of participations) {
    const isCorrection = part.participationMode === 'counterexample' ||
      /correct|rebut|纠正|反例|推翻|reconcile/i.test(part.relationType || '');
    if (!isCorrection) continue;

    const srcId = part.from || part.participants?.[0]?.anchor?.presenceId;
    const tgtId = part.to || part.participants?.[1]?.anchor?.presenceId;
    if (focusPresenceId && tgtId !== focusPresenceId && srcId !== focusPresenceId) continue;

    const srcTitle = presenceTitle(srcId);
    pushUnique({
      id: `surf-part-${part.id}`,
      kind: /correct|纠正/i.test(part.relationType || '') ? 'correction' : 'counterexample',
      obligation: 'blocking',
      priority: /correct|纠正/i.test(part.relationType || '') ? 95 : 85,
      title: srcTitle,
      summary: part.basis || part.conditions || `${part.relationType}: ${srcId} → ${tgtId}`,
      scopeId: scopeId || null,
      targetPresenceId: tgtId,
      sourceAnchor: { presenceId: srcId, versionRef: { mode: 'head' }, locator: { kind: 'whole' } },
      status: 'open',
      producer: 'derived-from-participation',
      adjudicator: null,
      recordedAt: part.recordedAt || null
    });
  }

  // 3. Derive from Presence versions carrying replyTo
  for (const p of presences) {
    const latest = p.versions?.[p.versions.length - 1];
    const replyTo = latest?.legacyMeta?.replyTo || latest?.representation?.replyTo;
    if (!replyTo?.itemId) continue;
    const targetId = replyTo.itemId;
    if (focusPresenceId && targetId !== focusPresenceId && p.id !== focusPresenceId) continue;
    const isCorrective = /纠正|反例|批次|修订|矛盾|不对|错/.test(`${replyTo.stance || ''} ${latest.title || ''}`);
    if (!isCorrective) continue;
    pushUnique({
      id: `surf-reply-${p.id}`,
      kind: 'correction',
      obligation: 'action-needed',
      priority: 92,
      title: latest.title || p.id,
      summary: `Reply (${replyTo.stance || '纠正'}) targeting ${targetId}`,
      scopeId: scopeId || null,
      targetPresenceId: targetId,
      sourceAnchor: { presenceId: p.id, versionRef: { mode: 'exact', versionId: latest.id }, locator: { kind: 'whole' } },
      status: 'open',
      producer: latest.author || 'participant',
      adjudicator: null,
      recordedAt: latest.at || null
    });
  }

  // 4. Open proposals classified by real relation semantics (Fixes M0 Bug #2!)
  const openProposals = proposals.filter(pr => pr.status === 'open');
  for (const prop of openProposals) {
    if (scopeId && prop.scopeId && prop.scopeId !== scopeId) continue;
    if (focusPresenceId && prop.itemId && prop.itemId !== focusPresenceId) continue;
    const cls = classifyProposalSurfacing(prop, openProposals);
    pushUnique({
      id: `surf-prop-${prop.id}`,
      proposalId: prop.id,
      kind: cls.kind,
      obligation: cls.obligation,
      priority: cls.priority,
      title: prop.title || prop.reason?.slice(0, 60) || prop.id,
      summary: prop.reason || '',
      scopeId: prop.scopeId || scopeId || null,
      targetPresenceId: prop.itemId || null,
      status: 'open',
      producer: prop.author || 'contributor',
      adjudicator: null,
      recordedAt: prop.at || null
    });
  }

  // 5. Upstream version drift detection (upstream-invalidated)
  if (adoptionPointers.length > 0) {
    const adoptedMap = new Map(adoptionPointers.map(ap => [`${ap.scopeId || scopeId}::${ap.presenceId}`, ap.versionId]));
    for (const part of participations) {
      if (!part.dependency && part.participationMode !== 'accounting-input' && part.participationMode !== 'live-claim') continue;
      for (const member of part.participants || []) {
        const vr = member.anchor?.versionRef;
        if (vr?.mode !== 'exact') continue;
        const adoptedVer = adoptedMap.get(`${scopeId}::${member.anchor.presenceId}`);
        if (adoptedVer && adoptedVer !== vr.versionId && part.participationMode !== 'historical-snapshot') {
          const tgtId = part.to || part.participants?.find(x => x.anchor?.presenceId !== member.anchor.presenceId)?.anchor?.presenceId;
          if (!tgtId) continue;
          if (focusPresenceId && tgtId !== focusPresenceId && member.anchor.presenceId !== focusPresenceId) continue;
          pushUnique({
            id: `surf-drift-${part.id}-${member.anchor.presenceId}`,
            kind: 'upstream-invalidated',
            obligation: 'action-needed',
            priority: 82,
            title: `上游版本已推进：${presenceTitle(member.anchor.presenceId)}`,
            summary: `引用固定于 ${vr.versionId}，但空间当前已采用 ${adoptedVer}`,
            scopeId: scopeId || null,
            targetPresenceId: tgtId,
            sourceAnchor: member.anchor,
            status: 'open',
            producer: 'system-drift-detector',
            adjudicator: null,
            recordedAt: null
          });
        }
      }
    }
  }

  const kindRank = {
    correction: 1,
    counterexample: 2,
    'upstream-invalidated': 3,
    'evidence-extension': 4,
    'mechanism-extension': 5,
    'competing-proposal': 6,
    'expired-debt': 7
  };

  items.sort((a, b) => {
    const pDiff = (b.priority ?? 0) - (a.priority ?? 0);
    if (pDiff !== 0) return pDiff;
    const kDiff = (kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9);
    if (kDiff !== 0) return kDiff;
    return String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''));
  });

  return items;
}

/**
 * Opt 4 — Symmetric Bidirectional Identity Continuity Traversal
 * Traverses same-as, split-from, merged-into, contested assertions in both directions
 * so 1->3 splits and merge-then-re-split cycles retain complete history.
 */
export function resolveIdentityLineage(identityAssertions = [], presenceId) {
  const ancestors = new Set();
  const descendants = new Set();
  const equivalents = new Set();
  const contested = [];
  const edges = [];

  const visited = new Set();
  const queue = [presenceId];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (visited.has(cur)) continue;
    visited.add(cur);

    for (const a of identityAssertions) {
      const inSubjects = a.subjectIds.includes(cur);
      const inObjects = a.objectIds.includes(cur);
      if (!inSubjects && !inObjects) continue;

      if (!edges.some(e => e.id === a.id)) edges.push(a);
      if (a.disputed || a.kind === 'contested') {
        if (!contested.some(c => c.id === a.id)) contested.push(a);
      }

      if (a.kind === 'same-as' || a.kind === 'contested') {
        for (const id of [...a.subjectIds, ...a.objectIds]) {
          if (id !== presenceId) equivalents.add(id);
          if (!visited.has(id)) queue.push(id);
        }
      } else if (a.kind === 'split-from') {
        // subjectIds split FROM objectIds (subject = child, object = parent)
        if (inSubjects) {
          for (const parent of a.objectIds) {
            if (parent !== presenceId) ancestors.add(parent);
            if (!visited.has(parent)) queue.push(parent);
          }
        }
        if (inObjects) {
          for (const child of a.subjectIds) {
            if (child !== presenceId) descendants.add(child);
            if (!visited.has(child)) queue.push(child);
          }
        }
      } else if (a.kind === 'merged-into') {
        // subjectIds merged INTO objectIds (subject = parent/source, object = merged result)
        if (inSubjects) {
          for (const merged of a.objectIds) {
            if (merged !== presenceId) descendants.add(merged);
            if (!visited.has(merged)) queue.push(merged);
          }
        }
        if (inObjects) {
          for (const src of a.subjectIds) {
            if (src !== presenceId) ancestors.add(src);
            if (!visited.has(src)) queue.push(src);
          }
        }
      }
    }
  }

  return {
    presenceId,
    ancestors: [...ancestors],
    descendants: [...descendants],
    equivalents: [...equivalents],
    contestedAssertions: contested,
    assertions: edges
  };
}

/**
 * Lossless Legacy Bookmark Route Mapper (Counterexample #7)
 * Maps legacy URLs/hashes (#read=..., #record=..., /studio.html, #space=...) to /v4 routes.
 */
export function mapLegacyRouteToV4(legacyUrlOrHash = '', scopeIds = []) {
  const raw = String(legacyUrlOrHash || '').trim();
  if (!raw || raw === '#' || raw === '/') {
    return { route: '/v4', workingContext: { mode: 'adopted', activeLens: 'flow' }, legacyMatched: false };
  }
  if (raw === '/studio.html' || raw.endsWith('/studio.html')) {
    return {
      route: '/v4#lens=competing&drawer=co-research',
      workingContext: { mode: 'sandbox', activeLens: 'competing', drawer: 'co-research' },
      legacyMatched: true,
      legacyKind: 'studio'
    };
  }
  const hash = raw.includes('#') ? raw.slice(raw.indexOf('#') + 1) : raw;
  const params = new URLSearchParams(hash);
  const ctx = { mode: 'adopted', activeLens: 'flow' };

  if (params.has('read')) {
    ctx.scopeId = params.get('read');
    ctx.activeLens = params.get('classic') === '1' ? 'data' : 'read';
    if (params.get('atlas')) ctx.atlasIndex = Number(params.get('atlas')) || 0;
    if (params.get('ey')) ctx.validPeriod = params.get('ey');
    if (params.get('focus')) ctx.focusPresenceId = params.get('focus');
    if (params.get('chart')) ctx.focusPresenceId = params.get('chart');
    if (params.get('record')) ctx.focusPresenceId = params.get('record');
    if (params.get('lens')) ctx.legacyLens = params.get('lens');
    const out = new URLSearchParams();
    if (ctx.scopeId) out.set('scope', ctx.scopeId);
    if (ctx.focusPresenceId) out.set('focus', ctx.focusPresenceId);
    out.set('lens', ctx.activeLens);
    if (ctx.validPeriod) out.set('period', ctx.validPeriod);
    return { route: `/v4#${out.toString()}`, workingContext: ctx, legacyMatched: true, legacyKind: 'read' };
  }

  if (params.has('record')) {
    ctx.focusPresenceId = params.get('record');
    ctx.activeLens = 'read';
    const out = new URLSearchParams({ focus: ctx.focusPresenceId, lens: 'read' });
    if (params.get('space') || scopeIds[0]) out.set('scope', params.get('space') || scopeIds[0]);
    return { route: `/v4#${out.toString()}`, workingContext: ctx, legacyMatched: true, legacyKind: 'record' };
  }

  if (params.has('space')) {
    ctx.scopeId = params.get('space');
    ctx.activeLens = 'flow';
    return { route: `/v4#scope=${encodeURIComponent(ctx.scopeId)}&lens=flow`, workingContext: ctx, legacyMatched: true, legacyKind: 'space' };
  }

  return { route: `/v4#${hash}`, workingContext: ctx, legacyMatched: false };
}
