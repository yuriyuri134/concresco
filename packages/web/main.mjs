import { apiGet, apiPost } from './api.mjs';
import { parseHash, writeHash } from './router.mjs';
import { createInitialState, pushPathStep, addLocalTrace, serializeWorkingContext } from './state.mjs';
import { renderTopBar, renderSearchOverlay } from './components/top-bar.mjs';
import { renderLeftRail, renderCanvas } from './components/canvas.mjs';
import { renderDrawer } from './components/drawer.mjs';

const state = createInitialState();

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

function renderAll() {
  renderTopBar(document.getElementById('top-bar'), state, actions);
  renderSearchOverlay(document.getElementById('search-results-panel'), state, actions);
  renderLeftRail(document.getElementById('left-rail'), state, actions);
  renderCanvas(document.getElementById('canvas'), state, actions);
  renderDrawer(document.getElementById('drawer'), state, actions);
}

async function refreshScopeData(scopeId) {
  const [scopeData, atlas, contextsRes, surfacingRes, sinceData] = await Promise.all([
    apiGet(`/scopes/${encodeURIComponent(scopeId)}`),
    apiGet(`/scopes/${encodeURIComponent(scopeId)}/atlas`),
    apiGet(`/contexts?scope=${encodeURIComponent(scopeId)}`),
    apiGet(`/surfacing?scope=${encodeURIComponent(scopeId)}`),
    apiGet(`/scopes/${encodeURIComponent(scopeId)}/since`)
  ]);
  state.scopeData = scopeData;
  state.atlas = atlas;
  state.savedContexts = contextsRes.contexts || [];
  state.surfacingCounts = surfacingRes.counts || { scopeTotal: scopeData.surfacing?.length || 0, workspaceTotal: 0 };
  state.sinceData = sinceData;
}

async function loadScope(scopeId, { showOverview = true, replaceHash = true } = {}) {
  state.fixtureId = null;
  state.fixtureData = null;
  state.scopeId = scopeId;
  state.tableOpResult = null;
  state.modelRunData = null;
  state.formulaParams = {};
  state.boundaryParams = {};
  state.selectedAnchor = null;
  state.selectedEdge = null;
  state.expandedProposalId = null;
  await refreshScopeData(scopeId);
  if (showOverview) {
    state.overviewMode = true;
    state.focusPresenceId = null;
    state.selectedVersionId = null;
    state.activeLens = 'flow';
    pushPathStep(state, `overview:${scopeId}`, state.atlas?.scopeName || scopeId, 'flow', true);
    writeHash(state, { replace: replaceHash });
    renderAll();
  }
}

async function loadModelRun(presenceId, versionId = null) {
  const detail = state.presenceDetail;
  const rep = detail?.activeVersion?.representation;
  if (!rep || rep.type !== 'model' || (rep.modelKind !== 'formula-model' && rep.modelKind !== 'boundary-model')) {
    state.modelRunData = null;
    return;
  }
  const params = rep.modelKind === 'formula-model' ? state.formulaParams : state.boundaryParams;
  state.modelRunData = await apiPost(`/presences/${encodeURIComponent(presenceId)}/run`, {
    versionId,
    scopeId: state.scopeId,
    params
  });
}

async function loadPresence(presenceId, versionId = null, { replaceHash = false, preferredLens = null } = {}) {
  state.fixtureId = null;
  state.fixtureData = null;
  state.overviewMode = false;
  state.focusPresenceId = presenceId;
  state.selectedVersionId = versionId;
  state.selectedAnchor = null;
  state.selectedEdge = null;
  state.tableOpResult = null;
  state.formulaParams = {};
  state.boundaryParams = {};

  const q = new URLSearchParams();
  if (state.scopeId) q.set('scope', state.scopeId);
  if (versionId) q.set('version', versionId);

  const [detail, graph, impact] = await Promise.all([
    apiGet(`/presences/${encodeURIComponent(presenceId)}?${q.toString()}`),
    apiGet(`/presences/${encodeURIComponent(presenceId)}/graph?depth=2&maxNodes=32`),
    apiGet(`/presences/${encodeURIComponent(presenceId)}/impact?changeType=${encodeURIComponent(state.impactChangeType)}`)
  ]);
  state.presenceDetail = detail;
  state.graphData = graph;
  state.impactData = impact;

  const targetScopeId = state.scopeId || detail.adoptedInScopes?.[0]?.scope_id || state.scopes[0]?.id;
  if (targetScopeId && (!state.scopeId || !state.atlas || state.atlas.scopeId !== targetScopeId)) {
    state.scopeId = targetScopeId;
    await refreshScopeData(targetScopeId);
  }

  const rep = detail.activeVersion?.representation || {};
  const isModel = rep.type === 'model' && (rep.modelKind === 'formula-model' || rep.modelKind === 'boundary-model');
  const isDataset = rep.type === 'dataset';
  if (preferredLens) {
    state.activeLens = preferredLens;
  } else if (isModel) {
    state.activeLens = 'model';
  } else if (isDataset) {
    state.activeLens = 'data';
  } else if (state.activeLens === 'transfer' || state.activeLens === 'model') {
    state.activeLens = 'read';
  }

  if (isModel) {
    await loadModelRun(presenceId, detail.activeVersion.id);
  } else {
    state.modelRunData = null;
  }

  // Ensure overview sits at root of pathStack when drilling in
  if (state.pathStack.length === 0 && state.atlas) {
    pushPathStep(state, `overview:${state.scopeId}`, state.atlas.scopeName, 'flow', true);
  }
  pushPathStep(state, presenceId, detail.activeVersion?.title || presenceId, state.activeLens, false);
  writeHash(state, { replace: replaceHash });
  renderAll();
}

async function loadFixture(fixtureId) {
  state.fixtureId = fixtureId;
  state.overviewMode = false;
  state.fixtureData = await apiGet(`/fixtures/${encodeURIComponent(fixtureId)}`);
  state.focusPresenceId = state.fixtureData.presences?.[0]?.id || null;
  state.selectedAnchor = null;
  state.activeLens = fixtureId === 'physical-process' ? 'transfer' : 'read';
  pushPathStep(state, `fixture:${fixtureId}`, state.fixtureData.scope?.name || fixtureId, state.activeLens, false);
  if (state.activeLens === 'transfer') {
    await actions.runTransferEvaluation(false);
  }
  writeHash(state);
  renderAll();
}

const actions = {
  async selectScope(scopeId) {
    state.pathStack = [];
    state.focusQuestion = '';
    await loadScope(scopeId, { showOverview: true, replaceHash: false });
  },
  async goOverview() {
    if (state.fixtureId) {
      await loadScope(state.scopeId || state.scopes[0]?.id, { showOverview: true, replaceHash: false });
      return;
    }
    state.overviewMode = true;
    state.activeLens = 'flow';
    state.selectedAnchor = null;
    state.selectedEdge = null;
    if (state.scopeId) {
      await refreshScopeData(state.scopeId);
      state.pathStack = [{ presenceId: `overview:${state.scopeId}`, title: state.atlas?.scopeName || state.scopeId, lens: 'flow', isOverview: true }];
    }
    writeHash(state);
    renderAll();
  },
  async zoomIntoPart(partId) {
    state.openPartIds.add(partId);
    const part = (state.atlas?.parts || []).find(p => p.id === partId);
    const entryId = part?.entryId || part?.members?.[0]?.id;
    if (entryId) {
      await loadPresence(entryId, null, { preferredLens: 'flow' });
    } else {
      renderLeftRail(document.getElementById('left-rail'), state, actions);
    }
  },
  togglePart(partId) {
    if (state.openPartIds.has(partId)) state.openPartIds.delete(partId);
    else state.openPartIds.add(partId);
    renderLeftRail(document.getElementById('left-rail'), state, actions);
  },
  setFocusQuestion(text) {
    state.focusQuestion = text;
    renderLeftRail(document.getElementById('left-rail'), state, actions);
    if (state.overviewMode) renderCanvas(document.getElementById('canvas'), state, actions);
  },
  async selectFixture(fixtureId) {
    await loadFixture(fixtureId);
  },
  selectFixturePresence(pid) {
    state.focusPresenceId = pid;
    state.selectedAnchor = null;
    renderAll();
  },
  async openPresence(pid, vid = null) {
    const targetId = pid || state.focusPresenceId;
    if (!targetId) return;
    await loadPresence(targetId, vid);
  },
  async openModel(modelId) {
    await loadPresence(modelId, null, { preferredLens: 'model' });
  },
  async openTransferLab() {
    state.activeLens = 'transfer';
    if (!state.transferResult) {
      await actions.runTransferEvaluation(false);
    }
    writeHash(state, { replace: true });
    renderAll();
  },
  async jumpToCrumb(pid) {
    if (pid.startsWith('fixture:')) await loadFixture(pid.slice(8));
    else if (pid.startsWith('overview:')) await actions.goOverview();
    else await loadPresence(pid);
  },
  async setLens(lens) {
    state.activeLens = lens;
    writeHash(state, { replace: true });
    if (lens === 'transfer' && !state.transferResult) {
      await actions.runTransferEvaluation(false);
    }
    if (lens === 'model' && state.focusPresenceId && !state.modelRunData) {
      await loadModelRun(state.focusPresenceId, state.selectedVersionId);
    }
    renderAll();
  },
  setMode(mode) {
    state.mode = mode;
    writeHash(state, { replace: true });
    renderAll();
  },
  openDrawerTab(tab) {
    state.drawerTab = tab;
    writeHash(state, { replace: true });
    renderAll();
  },
  async runSearch(q) {
    state.searchQuery = q;
    if (!q) {
      state.searchResult = null;
      renderAll();
      return;
    }
    const qs = new URLSearchParams({ q, limit: '25' });
    if (state.scopeId && !state.fixtureId) qs.set('scope', state.scopeId);
    state.searchResult = await apiGet(`/search?${qs.toString()}`);
    renderSearchOverlay(document.getElementById('search-results-panel'), state, actions);
  },
  closeSearch() {
    state.searchResult = null;
    renderSearchOverlay(document.getElementById('search-results-panel'), state, actions);
  },
  // Flow edge inspection & lazy reification
  selectEdge(edgeId) {
    const edges = state.graphData?.edges || state.presenceDetail?.participations || [];
    state.selectedEdge = edges.find(e => e.id === edgeId) || null;
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  closeEdgeInspector() {
    state.selectedEdge = null;
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  async reifySelectedEdge() {
    const edge = state.selectedEdge;
    if (!edge) return;
    if (edge.reifiedPresenceId) {
      await loadPresence(edge.reifiedPresenceId);
      return;
    }
    if (!state.health?.allowIsolatedWrites) {
      toast('当前为只读模式，无法独立展开关系对象');
      return;
    }
    const res = await apiPost(`/participations/${encodeURIComponent(edge.id)}/reify`, {
      title: `关系研究 · ${edge.relationType}`,
      body: `从对象关联中展开独立研究：${edge.basis || edge.conditions || edge.relationType}`
    });
    const newId = res.presence?.id || res.reifiedPresenceId;
    toast('已把这条关系展开为独立研究对象');
    if (newId) await loadPresence(newId);
  },
  // In-place prose / row inspection & promotion
  inspectProse(idx, text) {
    const pid = state.focusPresenceId;
    const vid = state.presenceDetail?.activeVersion?.id || 'head';
    state.selectedAnchor = {
      paraIndex: idx,
      label: `第 ${idx + 1} 段`,
      anchor: { presenceId: pid, versionRef: { mode: 'exact', versionId: vid }, locator: { kind: 'prose:quote', quote: text.slice(0, 80), quoteHash: '00000000' } },
      excerpt: text.slice(0, 180)
    };
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  inspectRow(rowKey, preview) {
    const pid = state.focusPresenceId;
    const vid = state.presenceDetail?.activeVersion?.id || 'head';
    state.selectedAnchor = {
      rowKey,
      label: `表格行 · ${rowKey}`,
      anchor: { presenceId: pid, versionRef: { mode: 'exact', versionId: vid }, locator: { kind: 'table:row', rowKey } },
      excerpt: preview
    };
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  closeInspector() {
    state.selectedAnchor = null;
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  async promoteSelectedAnchor() {
    if (!state.selectedAnchor) return;
    const anchor = state.selectedAnchor.anchor;
    const body = `从「${state.presenceDetail?.activeVersion?.title || anchor.presenceId}」（${state.selectedAnchor.label}）延伸：${state.selectedAnchor.excerpt}`;
    if (state.health?.allowIsolatedWrites) {
      const saved = await apiPost('/sandbox/capture', { title: '', body, originAnchor: anchor });
      state.promotedSparks.unshift(saved.presence);
    } else {
      state.promotedSparks.unshift({ id: `local-${Date.now()}`, title: '', body, originAnchor: anchor });
    }
    addLocalTrace(state, anchor.presenceId, 'promoted-anchor', `独立出新想法：${state.selectedAnchor.label}`);
    state.drawerTab = 'capture';
    toast('已独立为新想法，并保留回到原处的链接');
    renderAll();
  },
  // Zero-title quick capture & progressive spark revision
  async quickCapture(text) {
    if (state.health?.allowIsolatedWrites) {
      const saved = await apiPost('/sandbox/capture', { title: '', body: text });
      state.promotedSparks.unshift(saved.presence);
      toast('已随手记下（无标题，随时可再发展）');
    } else {
      state.promotedSparks.unshift({ id: `local-${Date.now()}`, title: '', body: text });
      toast('已暂存到当前会话');
    }
    renderDrawer(document.getElementById('drawer'), state, actions);
  },
  toggleSparkRevise(sparkId) {
    state.revisingSparkId = state.revisingSparkId === sparkId ? null : sparkId;
    renderDrawer(document.getElementById('drawer'), state, actions);
  },
  async submitSparkRevision(sparkId, title, body) {
    const res = await apiPost(`/presences/${encodeURIComponent(sparkId)}/revisions`, {
      title,
      body,
      note: '渐进补充发展（原始初稿仍完整保留）',
      changeKind: 'structure-change'
    });
    const idx = state.promotedSparks.findIndex(s => s.id === sparkId);
    if (idx >= 0) state.promotedSparks[idx] = res.presence;
    state.revisingSparkId = null;
    toast('已保存新版本，最初那句话仍在历史中');
    renderDrawer(document.getElementById('drawer'), state, actions);
  },
  flagCurrentTrace() {
    const target = state.focusPresenceId || `overview:${state.scopeId}`;
    addLocalTrace(state, target, 'question', '标记待核查疑点');
    toast('已挂上疑点标记（退回全景图仍会看到）');
    renderAll();
  },
  // Live Formula & Boundary Model Studio
  async setFormulaParam(paramId, value) {
    state.formulaParams = { ...state.formulaParams, [paramId]: value };
    state.mode = 'sandbox';
    await loadModelRun(state.focusPresenceId, state.selectedVersionId);
    renderCanvas(document.getElementById('canvas'), state, actions);
    renderTopBar(document.getElementById('top-bar'), state, actions);
  },
  async setBoundaryYear(year) {
    state.boundaryParams = { ...state.boundaryParams, year };
    state.mode = 'sandbox';
    await loadModelRun(state.focusPresenceId, state.selectedVersionId);
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  async toggleBoundaryEntity(entityId) {
    const curEv = state.modelRunData?.evaluation;
    const curScope = new Set(state.boundaryParams.scope || curEv?.scopeIds || []);
    if (curScope.has(entityId)) curScope.delete(entityId);
    else curScope.add(entityId);
    state.boundaryParams = { ...state.boundaryParams, scope: [...curScope] };
    state.mode = 'sandbox';
    await loadModelRun(state.focusPresenceId, state.selectedVersionId);
    if (state.modelRunData?.evaluation?.anyFlip) {
      addLocalTrace(state, state.focusPresenceId, 'boundary-flip', '切换边界后结论方向发生翻转');
    }
    renderCanvas(document.getElementById('canvas'), state, actions);
    renderLeftRail(document.getElementById('left-rail'), state, actions);
  },
  async resetModelParams() {
    state.formulaParams = {};
    state.boundaryParams = {};
    state.mode = 'adopted';
    await loadModelRun(state.focusPresenceId, state.selectedVersionId);
    toast('已还原默认条件，原件未受任何改动');
    renderAll();
  },
  async saveModelRun() {
    if (!state.health?.allowIsolatedWrites) {
      toast('当前为只读模式，无法保存运行快照');
      return;
    }
    const params = state.modelRunData?.modelKind === 'boundary-model' ? state.boundaryParams : state.formulaParams;
    const saved = await apiPost(`/presences/${encodeURIComponent(state.focusPresenceId)}/runs`, {
      versionId: state.selectedVersionId,
      scopeId: state.scopeId,
      params
    });
    const ev = saved.run?.evaluation;
    const shortNote = saved.run?.modelKind === 'boundary-model'
      ? `边界对照${ev?.anyFlip ? '（发生方向翻转）' : ''}`
      : `已保存试算快照`;
    addLocalTrace(state, state.focusPresenceId, 'sandbox-change', shortNote);
    await refreshScopeData(state.scopeId);
    toast('运行快照已保存，并已挂回全景图对应部分');
    renderAll();
  },
  toggleBoundary(dim, checked) {
    state.boundary[dim] = checked;
    state.mode = 'sandbox';
    if (state.focusPresenceId) {
      addLocalTrace(state, state.focusPresenceId, 'boundary-flip', `调整${dim === 'accounting' ? '统计范围' : '边界维度'}`);
    }
    renderAll();
  },
  // Live Semantic Guard Workbench
  async runSemanticGuardTest(scenario) {
    state.tableOpResult = await apiPost('/sandbox/evaluate', {
      operator: 'demo:semantic-guard',
      args: { scenario }
    });
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  // Transfer Lab (3-tier premise gating + counterfactual promotion block)
  async setTransferMode(mode) {
    state.transferMode = mode;
    state.transferPromoError = null;
    await actions.runTransferEvaluation();
  },
  setTransferRationale(val) {
    state.transferRationale = val;
  },
  async updateTransferPremise(premiseId, status) {
    state.transferPremises[premiseId] = { ...state.transferPremises[premiseId], status };
    state.transferPromoError = null;
    await actions.runTransferEvaluation();
  },
  async runTransferEvaluation(doRender = true) {
    const fx = await apiGet('/fixtures/us-economy');
    const clinic = await apiGet('/fixtures/physical-process');
    const template = fx.presences.find(p => p.id === 'fx-method-bottleneck-balance').versions[0].representation;
    const counterfactualOverrides = state.transferMode === 'counterfactual-override'
      ? { 'price-clearing': { rationale: state.transferRationale || '反事实假设推演' } }
      : {};
    state.transferResult = await apiPost('/compute/method-template', {
      template,
      portBindings: clinic.transferMapping.portBindings,
      premiseAssessments: state.transferPremises,
      mode: state.transferMode,
      counterfactualOverrides
    });
    if (doRender) renderAll();
  },
  async testPromoteCounterfactual() {
    if (!state.transferResult) return;
    if (!state.health?.allowIsolatedWrites) {
      state.transferPromoError = '反事实推演结果带有「不可直接采纳为事实」约束，已拦截直接采纳。';
      renderCanvas(document.getElementById('canvas'), state, actions);
      return;
    }
    try {
      const ctxSaved = await apiPost('/contexts', serializeWorkingContext(state));
      await apiPost(`/contexts/${encodeURIComponent(ctxSaved.context.id)}/promote`, {
        targetScopeId: state.scopeId || state.scopes[0]?.id,
        title: '尝试直接采纳反事实结果',
        evaluationResults: [state.transferResult]
      });
    } catch (err) {
      state.transferPromoError = err.message || '已拦截将反事实推演结果直接采纳为事实。';
      toast('护栏已拦截直接采纳反事实结果');
      renderCanvas(document.getElementById('canvas'), state, actions);
    }
  },
  // Bitemporal impact
  async setImpactChangeType(changeType) {
    state.impactChangeType = changeType;
    if (state.focusPresenceId) {
      state.impactData = await apiGet(`/presences/${encodeURIComponent(state.focusPresenceId)}/impact?changeType=${encodeURIComponent(changeType)}`);
    }
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  // Real Human Proposal / Bundle Adjudication (inside isolated preview copy)
  toggleProposalExpand(propId) {
    state.expandedProposalId = state.expandedProposalId === propId ? null : propId;
    renderDrawer(document.getElementById('drawer'), state, actions);
  },
  async decideProposal(propId, decision) {
    try {
      await apiPost(`/proposals/${encodeURIComponent(propId)}/decide`, {
        decision,
        actor: { id: 'local-researcher', role: 'human', scopes: ['read', 'write', 'adopt'] },
        reason: decision === 'adopted' ? '在活现场审阅后由人类采纳' : '暂保留为独立分支供对照'
      });
      toast(decision === 'adopted' ? '已采纳并更新当前空间！' : '已保留为分支，原采用版不变');
      state.expandedProposalId = null;
      await refreshScopeData(state.scopeId);
      if (!state.overviewMode && state.focusPresenceId) {
        await loadPresence(state.focusPresenceId, null, { replaceHash: true });
      } else {
        renderAll();
      }
    } catch (err) {
      toast(`裁决失败：${err.message}`);
    }
  },
  async resetIsolatedWorkspace() {
    try {
      await apiPost('/sandbox/reset', {});
      toast('隔离预览库已重置回原始只读备份状态');
      state.promotedSparks = [];
      state.tracesByNode = {};
      state.expandedProposalId = null;
      await loadScope(state.scopeId || state.scopes[0]?.id, { showOverview: true, replaceHash: true });
    } catch (err) {
      toast(`重置失败：${err.message}`);
    }
  },
  // WorkingContext Save / Share / Restore
  async saveAndShareContext() {
    if (!state.health?.allowIsolatedWrites) {
      navigator.clipboard?.writeText(location.href).catch(() => {});
      toast('已复制当前现场链接');
      return;
    }
    const payload = serializeWorkingContext(state);
    const saved = await apiPost('/contexts', payload);
    state.savedContextId = saved.context.id;
    state.savedContexts = [saved.context, ...state.savedContexts.filter(c => c.id !== saved.context.id)];
    writeHash(state, { replace: true });
    navigator.clipboard?.writeText(location.href).catch(() => {});
    state.drawerTab = 'return';
    toast('已保存当前研究现场并复制分享链接');
    renderAll();
  },
  async restoreSavedContext(id) {
    const ctx = await apiGet(`/contexts/${encodeURIComponent(id)}`);
    state.savedContextId = ctx.id;
    state.mode = ctx.mode || 'adopted';
    state.focusQuestion = ctx.question || '';
    state.activeLens = ctx.activeLens || 'flow';
    if (ctx.scopeId) await loadScope(ctx.scopeId, { showOverview: !ctx.focusAnchor?.presenceId, replaceHash: true });
    if (Array.isArray(ctx.pathStack)) state.pathStack = ctx.pathStack.map(s => ({ presenceId: s.presenceId, title: s.label || s.presenceId, lens: s.lens, isOverview: String(s.presenceId).startsWith('overview:') }));
    if (ctx.focusAnchor?.presenceId) {
      await loadPresence(ctx.focusAnchor.presenceId, ctx.focusAnchor.versionRef?.versionId || null, { replaceHash: true, preferredLens: ctx.activeLens });
    }
    toast('已恢复研究现场');
  }
};

async function handleLegacyIfNeeded(route) {
  if (!route.legacyRead && !route.legacyRecord) return route;
  const mapped = await apiGet(`/route-map?raw=${encodeURIComponent(location.hash)}`);
  history.replaceState(history.state, '', mapped.route);
  toast('已把旧书签无缝切换到新对象活现场');
  return parseHash();
}

async function boot() {
  const [health, scopesRes, fixturesRes] = await Promise.all([
    apiGet('/health'),
    apiGet('/scopes'),
    apiGet('/fixtures')
  ]);
  state.health = health;
  state.scopes = scopesRes.scopes || [];
  state.fixtures = fixturesRes.fixtures || [];

  let route = await handleLegacyIfNeeded(parseHash());
  if (route.drawerTab) state.drawerTab = route.drawerTab;
  if (route.mode) state.mode = route.mode;

  if (route.contextId) {
    await actions.restoreSavedContext(route.contextId);
    return;
  }
  if (route.fixtureId) {
    await loadFixture(route.fixtureId);
    return;
  }
  if (route.scopeId) {
    await loadScope(route.scopeId, { showOverview: route.overview || !route.focusPresenceId, replaceHash: true });
    if (route.focusPresenceId) {
      await loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true, preferredLens: route.activeLens });
    }
    return;
  }
  if (route.focusPresenceId) {
    await loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true, preferredLens: route.activeLens });
    return;
  }
  if (state.scopes.length > 0) {
    // Default to the richest scope by adopted item count (zero domain hardcoding)
    const preferred = [...state.scopes].sort((a, b) => (b.pointerCount || b.adoptedCount || 0) - (a.pointerCount || a.adoptedCount || 0))[0];
    await loadScope(preferred.id, { showOverview: true, replaceHash: true });
  }
}

window.addEventListener('hashchange', async () => {
  const route = await handleLegacyIfNeeded(parseHash());
  if (route.scopeId && route.scopeId !== state.scopeId) {
    await loadScope(route.scopeId, { showOverview: route.overview || !route.focusPresenceId, replaceHash: true });
  } else if (route.overview && route.scopeId) {
    await loadScope(route.scopeId, { showOverview: true, replaceHash: true });
    return;
  }
  if (route.focusPresenceId && (route.focusPresenceId !== state.focusPresenceId || route.versionId !== state.selectedVersionId || state.overviewMode)) {
    await loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true, preferredLens: route.activeLens });
  }
});

boot().catch(err => {
  document.getElementById('canvas').innerHTML = `<div class="card" style="border-color:var(--crimson);color:var(--crimson)"><strong>启动失败：</strong>${err.message}</div>`;
  console.error(err);
});
