/**
 * Concresco Living Object Canvas State (WorkingContext)
 * Tracks structural atlas, focus question, macro/micro pathStack (up to 20 layers),
 * pinned local experiment/spark traces that survive zooming back to overview,
 * live model scenario params, 5D orthogonal boundary toggles, and transfer mode.
 */

export function createInitialState() {
  return {
    health: null,
    scopes: [],
    fixtures: [],
    scopeId: null,
    scopeData: null,
    atlas: null,
    sinceData: null,
    surfacingCounts: { scopeTotal: 0, workspaceTotal: 0, focusTotal: 0 },
    focusQuestion: '',
    openPartIds: new Set(),
    overviewMode: true, // true when viewing the macro Structural Atlas Map
    fixtureId: null,
    fixtureData: null,
    focusPresenceId: null,
    selectedVersionId: null,
    presenceDetail: null,
    graphData: null,
    impactData: null,
    impactChangeType: 'numeric-data-change',
    activeLens: 'flow', // flow | read | model | data | bitemporal | transfer
    mode: 'adopted', // adopted | sandbox | snapshot
    drawerTab: 'surfacing', // surfacing | capture | return
    savedContextId: null,
    savedContexts: [],
    pathStack: [], // [{ presenceId, title, lens, isOverview? }]
    tracesByNode: {}, // { [presenceIdOrPartId]: [{ kind, summary, at }] }
    selectedAnchor: null,
    selectedEdge: null,
    promotedSparks: [],
    // Live Model Studio state
    modelRunData: null,
    formulaParams: {},
    boundaryParams: {}, // { base: [], scope: [], year, metric }
    // 5D Orthogonal Boundary toggles
    boundary: {
      attention: true,
      composition: true,
      accounting: true,
      causal: true,
      temporal: true
    },
    tableOpResult: null,
    tableOpLeftId: '',
    tableOpRightId: '',
    // Method Transfer & 3-tier Premise Gating Lab
    transferMode: 'strict', // strict | counterfactual-override
    transferPremises: {
      'flow-conservation': { status: 'satisfied', reason: '到达与接诊均为「人/小时」同单位同时间尺度流量' },
      'price-clearing': { status: 'violated', reason: '急诊挂号费固定且按危重程度刚性分诊，不存在价格自动出清机制' }
    },
    transferRationale: '假设高峰期引入动态分诊费做反事实推演',
    transferResult: null,
    transferPromoError: null,
    // Adjudication expansion state
    expandedProposalId: null,
    // Search overlay
    searchQuery: '',
    searchResult: null
  };
}

export function pushPathStep(state, id, title, lens, isOverview = false) {
  const existingIdx = state.pathStack.findIndex(s => s.presenceId === id);
  if (existingIdx >= 0) {
    state.pathStack = state.pathStack.slice(0, existingIdx + 1);
    return;
  }
  const next = [...state.pathStack, { presenceId: id, title: title || id, lens, isOverview }];
  state.pathStack = next.length > 20 ? next.slice(next.length - 20) : next;
}

export function addLocalTrace(state, nodeId, kind, summary) {
  if (!nodeId) return;
  const list = state.tracesByNode[nodeId] || [];
  state.tracesByNode[nodeId] = [...list, { kind, summary, at: new Date().toISOString() }];
  // Also propagate trace badge up to the containing subsystem part so zooming out keeps it visible!
  if (state.atlas?.parts) {
    for (const pt of state.atlas.parts) {
      if ((pt.members || []).some(m => m.id === nodeId) || pt.entryId === nodeId) {
        const pList = state.tracesByNode[`part:${pt.id}`] || [];
        if (!pList.some(x => x.summary === summary)) {
          state.tracesByNode[`part:${pt.id}`] = [...pList, { kind, summary, at: new Date().toISOString(), fromNodeId: nodeId }];
        }
      }
    }
  }
}

export function serializeWorkingContext(state) {
  return {
    id: state.savedContextId || undefined,
    name: state.overviewMode
      ? `${state.scopeData?.scope?.name || '对象'} · 全景`
      : (state.presenceDetail?.activeVersion?.title || state.scopeData?.scope?.name || '工作境快照'),
    question: state.focusQuestion || '',
    mode: state.mode,
    scopeId: state.scopeId || undefined,
    focusAnchor: !state.overviewMode && state.focusPresenceId
      ? {
          presenceId: state.focusPresenceId,
          versionRef: state.selectedVersionId ? { mode: 'exact', versionId: state.selectedVersionId } : { mode: 'head' },
          locator: { kind: 'whole' }
        }
      : undefined,
    selectedAnchors: state.selectedAnchor ? [state.selectedAnchor.anchor] : [],
    boundary: {
      attention: { includedPresenceIds: state.boundary.attention ? [state.focusPresenceId].filter(Boolean) : [], note: '' },
      composition: { includedPartIds: state.boundary.composition ? [state.focusPresenceId].filter(Boolean) : [], excludedPartIds: [] },
      accounting: { includedPresenceIds: state.boundary.accounting ? [state.focusPresenceId].filter(Boolean) : [], excludedPresenceIds: [], stockFlowRule: 'strict', blockNonAdditive: true },
      causal: { includedMechanismIds: state.boundary.causal ? [state.focusPresenceId].filter(Boolean) : [], activeChannelIds: [], assumptions: [] },
      temporal: { mode: state.mode === 'snapshot' ? 'pinned-vintage' : 'latest-adopted' }
    },
    activeLens: ['flow', 'read', 'data', 'bitemporal', 'competing', 'transfer'].includes(state.activeLens) ? state.activeLens : 'flow',
    sandboxOverrides: state.formulaParams || {},
    pathStack: state.pathStack.map(s => ({ presenceId: s.presenceId, label: s.title, lens: s.lens })),
    traces: Object.entries(state.tracesByNode).flatMap(([nodePresenceId, items]) =>
      items.map((it, idx) => ({
        id: `tr-${nodePresenceId}-${idx}`,
        nodePresenceId,
        kind: ['sandbox-change', 'question', 'counterexample', 'promoted-anchor', 'boundary-flip'].includes(it.kind) ? it.kind : 'sandbox-change',
        summary: it.summary,
        createdAt: it.at
      }))
    )
  };
}
