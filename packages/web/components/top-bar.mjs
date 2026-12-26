import { esc } from './shared.mjs';

export function renderTopBar(el, state, actions) {
  const scopeOptions = state.scopes.map(s =>
    `<option value="scope:${esc(s.id)}" ${!state.fixtureId && state.scopeId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`
  ).join('');
  const fixtureOptions = state.fixtures.map(f =>
    `<option value="fixture:${esc(f.fixtureId)}" ${state.fixtureId === f.fixtureId ? 'selected' : ''}>跨领域样例 · ${esc(f.scopeName)}</option>`
  ).join('');

  const modes = [
    ['adopted', '共同采用'],
    ['sandbox', '探索沙盒'],
    ['snapshot', '历史截面']
  ];

  const scopeCount = state.fixtureId
    ? (state.fixtureData?.computed?.surfacing?.length || 0)
    : (state.surfacingCounts?.scopeTotal ?? state.scopeData?.surfacing?.length ?? 0);
  const totalCount = state.fixtureId
    ? scopeCount
    : (state.surfacingCounts?.workspaceTotal ?? scopeCount);

  const crumbs = state.pathStack.map((step, idx) => {
    const traceKey = step.isOverview ? `overview:${state.scopeId}` : step.presenceId;
    const traces = (state.tracesByNode[traceKey] || []).length;
    const isLast = idx === state.pathStack.length - 1;
    return `
      ${idx > 0 ? '<span aria-hidden="true" style="color:var(--border-strong)">›</span>' : ''}
      <button class="crumb ${isLast ? 'active' : ''}" data-crumb="${esc(step.presenceId)}" data-crumb-overview="${step.isOverview ? '1' : '0'}" title="${esc(step.title)}">
        <span class="crumb-label">${esc(step.title)}</span>
        ${traces > 0 ? `<span class="trace-dot" title="此处留有 ${traces} 条探索痕迹">${traces}</span>` : ''}
      </button>
    `;
  }).join('');

  el.innerHTML = `
    <div class="top-row">
      <div class="brand" id="brand-home" title="回到当前对象全景图">
        <span class="brand-dot"></span>
        <span>Concresco</span>
      </div>
      <select id="scope-selector" class="scope-select" aria-label="切换研究对象空间">
        <optgroup label="工作区对象">${scopeOptions}</optgroup>
        <optgroup label="跨领域迁移样例">${fixtureOptions}</optgroup>
      </select>
      <form id="global-search-form" class="search-box">
        <input id="global-search-input" type="search" placeholder="搜索对象、概念或表内数值…" value="${esc(state.searchQuery)}" />
        <button class="btn btn-pill" type="submit">搜索</button>
      </form>
      <div class="mode-group" role="group" aria-label="工作境模式">
        ${modes.map(([k, label]) => `<button class="mode-btn ${state.mode === k ? 'active' : ''}" data-mode="${k}">${label}</button>`).join('')}
      </div>
      <button id="btn-toggle-surfacing" class="btn ${scopeCount > 0 ? 'btn-danger' : ''}" title="当前对象待决 ${scopeCount} 项，全工作区共 ${totalCount} 项">
        回合账 <strong>${scopeCount}</strong><span style="opacity:0.75">/全库 ${totalCount}</span>
      </button>
      <button id="btn-save-ctx" class="btn btn-primary" title="保存当前研究现场并复制分享链接">保存现场</button>
      ${state.health?.isLiveWorkspace ? '<a class="btn btn-ghost btn-sm" href="/legacy" title="应急切回旧版界面">旧版</a>' : ''}
    </div>
    <div class="breadcrumb-bar" aria-label="探索路径（退回上层时局部痕迹仍会保留）">
      <button class="btn btn-ghost btn-sm" id="btn-go-overview">回到全景</button>
      <span style="color:var(--border-strong)">|</span>
      ${crumbs || '<span>从整体进入局部，随时带着发现回到整体</span>'}
    </div>
  `;

  el.querySelector('#brand-home').addEventListener('click', () => actions.goOverview());
  el.querySelector('#btn-go-overview').addEventListener('click', () => actions.goOverview());
  el.querySelector('#scope-selector').addEventListener('change', e => {
    const val = e.target.value;
    if (val.startsWith('scope:')) actions.selectScope(val.slice(6));
    else if (val.startsWith('fixture:')) actions.selectFixture(val.slice(8));
  });
  el.querySelector('#global-search-form').addEventListener('submit', e => {
    e.preventDefault();
    actions.runSearch(el.querySelector('#global-search-input').value.trim());
  });
  el.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => actions.setMode(btn.dataset.mode)));
  el.querySelectorAll('[data-crumb]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.crumbOverview === '1') actions.goOverview();
      else actions.jumpToCrumb(btn.dataset.crumb);
    });
  });
  el.querySelector('#btn-toggle-surfacing').addEventListener('click', () => actions.openDrawerTab('surfacing'));
  el.querySelector('#btn-save-ctx').addEventListener('click', () => actions.saveAndShareContext());
}

export function renderSearchOverlay(el, state, actions) {
  if (!state.searchResult) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const { query, total, results } = state.searchResult;
  const badgeFor = r => {
    const st = r.adoptionState;
    if (st === 'adopted-here') return '<span class="badge badge-forest">当前空间已采用</span>';
    if (st === 'adopted-other') {
      const names = (r.adoptedScopes || []).map(s => s.scopeName).join('、') || '其他空间';
      return `<span class="badge badge-slate">采用于：${esc(names)}</span>`;
    }
    if (st === 'adopted') {
      const names = (r.adoptedScopes || []).map(s => s.scopeName).join('、');
      return `<span class="badge badge-forest">${names ? `采用于：${esc(names)}` : '已采用'}</span>`;
    }
    if (st === 'historical') return '<span class="badge badge-ochre">历史版本</span>';
    return '<span class="badge badge-plum">候选未采纳</span>';
  };

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <div><strong>「${esc(query)}」</strong> <span style="color:var(--ink-muted);font-size:12.5px;">共找到 ${total} 处相关内容</span></div>
      <button id="close-search" class="btn btn-sm">关闭</button>
    </div>
    ${results.length === 0 ? '<div style="color:var(--ink-muted);padding:16px 0">没有找到匹配内容，换个关键词试试。</div>' : results.map(r => `
      <div class="search-hit" data-hit-pid="${esc(r.presenceId)}" data-hit-vid="${esc(r.versionId)}">
        <div class="search-hit-head">
          ${badgeFor(r)}
          <strong>${esc(r.title)}</strong>
          ${r.matchKind === 'cell' || r.matchKind === 'row' ? '<span class="badge badge-ochre">表内命中</span>' : ''}
        </div>
        ${r.matchKind === 'cell' || r.matchKind === 'row'
          ? `<div style="font-size:12px;color:var(--accent);margin-top:4px;font-weight:600;">位置：${esc(r.humanLabel || r.title)}</div>`
          : ''}
        <div class="search-snippet">${esc(r.snippet)}</div>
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
