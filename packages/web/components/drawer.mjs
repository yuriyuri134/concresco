import { esc, SURFACING_KIND_LABEL, OBLIGATION_LABEL } from './shared.mjs';

function renderSurfacingTab(state) {
  const isFixture = Boolean(state.fixtureId);
  const items = isFixture
    ? (state.fixtureData?.computed?.surfacing || [])
    : (state.scopeData?.surfacing || []);
  const proposals = isFixture
    ? (state.fixtureData?.proposals || [])
    : (state.scopeData?.proposals || []);

  // Deduplicate: open proposals appear in the adjudication list inside surfacing queue with real buttons
  const openPropById = new Map(proposals.filter(p => p.status === 'open').map(p => [p.id, p]));
  const closedProposals = proposals.filter(p => p.status !== 'open');
  const scopeCount = state.surfacingCounts?.scopeTotal ?? items.length;
  const totalCount = state.surfacingCounts?.workspaceTotal ?? scopeCount;
  const canWrite = Boolean(state.health?.allowIsolatedWrites) && !isFixture;

  const activeQueueHtml = items.length === 0
    ? '<div style="color:var(--ink-muted);padding:14px 4px;text-align:center;">当前对象暂无待核查的纠正、反例或待审提案。</div>'
    : items.map(s => {
        const prop = s.proposalId ? openPropById.get(s.proposalId) : null;
        const isCorr = s.kind === 'correction' || s.kind === 'counterexample' || s.kind === 'upstream-invalidated';
        const isExpanded = prop && state.expandedProposalId === prop.id;
        const bundleCounts = prop?.bundle
          ? `含 ${(prop.bundle.records || []).length} 条新记录 · ${(prop.bundle.updates || []).length} 处修订 · ${(prop.bundle.relations || []).length} 条关联`
          : '';
        return `
          <div class="drawer-card ${isCorr ? 'is-corr' : ''}" data-testid="surfacing-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="badge ${isCorr ? 'badge-crimson' : s.obligation === 'action-needed' ? 'badge-ochre' : 'badge-slate'}">${esc(SURFACING_KIND_LABEL[s.kind] || '待关注')}</span>
              <span style="font-size:11px;color:var(--ink-muted)">${esc(OBLIGATION_LABEL[s.obligation] || '')}</span>
            </div>
            <div style="font-weight:700;font-size:13px;line-height:1.4;">${esc(s.title)}</div>
            ${s.summary ? `<div style="font-size:12px;color:var(--ink-secondary);margin-top:4px;line-height:1.5;">${esc(s.summary.slice(0, 160))}</div>` : ''}
            ${bundleCounts ? `<div style="font-size:11px;color:var(--plum);margin-top:4px;">${esc(bundleCounts)}</div>` : ''}
            <div class="drawer-card-actions">
              ${s.sourceAnchor?.presenceId ? `<button class="btn btn-sm" data-surf-jump="${esc(s.sourceAnchor.presenceId)}">查看出处</button>` : ''}
              ${prop && canWrite ? `
                <button class="btn btn-sm" data-toggle-prop="${esc(prop.id)}">${isExpanded ? '收起详情' : '审阅详情'}</button>
                <button class="btn btn-success btn-sm" data-decide-prop="${esc(prop.id)}" data-decision="adopted">人类采纳</button>
                <button class="btn btn-sm" data-decide-prop="${esc(prop.id)}" data-decision="kept">保留分支</button>
              ` : ''}
            </div>
            ${isExpanded ? `
              <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:11.5px;color:var(--ink-secondary);">
                ${prop.reason ? `<div><strong>提案理由：</strong>${esc(prop.reason)}</div>` : ''}
                ${(prop.bundle?.records || []).length > 0 ? `
                  <div style="margin-top:5px;"><strong>拟新增内容：</strong>
                    <ul style="margin:3px 0 0 16px;padding:0;">
                      ${prop.bundle.records.slice(0, 6).map(r => `<li>${esc(r.title || '（无标题）')}</li>`).join('')}
                    </ul>
                  </div>` : ''}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

  const isLive = Boolean(state.health?.isLiveWorkspace);
  const canReset = Boolean(state.health?.allowReset) && !isLive && !isFixture;

  return `
    <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
      <span>本空间待决 <strong>${scopeCount}</strong> 项 · 全工作区共 <strong>${totalCount}</strong> 项</span>
      ${canReset ? `<button class="btn btn-ghost btn-sm" id="btn-reset-isolated" title="把隔离预览副本恢复到只读备份基线">重置隔离预览库</button>` : ''}
    </div>
    ${isLive
      ? `<div style="font-size:11px;color:var(--forest);background:var(--forest-bg);border:1px solid var(--forest-bd);padding:6px 9px;border-radius:6px;margin-bottom:10px;">
          已直连正式工作区（人类采纳实时同步至 MCP 与全端，已保留只读备份）
        </div>`
      : (canWrite ? `<div style="font-size:11px;color:var(--ink-muted);background:var(--surface-warm);padding:6px 9px;border-radius:6px;margin-bottom:10px;">
          当前运行在<strong>隔离预览副本</strong>上，所有采纳、留痕与快照均不触动正式工作区，并可随时一键重置。
        </div>` : '')}
    ${activeQueueHtml}
    ${closedProposals.length > 0 ? `
      <details style="margin-top:14px;">
        <summary style="font-size:12px;font-weight:600;color:var(--ink-secondary);cursor:pointer;">已归档裁决（${closedProposals.length} 项）</summary>
        <div style="margin-top:8px;">
          ${closedProposals.slice(0, 12).map(p => `
            <div class="drawer-card" style="padding:8px 10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-size:12px;font-weight:600;">${esc(p.title)}</span>
                <span class="badge ${p.status === 'adopted' ? 'badge-forest' : 'badge-neutral'}">${p.status === 'adopted' ? '已采纳' : '保留分支'}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </details>
    ` : ''}
  `;
}

function renderCaptureTab(state) {
  const canWrite = Boolean(state.health?.allowIsolatedWrites) && !state.fixtureId;
  const sparksHtml = state.promotedSparks.map(sp => {
    const latest = sp.versions ? sp.versions[sp.versions.length - 1] : sp;
    const bodyText = latest?.body || sp.body || '';
    const titleText = latest?.title || sp.title || '';
    const originPid = sp.originAnchor?.presenceId;
    const verCount = sp.versions?.length || 1;
    return `
      <div class="drawer-card" data-testid="spark-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span class="badge badge-plum">${originPid ? '由局部升格 · 保留出处' : '自由念头'}</span>
          <span style="font-size:11px;color:var(--ink-muted)">第 ${verCount} 版</span>
        </div>
        ${titleText ? `<div style="font-weight:700;margin-top:4px;">${esc(titleText)}</div>` : ''}
        <div style="margin-top:5px;line-height:1.5;color:var(--ink-secondary);">${esc(bodyText)}</div>
        <div class="drawer-card-actions">
          ${originPid ? `<button class="btn btn-sm" data-origin-jump="${esc(originPid)}">回到原始出处</button>` : ''}
          ${canWrite && sp.id && !sp.id.startsWith('local-') ? `<button class="btn btn-sm" data-toggle-revise="${esc(sp.id)}">补充发展（不覆写原句）</button>` : ''}
        </div>
        ${state.revisingSparkId === sp.id ? `
          <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);">
            <input type="text" data-rev-title="${esc(sp.id)}" placeholder="可选：给这段想法起个名字" style="width:100%;margin-bottom:5px;font-size:12px;" value="${esc(titleText)}" />
            <textarea data-rev-body="${esc(sp.id)}" rows="2" style="width:100%;font-size:12px;" placeholder="写下新的追问、反例或补充…">${esc(bodyText)}</textarea>
            <button class="btn btn-primary btn-sm" style="margin-top:5px;" data-submit-revise="${esc(sp.id)}">保存新版本</button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  return `
    <div class="drawer-card">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;">先留一句话，不必起标题或分类</div>
      <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:8px;">想到一个反例、疑问或临时直觉，直接记下；以后随时能追加修订，原始那句话永远完整保留。</div>
      <form id="quick-capture-form">
        <textarea id="quick-capture-text" rows="3" style="width:100%;font-size:12.5px;" placeholder="例如：把加州放进统计范围后，结论是不是反了？"></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:7px;">
          <button type="button" class="btn btn-sm" id="btn-flag-local">在当前对象挂疑点徽章</button>
          <button type="submit" class="btn btn-primary btn-sm">直接留痕</button>
        </div>
      </form>
    </div>
    ${sparksHtml || '<div style="font-size:12px;color:var(--ink-muted);text-align:center;padding:12px;">本次会话还没有新留痕；也可以在正文或表格里点选局部直接升格。</div>'}
  `;
}

function renderReturnTab(state) {
  const since = state.sinceData;
  const contexts = state.savedContexts || [];
  const focusSummary = state.overviewMode
    ? `${state.scopeData?.scope?.name || '对象'} · 全景图`
    : (state.presenceDetail?.activeVersion?.title || state.focusPresenceId || '未选中');

  const eventsHtml = (since?.recentEvents || []).slice(0, 6).map(ev => `
    <div style="padding:5px 0;border-top:1px dashed var(--border);font-size:12px;">
      <div style="color:var(--ink-secondary);">${esc(ev.summary || ev.type || '状态变动')}</div>
      <div style="font-size:10.5px;color:var(--ink-muted)">${esc(String(ev.at || '').slice(0, 16).replace('T', ' '))}</div>
    </div>
  `).join('');

  return `
    <div class="drawer-card" data-testid="return-digest">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;">上次离开后发生了什么</div>
      ${since ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12px;margin:6px 0;">
          <span class="badge badge-crimson">${since.activeCorrectionCount} 项生效纠正</span>
          <span class="badge badge-ochre">${since.openProposalCount} 项待审提案</span>
          <span class="badge badge-neutral">${since.newEventCount} 条近期动态</span>
        </div>
        ${eventsHtml || '<div style="font-size:12px;color:var(--ink-muted)">暂无新动态</div>'}
      ` : '<div style="font-size:12px;color:var(--ink-muted)">切换到一个工作区对象后查看回归摘要。</div>'}
    </div>

    <div class="drawer-card">
      <div style="font-weight:700;font-size:13px;margin-bottom:6px;">已保存的研究现场（${contexts.length}）</div>
      ${contexts.slice(0, 8).map(c => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-top:1px dashed var(--border);font-size:12px;">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.name || c.id)}</span>
          <button class="btn btn-sm" data-restore-ctx="${esc(c.id)}">恢复</button>
        </div>
      `).join('') || '<div style="font-size:12px;color:var(--ink-muted)">点击右上角「保存现场」即可随时回来接续。</div>'}
    </div>

    <details class="drawer-card" style="background:var(--bg);">
      <summary style="cursor:pointer;font-weight:600;font-size:12.5px;">给协作助手同步的当前现场（只读提议，由人裁决）</summary>
      <div style="margin-top:8px;font-size:12px;color:var(--ink-secondary);line-height:1.6;">
        <div><strong>当前焦点：</strong>${esc(focusSummary)}</div>
        <div><strong>观察模式：</strong>${state.mode === 'sandbox' ? '探索沙盒（不改原件）' : state.mode === 'snapshot' ? '历史截面' : '共同采用'}</div>
        ${state.focusQuestion ? `<div><strong>关注问题：</strong>${esc(state.focusQuestion)}</div>` : ''}
        <div style="margin-top:6px;font-size:11px;color:var(--ink-muted);">外部助手与界面共用同一份数据真相，但没有任何自动采纳权限。</div>
      </div>
    </details>
  `;
}

export function renderDrawer(el, state, actions) {
  const scopeCount = state.fixtureId
    ? (state.fixtureData?.computed?.surfacing?.length || 0)
    : (state.surfacingCounts?.scopeTotal ?? state.scopeData?.surfacing?.length ?? 0);

  el.innerHTML = `
    <div class="drawer-tabs" role="tablist">
      <button class="drawer-tab ${state.drawerTab === 'surfacing' ? 'active' : ''}" data-drawer-tab="surfacing">回合账 (${scopeCount})</button>
      <button class="drawer-tab ${state.drawerTab === 'capture' ? 'active' : ''}" data-drawer-tab="capture">留痕与生长</button>
      <button class="drawer-tab ${state.drawerTab === 'return' ? 'active' : ''}" data-drawer-tab="return">回归与共场</button>
    </div>
    <div class="drawer-body">
      ${state.drawerTab === 'capture' ? renderCaptureTab(state) : state.drawerTab === 'return' ? renderReturnTab(state) : renderSurfacingTab(state)}
    </div>
  `;

  el.querySelectorAll('[data-drawer-tab]').forEach(btn => btn.addEventListener('click', () => actions.openDrawerTab(btn.dataset.drawerTab)));
  el.querySelectorAll('[data-surf-jump]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.surfJump)));
  el.querySelectorAll('[data-toggle-prop]').forEach(btn => btn.addEventListener('click', () => actions.toggleProposalExpand(btn.dataset.toggleProp)));
  el.querySelectorAll('[data-decide-prop]').forEach(btn => btn.addEventListener('click', () => actions.decideProposal(btn.dataset.decideProp, btn.dataset.decision)));
  el.querySelector('#btn-reset-isolated')?.addEventListener('click', () => actions.resetIsolatedWorkspace());

  el.querySelector('#quick-capture-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const ta = el.querySelector('#quick-capture-text');
    const txt = ta.value.trim();
    if (!txt) return;
    ta.value = '';
    actions.quickCapture(txt);
  });
  el.querySelector('#btn-flag-local')?.addEventListener('click', () => actions.flagCurrentTrace());
  el.querySelectorAll('[data-origin-jump]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.originJump)));
  el.querySelectorAll('[data-toggle-revise]').forEach(btn => btn.addEventListener('click', () => actions.toggleSparkRevise(btn.dataset.toggleRevise)));
  el.querySelectorAll('[data-submit-revise]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.submitRevise;
      const title = el.querySelector(`[data-rev-title="${id}"]`)?.value?.trim() || '';
      const body = el.querySelector(`[data-rev-body="${id}"]`)?.value?.trim() || '';
      if (body) actions.submitSparkRevision(id, title, body);
    });
  });
  el.querySelectorAll('[data-restore-ctx]').forEach(btn => btn.addEventListener('click', () => actions.restoreSavedContext(btn.dataset.restoreCtx)));
}
