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
  compareCompetingMechanisms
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

export function createV4Service(v4Store, { allowIsolatedWrites = true } = {}) {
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
      allowIsolatedWrites: Boolean(allowIsolatedWrites && !isProductionPath())
    };
  }

  function listScopes() {
    return v4Store.index.listScopes();
  }

  function getScope(scopeId) {
    const scope = v4Store.index.getScope(scopeId);
    if (!scope) return null;
    const presences = v4Store.index.listPresences({ scopeId, limit: 200 });
    const surfacing = v4Store.index.getSurfacingLedger({ scopeId });
    const proposals = v4Store.index.listProposals({ scopeId, limit: 50 });
    const events = v4Store.index.listEvents({ scopeId, limit: 30 });
    return { scope, presences, surfacing, proposals, events };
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
    return v4Store.index.getPresence(presenceId, {
      scopeId: opts.scopeId || null,
      versionId: opts.versionId || null,
      rowLimit: Math.min(200, Math.max(1, Number(opts.rowLimit) || 50)),
      rowOffset: Math.max(0, Number(opts.rowOffset) || 0)
    });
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
