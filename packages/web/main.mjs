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
  toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function renderAll() {
  renderTopBar(document.getElementById('top-bar'), state, actions);
  renderSearchOverlay(document.getElementById('search-results-panel'), state, actions);
  renderLeftRail(document.getElementById('left-rail'), state, actions);
  renderCanvas(document.getElementById('canvas'), state, actions);
  renderDrawer(document.getElementById('drawer'), state, actions);
}

async function loadScope(scopeId, { keepFocus = false } = {}) {
  state.fixtureId = null;
  state.fixtureData = null;
  state.scopeId = scopeId;
  state.sandboxGuardResult = null;
  const [scopeData, contextsRes, surfacingRes] = await Promise.all([
    apiGet(`/scopes/${encodeURIComponent(scopeId)}`),
    apiGet(`/contexts?scope=${encodeURIComponent(scopeId)}`),
    apiGet(`/surfacing?scope=${encodeURIComponent(scopeId)}`)
  ]);
  state.scopeData = scopeData;
  state.surfacingCounts = surfacingRes.counts || null;
  state.savedContexts = contextsRes.contexts || [];
  if (!keepFocus) {
    const first = state.scopeData?.presences?.items?.[0];
    if (first) await loadPresence(first.id, null, { replaceHash: true });
  }
}

async function loadPresence(presenceId, versionId = null, { replaceHash = false } = {}) {
  state.fixtureId = null;
  state.fixtureData = null;
  state.focusPresenceId = presenceId;
  state.selectedVersionId = versionId;
  state.selectedAnchor = null;
  state.sandboxParams = {};
  const q = new URLSearchParams();
  if (state.scopeId) q.set('scope', state.scopeId);
  if (versionId) q.set('version', versionId);
  const [detail, graph, impact] = await Promise.all([
    apiGet(`/presences/${encodeURIComponent(presenceId)}?${q.toString()}`),
    apiGet(`/presences/${encodeURIComponent(presenceId)}/graph?depth=2&maxNodes=24`),
    apiGet(`/presences/${encodeURIComponent(presenceId)}/impact?changeType=${encodeURIComponent(state.impactChangeType)}`)
  ]);
  state.presenceDetail = detail;
  state.graphData = graph;
  state.impactData = impact;
  if (!state.scopeId && detail.adoptedInScopes?.[0]) {
    state.scopeId = detail.adoptedInScopes[0].scope_id;
    state.scopeData = await apiGet(`/scopes/${encodeURIComponent(state.scopeId)}`);
  }
  pushPathStep(state, presenceId, detail.activeVersion?.title || presenceId, state.activeLens);
  writeHash(state, { replace: replaceHash });
  renderAll();
}

async function loadFixture(fixtureId) {
  state.fixtureId = fixtureId;
  state.fixtureData = await apiGet(`/fixtures/${encodeURIComponent(fixtureId)}`);
  state.focusPresenceId = state.fixtureData.presences?.[0]?.id || null;
  state.selectedAnchor = null;
  pushPathStep(state, `fixture:${fixtureId}`, state.fixtureData.scope?.name || fixtureId, state.activeLens);
  if (fixtureId === 'physical-process') {
    state.activeLens = 'transfer';
    await actions.runTransferEvaluation(false);
  }
  writeHash(state);
  renderAll();
}

const actions = {
  async selectScope(scopeId) {
    state.pathStack = [];
    if (state.activeLens === 'transfer') state.activeLens = 'flow';
    await loadScope(scopeId);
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
    await loadPresence(pid, vid);
  },
  async jumpToCrumb(pid) {
    if (pid.startsWith('fixture:')) {
      await loadFixture(pid.slice(8));
      return;
    }
    await loadPresence(pid);
  },
  setLens(lens) {
    state.activeLens = lens;
    writeHash(state, { replace: true });
    if (lens === 'transfer' && !state.transferResult) {
      actions.runTransferEvaluation();
      return;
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
  inspectProse(idx, text) {
    const pid = state.focusPresenceId;
    const vid = state.presenceDetail?.activeVersion?.id || 'head';
    state.selectedAnchor = {
      paraIndex: idx,
      anchor: { presenceId: pid, versionRef: { mode: 'exact', versionId: vid }, locator: { kind: 'prose:quote', quote: text.slice(0, 80), quoteHash: '00000000' } },
      uri: `concresco://workspace/presence/${pid}@${vid}#prose:quote:p${idx}`,
      excerpt: text,
      meta: `段落 #${idx + 1} · 可升格为带 originAnchor 的独立 Presence`
    };
    renderAll();
  },
  inspectRow(rowKey, preview) {
    const pid = state.focusPresenceId;
    const vid = state.presenceDetail?.activeVersion?.id || 'head';
    state.selectedAnchor = {
      rowKey,
      anchor: { presenceId: pid, versionRef: { mode: 'exact', versionId: vid }, locator: { kind: 'table:row', rowKey } },
      uri: `concresco://workspace/presence/${pid}@${vid}#table:row:${encodeURIComponent(rowKey)}`,
      excerpt: preview,
      meta: `稳定主键行 rowKey=${rowKey} · 即使重排或新增列也不漂移`
    };
    renderAll();
  },
  inspectEdge(edgeId, desc) {
    const pid = state.focusPresenceId;
    state.selectedAnchor = {
      edgeId,
      anchor: { presenceId: pid, versionRef: { mode: 'head' }, locator: { kind: 'participation:edge', participationId: edgeId } },
      uri: `concresco://workspace/presence/${pid}@head#participation:edge:${encodeURIComponent(edgeId)}`,
      excerpt: desc,
      meta: `多元参与边 ${edgeId} · 支持按需惰性升格为独立 Presence`
    };
    renderAll();
  },
  closeInspector() {
    state.selectedAnchor = null;
    renderAll();
  },
  async promoteSelectedAnchor() {
    if (!state.selectedAnchor) return;
    const anchor = state.selectedAnchor.anchor;
    const body = `从 ${anchor.presenceId} (${anchor.locator.kind}) 升格：${state.selectedAnchor.excerpt.slice(0, 140)}`;
    if (state.health?.allowIsolatedWrites) {
      const saved = await apiPost('/sandbox/capture', { title: '', body, originAnchor: anchor });
      state.promotedSparks.unshift(saved.presence);
    } else {
      state.promotedSparks.unshift({ id: `local-${Date.now()}`, maturity: 'observation', title: '', body, originAnchor: anchor });
    }
    addLocalTrace(state, anchor.presenceId, 'promoted-anchor', `升格局部锚点 ${anchor.locator.kind}`);
    state.drawerTab = 'capture';
    toast('已升格为带 originAnchor 的独立对象');
    renderAll();
  },
  async quickCapture(text) {
    if (state.health?.allowIsolatedWrites) {
      const saved = await apiPost('/sandbox/capture', { title: '', body: text });
      state.promotedSparks.unshift(saved.presence);
      toast('已零标题随手留痕（写入隔离 v4 副本）');
    } else {
      state.promotedSparks.unshift({ id: `spark-local-${Date.now()}`, maturity: 'spark', title: '', body: text });
      toast('已留痕到前端沙盒');
    }
    renderAll();
  },
  flagCurrentTrace() {
    if (!state.focusPresenceId) return;
    addLocalTrace(state, state.focusPresenceId, 'question', '标记本地疑点/待验证项');
    toast('已在当前节点挂上本地痕迹徽章（退回上层仍可见）');
    renderAll();
  },
  toggleBoundary(dim, checked) {
    state.boundary[dim] = checked;
    state.mode = 'sandbox';
    addLocalTrace(state, state.focusPresenceId, 'boundary-flip', `切换边界 ${dim}=${checked}`);
    renderAll();
  },
  setSandboxParam(paramId, value) {
    state.sandboxParams[paramId] = value;
    state.mode = 'sandbox';
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  resetSandbox() {
    state.sandboxParams = {};
    state.sandboxGuardResult = null;
    state.boundary = { attention: true, composition: true, accounting: true, causal: true, temporal: true };
    state.mode = 'adopted';
    toast('沙盒已重置，原件未受任何影响');
    renderAll();
  },
  async runSemanticGuardTest(scenario) {
    state.sandboxGuardResult = await apiPost('/sandbox/evaluate', {
      operator: 'demo:semantic-guard',
      args: { scenario }
    });
    renderCanvas(document.getElementById('canvas'), state, actions);
  },
  async updateTransferPremise(premiseId, status) {
    state.transferPremises[premiseId] = { ...state.transferPremises[premiseId], status };
    await actions.runTransferEvaluation();
  },
  async runTransferEvaluation(doRender = true) {
    state.transferResult = await apiPost('/sandbox/evaluate', {
      operator: 'demo:transfer-template',
      args: { premiseAssessments: state.transferPremises }
    });
    if (doRender) renderAll();
  },
  async setImpactChangeType(changeType) {
    state.impactChangeType = changeType;
    if (state.focusPresenceId) {
      state.impactData = await apiGet(`/presences/${encodeURIComponent(state.focusPresenceId)}/impact?changeType=${encodeURIComponent(changeType)}`);
    }
    renderAll();
  },
  async saveAndShareContext() {
    if (!state.health?.allowIsolatedWrites) {
      toast('当前为只读模式，仅复制当前 URL 哈希');
      navigator.clipboard?.writeText(location.href).catch(() => {});
      return;
    }
    const payload = serializeWorkingContext(state);
    const saved = await apiPost('/contexts', payload);
    state.savedContextId = saved.context.id;
    state.savedContexts = [saved.context, ...state.savedContexts.filter(c => c.id !== saved.context.id)];
    writeHash(state, { replace: true });
    navigator.clipboard?.writeText(location.href).catch(() => {});
    state.drawerTab = 'context';
    toast(`已保存工作境 ${saved.context.id} 并更新可分享链接`);
    renderAll();
  },
  async restoreSavedContext(id) {
    const ctx = await apiGet(`/contexts/${encodeURIComponent(id)}`);
    state.savedContextId = ctx.id;
    state.mode = ctx.mode || 'adopted';
    state.activeLens = ctx.activeLens || 'flow';
    if (ctx.scopeId) await loadScope(ctx.scopeId, { keepFocus: true });
    if (Array.isArray(ctx.pathStack)) state.pathStack = ctx.pathStack.map(s => ({ presenceId: s.presenceId, title: s.label || s.presenceId, lens: s.lens }));
    if (ctx.focusAnchor?.presenceId) await loadPresence(ctx.focusAnchor.presenceId, ctx.focusAnchor.versionRef?.versionId || null, { replaceHash: true });
    toast(`已恢复工作境 ${ctx.id}`);
  }
};

async function boot() {
  const [health, scopesRes, fixturesRes] = await Promise.all([
    apiGet('/health'),
    apiGet('/scopes'),
    apiGet('/fixtures')
  ]);
  state.health = health;
  state.scopes = scopesRes.scopes || [];
  state.fixtures = fixturesRes.fixtures || [];

  const route = parseHash();
  // Legacy bookmark route compatibility (Counterexample #7)
  if (route.legacyRead || route.legacyRecord) {
    const mapped = await apiGet(`/route-map?raw=${encodeURIComponent(location.hash)}`);
    history.replaceState(history.state, '', mapped.route);
    const updated = parseHash();
    Object.assign(route, updated);
    toast(`已无损映射旧书签 → ${mapped.route}`);
  }

  if (route.drawerTab) state.drawerTab = route.drawerTab;
  if (route.activeLens) state.activeLens = route.activeLens;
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
    await loadScope(route.scopeId, { keepFocus: Boolean(route.focusPresenceId) });
    if (route.focusPresenceId) await loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true });
    return;
  }
  if (route.focusPresenceId) {
    await loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true });
    return;
  }
  if (state.scopes.length > 0) {
    await loadScope(state.scopes[0].id);
  }
}

window.addEventListener('hashchange', async () => {
  const route = parseHash();
  if (route.legacyRead || route.legacyRecord) {
    const mapped = await apiGet(`/route-map?raw=${encodeURIComponent(location.hash)}`);
    history.replaceState(history.state, '', mapped.route);
    const updated = parseHash();
    if (updated.activeLens) state.activeLens = updated.activeLens;
    if (updated.scopeId) {
      await loadScope(updated.scopeId, { keepFocus: Boolean(updated.focusPresenceId) });
    }
    if (updated.focusPresenceId) {
      await loadPresence(updated.focusPresenceId, updated.versionId, { replaceHash: true });
    }
    toast(`已无损映射旧书签 → ${mapped.route}`);
    return;
  }
  if (route.focusPresenceId && route.focusPresenceId !== state.focusPresenceId) {
    loadPresence(route.focusPresenceId, route.versionId, { replaceHash: true });
  }
});

boot().catch(err => {
  document.getElementById('canvas').innerHTML = `<div class="card" style="border-color:var(--danger);color:var(--danger)"><strong>启动失败：</strong>${err.message}</div>`;
  console.error(err);
});
