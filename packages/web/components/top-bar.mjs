export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTopBar(el, state, actions) {
  const scopeOptions = state.scopes.map(s =>
    `<option value="scope:${esc(s.id)}" ${!state.fixtureId && state.scopeId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.pointerCount})</option>`
  ).join('');
  const fixtureOptions = state.fixtures.map(f =>
    `<option value="fixture:${esc(f.fixtureId)}" ${state.fixtureId === f.fixtureId ? 'selected' : ''}>[固件] ${esc(f.scopeName)}</option>`
  ).join('');

  const modes = [
    ['adopted', '采用态'],
    ['sandbox', '探索沙盒'],
    ['snapshot', '历史截面'],
    ['compare', '并排对照']
  ];

  const scopeSurfacingCount = state.fixtureId
    ? (state.fixtureData?.computed?.surfacing?.length || 0)
    : (state.surfacingCounts?.scopeTotal ?? state.scopeData?.surfacing?.length ?? 0);
  const workspaceSurfacingCount = state.fixtureId
    ? scopeSurfacingCount
    : (state.surfacingCounts?.workspaceTotal ?? scopeSurfacingCount);

  const crumbs = state.pathStack.map((step, idx) => {
    const traces = (state.tracesByNode[step.presenceId] || []).length;
    const isLast = idx === state.pathStack.length - 1;
    return `
      ${idx > 0 ? '<span aria-hidden="true">›</span>' : ''}
      <button class="crumb ${isLast ? 'active' : ''}" data-crumb="${esc(step.presenceId)}" title="回到 ${esc(step.title)}">
        <span class="crumb-label">${esc(step.title)}</span>
        ${traces > 0 ? `<span class="crumb-trace" title="该节点有 ${traces} 条局部实验/疑点痕迹">${traces}</span>` : ''}
      </button>
    `;
  }).join('');

  el.innerHTML = `
    <div class="top-row">
      <div class="brand">
        <span>Concresco</span>
        <span class="brand-badge">v4 对象活现场</span>
        <span class="preview-pill" title="独立预览路由 /v4，直连隔离迁移副本，不影响正式数据与旧 / 入口">M1 内核预览</span>
      </div>
      <select id="scope-selector" aria-label="切换对象空间或参考固件">
        <optgroup label="真实迁入空间（v3→v4 无损）">${scopeOptions}</optgroup>
        <optgroup label="跨领域验证固件（M0）">${fixtureOptions}</optgroup>
      </select>
      <form id="global-search-form" class="search-box">
        <input id="global-search-input" type="search" placeholder="检索对象或表内单元格…" value="${esc(state.searchQuery)}" />
        <button class="btn" type="submit">检索</button>
      </form>
      <div class="mode-group" role="group" aria-label="工作境模式">
        ${modes.map(([k, label]) => `<button class="mode-btn ${state.mode === k ? 'active' : ''}" data-mode="${k}">${label}</button>`).join('')}
      </div>
      <button id="btn-toggle-surfacing" class="btn ${scopeSurfacingCount > 0 ? 'btn-danger' : ''}" title="当前空间待决回合账 ${scopeSurfacingCount} 条 / 全库共 ${workspaceSurfacingCount} 条">
        回合账 <strong>${scopeSurfacingCount}</strong><span style="opacity:0.75">/全库 ${workspaceSurfacingCount}</span>
      </button>
      <button id="btn-save-ctx" class="btn btn-primary" title="保存当前 WorkingContext 并生成可分享链接">保存与分享</button>
    </div>
    <div class="breadcrumb-bar" aria-label="多尺度路径栈（支持20层深入与痕迹回挂）">
      <span style="color:var(--ink-soft);font-weight:600">路径栈 (${state.pathStack.length}/20):</span>
      ${crumbs || '<span>点击任意对象或关联边深入，退回时局部痕迹会保留在节点上</span>'}
    </div>
  `;

  el.querySelector('#scope-selector').addEventListener('change', e => {
    const val = e.target.value;
    if (val.startsWith('scope:')) actions.selectScope(val.slice(6));
    else if (val.startsWith('fixture:')) actions.selectFixture(val.slice(8));
  });
  el.querySelector('#global-search-form').addEventListener('submit', e => {
    e.preventDefault();
    const q = el.querySelector('#global-search-input').value.trim();
    actions.runSearch(q);
  });
  el.querySelectorAll('[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => actions.setMode(btn.dataset.mode));
  });
  el.querySelectorAll('[data-crumb]').forEach(btn => {
    btn.addEventListener('click', () => actions.jumpToCrumb(btn.dataset.crumb));
  });
  el.querySelector('#btn-toggle-surfacing').addEventListener('click', () => {
    actions.openDrawerTab('surfacing');
  });
  el.querySelector('#btn-save-ctx').addEventListener('click', () => {
    actions.saveAndShareContext();
  });
}

export function renderSearchOverlay(el, state, actions) {
  if (!state.searchResult) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const { query, mode, total, results } = state.searchResult;
  const badgeFor = r => {
    const st = r.adoptionState;
    if (st === 'adopted-here') return '<span class="badge badge-adopted">已采用 · 当前空间</span>';
    if (st === 'adopted-other') {
      const names = (r.adoptedScopes || []).map(s => s.scopeName).join('、') || '其他空间';
      return `<span class="badge badge-other-scope">已采用 · ${esc(names)}</span>`;
    }
    if (st === 'adopted') {
      const names = (r.adoptedScopes || []).map(s => s.scopeName).join('、');
      return `<span class="badge badge-adopted">${names ? `已采用 · ${esc(names)}` : '已采用'}</span>`;
    }
    if (st === 'historical') return '<span class="badge badge-historical">历史版</span>';
    return '<span class="badge badge-candidate">候选分支</span>';
  };
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <div><strong>检索「${esc(query)}」</strong> · 共 ${total} 条 · <span style="font-size:11.5px;color:var(--ink-soft)">${esc(mode)}</span></div>
      <button id="close-search" class="btn btn-sm">关闭</button>
    </div>
    ${results.length === 0 ? '<div style="color:var(--ink-muted);padding:12px 0">未找到匹配结果</div>' : results.map(r => `
      <div class="search-hit" data-hit-pid="${esc(r.presenceId)}" data-hit-vid="${esc(r.versionId)}">
        <div class="search-hit-head">
          ${badgeFor(r)}
          <strong>${esc(r.title)}</strong>
          <span class="badge badge-neutral badge-mono">${esc(r.representationType)}</span>
          ${r.matchKind === 'cell' || r.matchKind === 'row' ? '<span class="badge badge-warn">表内定位</span>' : ''}
        </div>
        ${r.matchKind === 'cell' || r.matchKind === 'row' ? `<div style="font-size:12px;color:var(--accent);margin-top:3px;">定位：${esc(r.humanLabel || r.title)}</div>` : ''}
        <div class="search-snippet">${esc(r.snippet)}</div>
        <div style="font-family:var(--mono);font-size:10.5px;color:var(--ink-soft);margin-top:3px;word-break:break-all;">${esc(r.displayUri || r.uri)}</div>
      </div>
    `).join('')}
  `;
  el.querySelector('#close-search').addEventListener('click', () => actions.closeSearch());
  el.querySelectorAll('.search-hit').forEach(node => {
    node.addEventListener('click', () => {
      actions.openPresence(node.dataset.hitPid, node.dataset.hitVid);
      actions.closeSearch();
    });
  });
}
