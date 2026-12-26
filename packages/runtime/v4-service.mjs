/**
 * Concresco v4 Unified Single-Source Service
 *
 * Opt 7: Browser HTTP (/api/v4/*), MCP v4, and Space Agent v4 ALL delegate 100% to this
 * single service instance backed by packages/core + packages/store.
 * Guarantees exact parity on adopted/historical/candidate states, Correction-First
 * surfacing, 4-tier impact, and bidirectional identity lineage.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  V4_SCHEMA_VERSION,
  WorkingContextSchema,
  PresenceSchema,
  validateWithSchema,
  createRepresentationRegistry,
  createDefaultOperatorRegistry,
  SemanticGuardError,
  mapLegacyRouteToV4,
  computeFourTierImpact,
  projectSurfacingLedger,
  resolveIdentityLineage,
  resolveAnchorWithEquivalence,
  resolveParticipationAnchor,
  evaluateLiveBoundModel,
  compareCompetingMechanisms,
  evaluateFormulaModel,
  evaluateBoundaryModel,
  classifyEpistemicLayer
} from '../core/index.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(HERE, '../core/fixtures');
const FIXTURE_NAMES = ['us-economy', 'concresco-self', 'physical-process'];

function readBuildInfo() {
  const worktreePath = resolve(HERE, '../..');
  let gitHead = 'unknown';
  let branch = 'unknown';
  try {
    gitHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: worktreePath, encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim();
    branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: worktreePath, encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim();
  } catch {}
  return Object.freeze({ gitHead, branch, worktreePath });
}

export function createV4Service(v4Store, { allowIsolatedWrites = true, backupV3Dir = null, isLiveWorkspace = false } = {}) {
  const buildInfo = readBuildInfo();
  const repRegistry = createRepresentationRegistry();
  const opRegistry = createDefaultOperatorRegistry();
  const fixtureCache = new Map();

  function loadFixture(name) {
    if (!FIXTURE_NAMES.includes(name)) return null;
    if (!fixtureCache.has(name)) {
      const raw = readFileSync(join(FIXTURES_DIR, `${name}.json`), 'utf8');
      fixtureCache.set(name, JSON.parse(raw));
    }
    return fixtureCache.get(name);
  }

  function isProductionPath() {
    if (isLiveWorkspace) return false;
    return /concresco-self$/i.test(v4Store.directory.replace(/[\\/]+$/, ''));
  }

  async function health() {
    const rev = await v4Store.currentRevision();
    return {
      status: 'ok',
      schemaVersion: V4_SCHEMA_VERSION,
      ...buildInfo,
      workspaceDir: v4Store.directory,
      v4Revision: rev,
      indexedRevision: v4Store.index.getIndexedRevision(),
      counts: v4Store.index.getCounts(),
      settings: v4Store.index.getSettings(),
      representations: repRegistry.list(),
      operators: opRegistry.list(),
      isLiveWorkspace: Boolean(isLiveWorkspace),
      allowReset: Boolean(backupV3Dir && !isLiveWorkspace),
      allowIsolatedWrites: Boolean(isLiveWorkspace || (allowIsolatedWrites && !isProductionPath()))
    };
  }

  function listScopes() {
    return v4Store.index.listScopes();
  }

  function getScope(scopeId) {
    const scope = v4Store.index.getScope(scopeId);
    if (!scope) return null;
    const presences = v4Store.index.listPresences({ scopeId, limit: 200 });
    const surfacingRaw = v4Store.index.getSurfacingLedger({ scopeId });
    const titleById = new Map(presences.items.map(it => [it.id, it.title]));
    const proposalsRaw = v4Store.index.listProposals({ scopeId, limit: 50 });
    // Fix fallback title for single open proposals whose title/reason was "无" (e.g. 43fc9daf)
    const proposals = proposalsRaw.map(p => {
      const targetTitle = p.itemId ? titleById.get(p.itemId) : null;
      const cleanTitle = p.title && p.title !== '无' ? p.title : (targetTitle || p.reason || p.id);
      const cleanReason = p.reason === '无' && targetTitle ? `更新「${targetTitle}」的采用版本` : (p.reason || '');
      return { ...p, title: cleanTitle, reason: cleanReason };
    });
    const surfacing = surfacingRaw.map(s => {
      const targetTitle = s.targetPresenceId ? titleById.get(s.targetPresenceId) : null;
      if (s.title === '无' || !s.title) {
        return { ...s, title: targetTitle || s.id, summary: s.summary === '无' ? (targetTitle ? `待审更新：${targetTitle}` : '') : s.summary };
      }
      return s;
    });
    const events = v4Store.index.listEvents({ scopeId, limit: 40 });
    return { scope, presences, surfacing, proposals, events };
  }

  /**
   * M2 Structural Atlas — turns AdoptionScope.structure into a living, question-driven
   * subsystem map with inter-part flow counts, epistemic layers, and correction markers.
   * For scopes without explicit structure.parts, auto-clusters by epistemic layer.
   */
  function getScopeAtlas(scopeId) {
    const data = getScope(scopeId);
    if (!data) return null;
    const { scope, presences, surfacing, proposals } = data;
    const itemsById = new Map(presences.items.map(it => [it.id, it]));
    const corrByPresence = new Map();
    for (const s of surfacing) {
      if (s.kind !== 'correction' && s.kind !== 'counterexample') continue;
      if (s.targetPresenceId) corrByPresence.set(s.targetPresenceId, (corrByPresence.get(s.targetPresenceId) || 0) + 1);
      if (s.sourceAnchor?.presenceId) corrByPresence.set(s.sourceAnchor.presenceId, (corrByPresence.get(s.sourceAnchor.presenceId) || 0) + 1);
    }

    const enrichMember = pid => {
      const summary = itemsById.get(pid);
      if (!summary) return null;
      const detail = v4Store.index.getPresence(pid, { scopeId, rowLimit: 1 });
      const activeVer = detail?.activeVersion;
      const layer = classifyEpistemicLayer(activeVer, detail?.surfacing || []);
      return {
        id: pid,
        title: activeVer?.title || summary.title || pid,
        representationType: activeVer?.representationType || summary.representationType,
        modelKind: activeVer?.representation?.modelKind || null,
        maturity: summary.maturity,
        epistemicLayer: layer,
        correctionCount: corrByPresence.get(pid) || 0,
        originAnchor: summary.originAnchor || null,
        versionCount: summary.versionCount
      };
    };

    const headRevId = scope.structure?.head;
    const headRev = (scope.structure?.revisions || []).find(r => r.id === headRevId);
    const rawParts = Array.isArray(headRev?.parts) && headRev.parts.length > 0 ? headRev.parts : null;

    let parts = [];
    const memberToPart = new Map();

    if (rawParts) {
      parts = rawParts.map(pt => {
        const members = (pt.members || []).map(enrichMember).filter(Boolean);
        for (const m of members) {
          if (!memberToPart.has(m.id)) memberToPart.set(m.id, pt.id);
        }
        const entry = pt.entryId ? enrichMember(pt.entryId) : (members[0] || null);
        const correctionCount = members.reduce((sum, m) => sum + m.correctionCount, 0);
        const modelCount = members.filter(m => m.representationType === 'model' && m.modelKind !== 'run').length;
        const datasetCount = members.filter(m => m.representationType === 'dataset').length;
        const questionCount = members.filter(m => m.id && itemsById.get(m.id)?.legacyKind === 'question').length;
        return {
          id: pt.id,
          name: pt.name || pt.id,
          note: pt.note || '',
          entryId: pt.entryId || entry?.id || null,
          entryTitle: entry?.title || null,
          children: Array.isArray(pt.children) ? pt.children : [],
          memberCount: members.length,
          modelCount,
          datasetCount,
          questionCount,
          correctionCount,
          members
        };
      });
    } else {
      // Auto-cluster scopes without explicit structure.parts by epistemic layer
      const clusters = new Map();
      for (const it of presences.items) {
        const m = enrichMember(it.id);
        if (!m) continue;
        const key = m.epistemicLayer.layer;
        if (!clusters.has(key)) {
          clusters.set(key, {
            id: `cluster-${key}`,
            name: m.epistemicLayer.shortLabel,
            note: m.epistemicLayer.guidance,
            entryId: m.id,
            entryTitle: m.title,
            children: [],
            members: []
          });
        }
        clusters.get(key).members.push(m);
        memberToPart.set(m.id, `cluster-${key}`);
      }
      parts = [...clusters.values()].map(c => ({
        ...c,
        memberCount: c.members.length,
        modelCount: c.members.filter(m => m.representationType === 'model' && m.modelKind !== 'run').length,
        datasetCount: c.members.filter(m => m.representationType === 'dataset').length,
        questionCount: c.members.filter(m => itemsById.get(m.id)?.legacyKind === 'question').length,
        correctionCount: c.members.reduce((sum, m) => sum + m.correctionCount, 0)
      }));
    }

    // Build inter-part flow edges from parent->child links + real cross-part participations
    const flowMap = new Map();
    for (const pt of parts) {
      for (const childId of pt.children || []) {
        if (!parts.some(x => x.id === childId)) continue;
        const k = `${pt.id}=>${childId}`;
        flowMap.set(k, { fromPartId: pt.id, toPartId: childId, count: 1, kind: 'structure', hasCorrection: false });
      }
    }
    const graphSample = v4Store.index.traverseGraph(parts[0]?.entryId || presences.items[0]?.id || '', { depth: 2, maxNodes: 80 });
    for (const e of graphSample.edges || []) {
      const fp = memberToPart.get(e.from);
      const tp = memberToPart.get(e.to);
      if (!fp || !tp || fp === tp) continue;
      const k = `${fp}=>${tp}`;
      const existing = flowMap.get(k);
      const isCorr = e.participationMode === 'counterexample' || /correct|rebut|纠正|反例/i.test(e.relationType || '');
      if (existing) {
        existing.count++;
        if (isCorr) existing.hasCorrection = true;
      } else {
        flowMap.set(k, { fromPartId: fp, toPartId: tp, count: 1, kind: 'participation', hasCorrection: isCorr });
      }
    }

    // Curated open questions in this scope for the Question-Driven Explorer
    const openQuestions = presences.items
      .filter(it => it.legacyKind === 'question' || /[？?]$/.test(it.title || ''))
      .slice(0, 8)
      .map(it => ({ id: it.id, title: it.title }));

    // Highlighted live models available in this scope
    const liveModels = [];
    for (const pt of parts) {
      for (const m of pt.members) {
        if (m.representationType === 'model' && (m.modelKind === 'formula-model' || m.modelKind === 'boundary-model')) {
          if (!liveModels.some(x => x.id === m.id)) liveModels.push({ id: m.id, title: m.title, modelKind: m.modelKind, partId: pt.id });
        }
      }
    }

    return {
      scopeId,
      scopeName: scope.name,
      scopeDescription: scope.description,
      structureHead: headRevId || null,
      structureReason: headRev?.reason || '',
      totalAdopted: presences.items.length,
      openProposalCount: proposals.filter(p => p.status === 'open').length,
      correctionCount: surfacing.filter(s => s.kind === 'correction' || s.kind === 'counterexample').length,
      parts,
      partFlows: [...flowMap.values()],
      openQuestions,
      liveModels
    };
  }

  /**
   * M2 Live Universal Model Runner — executes real formula-models & boundary-models safely.
   */
  function runPresenceModel(presenceId, { versionId = null, scopeId = null, params = {} } = {}) {
    const detail = v4Store.index.getPresence(presenceId, { scopeId, versionId, rowLimit: 200 });
    if (!detail) {
      const err = new Error(`Presence not found: ${presenceId}`);
      err.status = 404;
      throw err;
    }
    const ver = detail.activeVersion;
    const rep = ver.representation;
    if (!rep || rep.type !== 'model') {
      const err = new Error(`Presence "${presenceId}" is not an executable model`);
      err.status = 422;
      throw err;
    }
    const epistemicLayer = classifyEpistemicLayer(ver, detail.surfacing || []);
    if (rep.modelKind === 'formula-model') {
      return {
        presenceId,
        versionId: ver.id,
        title: ver.title,
        modelKind: 'formula-model',
        epistemicLayer,
        evaluation: evaluateFormulaModel(rep.spec, params || {})
      };
    }
    if (rep.modelKind === 'boundary-model') {
      return {
        presenceId,
        versionId: ver.id,
        title: ver.title,
        modelKind: 'boundary-model',
        epistemicLayer,
        evaluation: evaluateBoundaryModel(rep.spec, params || {})
      };
    }
    return {
      presenceId,
      versionId: ver.id,
      title: ver.title,
      modelKind: rep.modelKind,
      epistemicLayer,
      evaluation: { modelKind: rep.modelKind, spec: rep.spec }
    };
  }

  /**
   * M2 Persist an immutable run snapshot and link it back to the source model.
   */
  async function saveModelRunSnapshot({ presenceId, versionId = null, scopeId = null, params = {}, author = 'local-researcher' } = {}) {
    assertIsolatedWrites();
    const runOut = runPresenceModel(presenceId, { versionId, scopeId, params });
    const ev = runOut.evaluation;
    const summaryText = runOut.modelKind === 'formula-model'
      ? (ev.outputs || []).slice(0, 6).map(o => `${o.label}=${o.current}${o.unit ? ` ${o.unit}` : ''}`).join('，')
      : runOut.modelKind === 'boundary-model'
        ? `${ev.selectedYear} 年边界对照：A(${ev.baseIds.length}) vs B(${ev.scopeIds.length})${ev.anyFlip ? ' · 发生方向翻转！' : ''}`
        : '运行快照';
    const created = await v4Store.createPresence({
      title: `运行快照 · ${runOut.title}`,
      body: `参数条件下的试算留档：${summaryText}`,
      author,
      scopeId: scopeId || undefined,
      representationType: 'model',
      representation: {
        type: 'model',
        modelKind: 'run',
        title: `运行快照 · ${runOut.title}`,
        bindings: [{ port: 'model', anchor: { presenceId, versionRef: { mode: 'exact', versionId: runOut.versionId }, locator: { kind: 'whole' } } }],
        spec: {
          type: 'run',
          engine: runOut.modelKind,
          modelRef: { presenceId, versionId: runOut.versionId },
          params,
          summary: summaryText,
          evaluation: ev,
          at: new Date().toISOString()
        }
      }
    });
    await v4Store.createParticipation({
      from: created.presence.id,
      to: presenceId,
      relationType: '运行快照:基于模型',
      lensId: 'flow',
      participationMode: 'historical-snapshot',
      dependency: true,
      dependencyDirection: 'from-depends-on-to',
      basis: summaryText
    });
    return { ...created, run: runOut };
  }

  /**
   * M2 Live Table Operator Workbench — runs real join/deflate/aggregate on real migrated datasets.
   */
  function runLiveTableOperator({ operator, leftPresenceId, rightPresenceId = null, column, valueColumn, indexColumn, on, baseIndex = 100, scopeId = null } = {}) {
    const leftDetail = v4Store.index.getPresence(leftPresenceId, { scopeId, rowLimit: 2000 });
    if (!leftDetail || leftDetail.activeVersion?.representation?.type !== 'dataset') {
      return { ok: false, blocked: true, code: 'DATASET_REQUIRED', message: '左侧请选择一张数据表。' };
    }
    const leftDs = leftDetail.activeVersion.representation;
    let rightDs = null;
    if (rightPresenceId) {
      const rightDetail = v4Store.index.getPresence(rightPresenceId, { scopeId, rowLimit: 2000 });
      if (!rightDetail || rightDetail.activeVersion?.representation?.type !== 'dataset') {
        return { ok: false, blocked: true, code: 'DATASET_REQUIRED', message: '右侧请选择一张数据表。' };
      }
      rightDs = rightDetail.activeVersion.representation;
    }
    try {
      if (operator === 'aggregate') {
        const res = opRegistry.execute('aggregate', {
          datasets: rightDs ? [leftDs, rightDs] : [leftDs],
          column: column || leftDs.columns.find(c => c.type === 'number')?.name,
          op: 'sum'
        });
        return { ok: true, operator, result: res };
      }
      if (operator === 'join') {
        const res = opRegistry.execute('join', { left: leftDs, right: rightDs, on: on || leftDs.keyColumn });
        return { ok: true, operator, result: res };
      }
      if (operator === 'deflate') {
        const res = opRegistry.execute('deflate', {
          dataset: leftDs,
          valueColumn: valueColumn || leftDs.columns.find(c => c.type === 'number')?.name,
          indexDataset: rightDs,
          indexColumn: indexColumn || rightDs?.columns.find(c => c.type === 'number')?.name,
          baseIndex,
          on: on || leftDs.keyColumn
        });
        return { ok: true, operator, result: res };
      }
      return { ok: false, blocked: true, code: 'UNKNOWN_OPERATOR', message: `不支持的算子：${operator}` };
    } catch (err) {
      return {
        ok: false,
        blocked: true,
        code: err?.code || 'OPERATOR_BLOCKED',
        message: err?.message || '算子护栏拦截了此操作'
      };
    }
  }

  /**
   * M2 "Since Last Visit" Return Digest (GPT: 一个月后重新打开时，知道之后发生了什么)
   */
  function getSinceLastVisit({ scopeId = null, sinceAt = null } = {}) {
    const events = v4Store.index.listEvents({ scopeId, limit: 25 })
      .filter(e => !sinceAt || String(e.at || '') > String(sinceAt));
    const surfacing = v4Store.index.getSurfacingLedger({ scopeId });
    const contexts = v4Store.index.listWorkingContexts(scopeId);
    const activeCorrections = surfacing.filter(s => s.kind === 'correction' || s.kind === 'counterexample');
    const openProposals = surfacing.filter(s => Boolean(s.proposalId));
    return {
      scopeId,
      sinceAt,
      newEventCount: events.length,
      recentEvents: events.slice(0, 10),
      activeCorrectionCount: activeCorrections.length,
      activeCorrections: activeCorrections.slice(0, 5),
      openProposalCount: openProposals.length,
      savedContexts: contexts.slice(0, 8)
    };
  }

  async function resetIsolatedWorkspace() {
    assertIsolatedWrites();
    if (!backupV3Dir) {
      const err = new Error('No read-only backup directory configured for isolated reset');
      err.status = 400;
      throw err;
    }
    const { openStore } = await import('../../runtime/store.js');
    const { transformV3StateToV4 } = await import('../store/migrate-v3.mjs');
    const v3Store = await openStore(backupV3Dir);
    const v3Rev = await v3Store.currentRevision();
    const { state: v3State } = await v3Store.readRevisionFrozen(v3Rev);
    const v4State = transformV3StateToV4(v3State, v3Rev);
    const curRev = await v4Store.currentRevision();
    const { revision: nextRev } = await v4Store.cas.commit(curRev, v4State, { type: 'reset-from-backup', sourceV3Revision: v3Rev });
    const rebuilt = await v4Store.rebuildIndex(nextRev, { forceRecreate: true });
    return { ok: true, revision: nextRev, counts: rebuilt.counts };
  }

  function search(opts = {}) {
    return v4Store.index.search({
      q: opts.q ?? '',
      scopeId: opts.scopeId || null,
      states: Array.isArray(opts.states) ? opts.states : null,
      includeCells: opts.includeCells !== false,
      limit: Math.min(100, Math.max(1, Number(opts.limit) || 30)),
      offset: Math.max(0, Number(opts.offset) || 0)
    });
  }

  function listPresences(opts = {}) {
    return v4Store.index.listPresences({
      scopeId: opts.scopeId || null,
      representation: opts.representation || null,
      legacyKind: opts.legacyKind || null,
      limit: Math.min(200, Math.max(1, Number(opts.limit) || 50)),
      offset: Math.max(0, Number(opts.offset) || 0)
    });
  }

  function getPresence(presenceId, opts = {}) {
    const detail = v4Store.index.getPresence(presenceId, {
      scopeId: opts.scopeId || null,
      versionId: opts.versionId || null,
      rowLimit: Math.min(200, Math.max(1, Number(opts.rowLimit) || 50)),
      rowOffset: Math.max(0, Number(opts.rowOffset) || 0)
    });
    if (!detail) return null;
    return {
      ...detail,
      epistemicLayer: classifyEpistemicLayer(detail.activeVersion, detail.surfacing || [])
    };
  }

  async function queryRows(presenceId, versionId, opts = {}) {
    return v4Store.queryDatasetRows(presenceId, versionId, {
      rowKey: opts.rowKey ?? null,
      filterText: opts.filterText ?? null,
      offset: Math.max(0, Number(opts.offset) || 0),
      limit: Math.min(200, Math.max(1, Number(opts.limit) || 50))
    });
  }

  function getGraph(presenceId, opts = {}) {
    return v4Store.index.traverseGraph(presenceId, {
      depth: Math.min(4, Math.max(1, Number(opts.depth) || 2)),
      maxNodes: Math.min(80, Math.max(5, Number(opts.maxNodes) || 36)),
      lensId: opts.lensId || null
    });
  }

  function getImpact(presenceId, opts = {}) {
    return v4Store.index.getImpact(presenceId, {
      changeType: opts.changeType || 'numeric-data-change'
    });
  }

  function getSurfacing(opts = {}) {
    const scopeId = opts.scopeId || null;
    const focusPresenceId = opts.focusPresenceId || null;
    const status = opts.status || 'open';
    return {
      scopeId,
      focusPresenceId,
      counts: v4Store.index.getSurfacingCounts(scopeId, focusPresenceId),
      items: v4Store.index.getSurfacingLedger({ scopeId, focusPresenceId, status })
    };
  }

  function getLineage(presenceId) {
    return v4Store.index.getIdentityLineage(presenceId);
  }

  function getProposals(opts = {}) {
    return v4Store.index.listProposals({
      scopeId: opts.scopeId || null,
      status: opts.status || null,
      limit: Math.min(200, Math.max(1, Number(opts.limit) || 50))
    });
  }

  function queryBitemporal(opts = {}) {
    return v4Store.index.queryBitemporal({
      scopeId: opts.scopeId || null,
      validAt: opts.validAt || null,
      releaseVintage: opts.releaseVintage || null,
      limit: Math.min(200, Math.max(1, Number(opts.limit) || 50)),
      offset: Math.max(0, Number(opts.offset) || 0)
    });
  }

  function listFixtures() {
    return FIXTURE_NAMES.map(name => {
      const fx = loadFixture(name);
      return {
        fixtureId: fx.fixtureId,
        domain: fx.domain,
        description: fx.description,
        scopeName: fx.scope?.name,
        counts: {
          presences: (fx.presences || []).length,
          participations: (fx.participations || []).length,
          identityAssertions: (fx.identityAssertions || []).length,
          surfacingItems: (fx.surfacingItems || []).length
        }
      };
    });
  }

  function getFixture(name) {
    const fx = loadFixture(name);
    if (!fx) return null;
    const impactDemo = fx.fixtureId === 'us-economy'
      ? {
          numericChange: computeFourTierImpact({
            sourcePresenceId: 'fx-us-va-table',
            changeType: 'numeric-data-change',
            participations: fx.participations,
            presencesById: new Map(fx.presences.map(p => [p.id, p]))
          }),
          caliberOnlyChange: computeFourTierImpact({
            sourcePresenceId: 'fx-us-va-table',
            changeType: 'caliber-prose-only-change',
            participations: fx.participations,
            presencesById: new Map(fx.presences.map(p => [p.id, p]))
          })
        }
      : null;
    const lineageDemo = fx.fixtureId === 'concresco-self'
      ? resolveIdentityLineage(fx.identityAssertions, 'fx-cc-monolith')
      : null;
    const surfacing = projectSurfacingLedger({
      scopeId: fx.scope?.id,
      presences: fx.presences || [],
      participations: fx.participations || [],
      proposals: fx.proposals || [],
      surfacingItems: fx.surfacingItems || []
    });
    return { ...fx, computed: { impactDemo, lineageDemo, surfacing } };
  }

  function mapLegacyRoute(raw) {
    const scopes = listScopes().map(s => s.id);
    return mapLegacyRouteToV4(raw, scopes);
  }

  /**
   * Execute guarded core operator / method-template evaluation for Act 3 & Act 5 sandboxes.
   */
  function evaluateSandbox(body = {}) {
    const { operator, args } = body;
    try {
      if (operator === 'demo:semantic-guard') {
        const econ = loadFixture('us-economy');
        const va = econ.presences.find(p => p.id === 'fx-us-va-table').versions[1].representation;
        const debt = econ.presences.find(p => p.id === 'fx-us-debt-stock').versions[0].representation;
        const share = econ.presences.find(p => p.id === 'fx-us-share-nonadd').versions[0].representation;
        if (args?.scenario === 'stock-plus-flow') {
          opRegistry.execute('aggregate', { datasets: [va, debt], column: 'manufacturing_va', op: 'sum' });
        } else if (args?.scenario === 'non-additive-share') {
          opRegistry.execute('aggregate', { datasets: [share], column: 'share_pct', op: 'sum' });
        } else if (args?.scenario === 'join-and-deflate') {
          const cpi = econ.presences.find(p => p.id === 'fx-us-cpi-table').versions[0].representation;
          const res = opRegistry.execute('deflate', {
            dataset: va,
            valueColumn: 'manufacturing_va',
            indexDataset: cpi,
            indexColumn: 'cpi',
            baseIndex: 100
          });
          return { ok: true, operator: 'deflate', result: res };
        }
        return { ok: true, result: null };
      }

      if (operator === 'demo:transfer-template') {
        const econ = loadFixture('us-economy');
        const clinic = loadFixture('physical-process');
        const template = econ.presences.find(p => p.id === 'fx-method-bottleneck-balance').versions[0].representation;
        const mapping = clinic.transferMapping;
        const premiseAssessments = args?.premiseAssessments || mapping.premiseAssessments;
        const portBindings = args?.portBindings || mapping.portBindings;
        const evalResult = opRegistry.execute('evaluate-method-template', {
          template,
          portBindings,
          premiseAssessments,
          computeFn: ports => ({
            net_backlog_delta: Number(ports.inflow) - Number(ports.capacity),
            price_clearing_signal: Number(ports.inflow) > Number(ports.capacity) ? 1.15 : 0
          })
        });
        return { ok: true, operator: 'evaluate-method-template', result: evalResult, template };
      }

      const result = opRegistry.execute(operator, args || {});
      return { ok: true, operator, result };
    } catch (err) {
      if (err instanceof SemanticGuardError || err?.code) {
        return {
          ok: false,
          blocked: true,
          code: err.code || 'OPERATOR_ERROR',
          message: err.message,
          details: err.details || null
        };
      }
      throw err;
    }
  }

  function listWorkingContexts(scopeId = null) {
    return v4Store.index.listWorkingContexts(scopeId);
  }

  function getWorkingContext(id) {
    return v4Store.index.getWorkingContext(id);
  }

  function assertIsolatedWrites() {
    if (!allowIsolatedWrites || isProductionPath()) {
      const err = new Error('Isolated write disabled on production workspace');
      err.status = 403;
      err.code = 'PROD_WRITE_BLOCKED';
      throw err;
    }
  }

  function listEquivalences(presenceId = null) {
    return v4Store.index.listAnchorEquivalences(presenceId);
  }

  function resolveAnchorQuery({ anchor, equivalenceId = null, purpose = 'read' } = {}) {
    if (anchor?.locator?.kind === 'participation:edge' || anchor?.locator?.kind === 'participation:participant') {
      const part = v4Store.index.getParticipationById(anchor.locator.participationId);
      const participationsById = new Map(part ? [[part.id, part]] : []);
      const pres = part?.reifiedPresenceId ? v4Store.index.getPresence(part.reifiedPresenceId) : null;
      const presencesById = new Map(pres ? [[pres.presence.id, pres]] : []);
      return resolveParticipationAnchor({ anchor, participationsById, presencesById });
    }
    const equivalences = v4Store.index.listAnchorEquivalences(anchor?.presenceId || null);
    return resolveAnchorWithEquivalence({
      anchor,
      equivalenceId,
      purpose,
      equivalences,
      versionLookup: a => {
        const p = v4Store.index.getPresence(a.presenceId, {
          scopeId: a.versionRef?.mode === 'adopted' ? a.versionRef.scopeId : null,
          versionId: a.versionRef?.mode === 'exact' ? a.versionRef.versionId : null,
          rowLimit: 2000
        });
        return p?.activeVersion || null;
      }
    });
  }

  function evaluateLiveModel({ spec, boundaryContract = null, purpose = 'accounting-compute' } = {}) {
    try {
      const equivalences = v4Store.index.listAnchorEquivalences();
      return evaluateLiveBoundModel({
        spec,
        boundaryContract,
        operatorRegistry: opRegistry,
        resolveBinding: binding => {
          const res = resolveAnchorWithEquivalence({
            anchor: binding.anchor,
            equivalenceId: binding.equivalenceId || null,
            equivalences,
            purpose: binding.role === 'accounting-input' ? purpose : 'read',
            versionLookup: a => {
              const p = v4Store.index.getPresence(a.presenceId, {
                scopeId: a.versionRef?.mode === 'adopted' ? a.versionRef.scopeId : null,
                versionId: a.versionRef?.mode === 'exact' ? a.versionRef.versionId : null,
                rowLimit: 2000
              });
              return p?.activeVersion || null;
            }
          });
          if (res.ok && binding.anchor?.locator?.kind === 'whole') {
            return { ...res, value: res.value?.representation || res.value };
          }
          return res;
        }
      });
    } catch (err) {
      if (err instanceof SemanticGuardError || err?.code) {
        return { ok: false, blocked: true, code: err.code, message: err.message, details: err.details || null };
      }
      throw err;
    }
  }

  function evaluateMethodTemplateDirect({ template, portBindings = {}, premiseAssessments = {}, mode = 'strict', counterfactualOverrides = {}, computeFn = null } = {}) {
    const fn = computeFn || (ports => ({
      net_backlog_delta: Number(ports.inflow ?? 0) - Number(ports.capacity ?? 0),
      price_clearing_signal: Number(ports.inflow ?? 0) > Number(ports.capacity ?? 0) ? 1.15 : 0
    }));
    return opRegistry.execute('evaluate-method-template', {
      template,
      portBindings,
      premiseAssessments,
      mode,
      counterfactualOverrides,
      computeFn: fn
    });
  }

  async function saveWorkingContext(rawCtx) {
    assertIsolatedWrites();
    const now = new Date().toISOString();
    const ctx = validateWithSchema(WorkingContextSchema, {
      ...rawCtx,
      id: rawCtx?.id || `ctx-${randomUUID().slice(0, 8)}`,
      createdAt: rawCtx?.createdAt || now,
      updatedAt: now
    }, 'WorkingContext');
    return v4Store.saveWorkingContext(ctx);
  }

  async function capturePresence(raw = {}) {
    assertIsolatedWrites();
    const now = new Date().toISOString();
    const pid = raw.id || `spark-${randomUUID().slice(0, 8)}`;
    const vid = `${pid}-v1`;
    const presence = validateWithSchema(PresenceSchema, {
      id: pid,
      maturity: raw.originAnchor ? 'observation' : 'spark',
      ...(raw.originAnchor ? { originAnchor: raw.originAnchor } : {}),
      createdAt: now,
      versions: [{
        id: vid,
        parent: null,
        title: typeof raw.title === 'string' ? raw.title : '',
        body: String(raw.body || ''),
        author: raw.author || 'local-researcher',
        at: now,
        representationType: 'document',
        representation: { type: 'document', body: String(raw.body || ''), format: 'plain' },
        changeKind: raw.originAnchor ? 'promotion' : 'initial'
      }],
      identityAssertionIds: []
    }, 'Presence');
    return v4Store.capturePresence(presence);
  }

  return {
    health,
    listScopes,
    getScope,
    getScopeAtlas,
    getSinceLastVisit,
    runPresenceModel,
    saveModelRunSnapshot,
    runLiveTableOperator,
    resetIsolatedWorkspace,
    search,
    listPresences,
    getPresence,
    queryRows,
    getGraph,
    getImpact,
    getSurfacing,
    getLineage,
    getProposals,
    queryBitemporal,
    listFixtures,
    getFixture,
    mapLegacyRoute,
    listEquivalences,
    resolveAnchor: resolveAnchorQuery,
    evaluateSandbox,
    evaluateLiveModel,
    evaluateMethodTemplate: evaluateMethodTemplateDirect,
    compareCompetingMechanisms,
    listWorkingContexts,
    getWorkingContext,
    saveWorkingContext,
    capturePresence,
    createPresence: input => { assertIsolatedWrites(); return v4Store.createPresence(input); },
    revisePresence: (id, input) => { assertIsolatedWrites(); return v4Store.revisePresence(id, input); },
    patchDatasetRows: (id, baseVer, mutations) => { assertIsolatedWrites(); return v4Store.patchDatasetRows(id, baseVer, mutations); },
    promoteAnchor: input => { assertIsolatedWrites(); return v4Store.promoteAnchor(input); },
    addAnchorEquivalence: input => { assertIsolatedWrites(); return v4Store.addAnchorEquivalence(input); },
    createParticipation: input => { assertIsolatedWrites(); return v4Store.createParticipation(input); },
    reifyParticipation: (id, input) => { assertIsolatedWrites(); return v4Store.reifyParticipation(id, input); },
    addIdentityAssertion: input => { assertIsolatedWrites(); return v4Store.addIdentityAssertion(input); },
    createProposal: input => { assertIsolatedWrites(); return v4Store.createProposal(input); },
    promoteWorkingContext: input => { assertIsolatedWrites(); return v4Store.promoteWorkingContextToProposal(input); },
    decideProposal: (id, input) => { assertIsolatedWrites(); return v4Store.decideProposal(id, input); },
    updateSurfacingStatus: (id, input) => { assertIsolatedWrites(); return v4Store.updateSurfacingStatus(id, input); }
  };
}
