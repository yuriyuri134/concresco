export function parseHash() {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  if (!raw) return {};
  const q = new URLSearchParams(raw);
  return {
    legacyRead: q.get('read') || null,
    legacyRecord: q.get('record') || null,
    scopeId: q.get('scope') || null,
    focusPresenceId: q.get('focus') || null,
    versionId: q.get('version') || null,
    activeLens: q.get('lens') || null,
    mode: q.get('mode') || null,
    fixtureId: q.get('fixture') || null,
    contextId: q.get('ctx') || null,
    drawerTab: q.get('drawer') || null,
    overview: q.get('view') === 'overview'
  };
}

export function writeHash(state, { replace = false } = {}) {
  const q = new URLSearchParams();
  if (state.fixtureId) q.set('fixture', state.fixtureId);
  else if (state.scopeId) q.set('scope', state.scopeId);

  if (state.overviewMode && !state.fixtureId) {
    q.set('view', 'overview');
  } else if (state.focusPresenceId) {
    q.set('focus', state.focusPresenceId);
  }
  if (state.selectedVersionId && !state.overviewMode) q.set('version', state.selectedVersionId);
  if (state.activeLens) q.set('lens', state.activeLens);
  if (state.mode && state.mode !== 'adopted') q.set('mode', state.mode);
  if (state.savedContextId) q.set('ctx', state.savedContextId);
  if (state.drawerTab) q.set('drawer', state.drawerTab);

  const next = `#${q.toString()}`;
  if (location.hash === next) return;
  if (replace) history.replaceState(history.state, '', next);
  else history.pushState(history.state, '', next);
}
