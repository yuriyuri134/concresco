/**
 * Living Object Canvas State Store (WorkingContext)
 * Keeps pathStack (up to 20 levels), tracesByNode, 5D boundary toggles,
 * sandbox overrides, and promoted anchor cards cleanly separated from authoritative records.
 */

export function createInitialState() {
  return {
    health: null,
    scopes: [],
    fixtures: [],
    scopeId: null,
    scopeData: null,
    fixtureId: null,
    fixtureData: null,
    focusPresenceId: null,
    selectedVersionId: null,
    presenceDetail: null,
    graphData: null,
    impactData: null,
    impactChangeType: 'numeric-data-change',
    activeLens: 'flow', // flow | read | data | bitemporal | competing | transfer
    mode: 'adopted', // adopted | sandbox | snapshot | compare
    drawerTab: 'surfacing', // surfacing | capture | context
    drawerOpen: true,
    savedContextId: null,
    savedContexts: [],
    pathStack: [], // [{ presenceId, title, lens }] max 20
    tracesByNode: {}, // { [presenceId]: [{ kind, summary, at }] }
    selectedAnchor: null, // Act 2 in-place inspected anchor
    promotedSparks: [], // Act 4 promoted anchors / quick captures in current session
    boundary: {
      attention: true,
      composition: true,
      accounting: true,
      causal: true,
      temporal: true
    },
    sandboxGuardResult: null,
    sandboxParams: {},
    transferPremises: {
      'flow-conservation': { status: 'satisfied', reason: '到达与接诊均为「人/小时」同单位同时间尺度流量' },
      'price-clearing': { status: 'violated', reason: '急诊挂号费固定且按危重程度刚性分诊，不存在价格自动出清机制' }
    },
    transferResult: null,
    searchQuery: '',
    searchResult: null
  };
}

export function pushPathStep(state, presenceId, title, lens) {
  const existingIdx = state.pathStack.findIndex(s => s.presenceId === presenceId);
  if (existingIdx >= 0) {
    state.pathStack = state.pathStack.slice(0, existingIdx + 1);
    return;
  }
  const next = [...state.pathStack, { presenceId, title: title || presenceId, lens }];
  state.pathStack = next.length > 20 ? next.slice(next.length - 20) : next;
}

export function addLocalTrace(state, nodePresenceId, kind, summary) {
  if (!nodePresenceId) return;
  const list = state.tracesByNode[nodePresenceId] || [];
  state.tracesByNode[nodePresenceId] = [
    ...list,
    { kind, summary, at: new Date().toISOString() }
  ];
}

export function serializeWorkingContext(state) {
  return {
    id: state.savedContextId || undefined,
    name: state.presenceDetail?.activeVersion?.title || state.scopeData?.scope?.name || state.fixtureId || '工作境快照',
    question: '',
    mode: state.mode,
    scopeId: state.scopeId || undefined,
    focusAnchor: state.focusPresenceId
      ? {
          presenceId: state.focusPresenceId,
          versionRef: state.selectedVersionId
            ? { mode: 'exact', versionId: state.selectedVersionId }
            : { mode: 'head' },
          locator: { kind: 'whole' }
        }
      : undefined,
    selectedAnchors: state.selectedAnchor ? [state.selectedAnchor.anchor] : [],
    boundary: {
      attention: { includedPresenceIds: state.boundary.attention ? [state.focusPresenceId].filter(Boolean) : [], note: '' },
      composition: { includedPartIds: state.boundary.composition ? [state.focusPresenceId].filter(Boolean) : [], excludedPartIds: [] },
      accounting: {
        includedPresenceIds: state.boundary.accounting ? [state.focusPresenceId].filter(Boolean) : [],
        excludedPresenceIds: [],
        stockFlowRule: 'strict',
        blockNonAdditive: true
      },
      causal: { includedMechanismIds: state.boundary.causal ? [state.focusPresenceId].filter(Boolean) : [], activeChannelIds: [], assumptions: [] },
      temporal: { mode: state.mode === 'snapshot' ? 'pinned-vintage' : 'latest-adopted' }
    },
    activeLens: state.activeLens,
    sandboxOverrides: state.sandboxParams,
    pathStack: state.pathStack.map(s => ({ presenceId: s.presenceId, label: s.title, lens: s.lens })),
    traces: Object.entries(state.tracesByNode).flatMap(([nodePresenceId, items]) =>
      items.map((it, idx) => ({
        id: `tr-${nodePresenceId}-${idx}`,
        nodePresenceId,
        kind: it.kind === 'sandbox-change' || it.kind === 'question' || it.kind === 'counterexample' || it.kind === 'promoted-anchor' || it.kind === 'boundary-flip' ? it.kind : 'sandbox-change',
        summary: it.summary,
        createdAt: it.at
      }))
    )
  };
}
