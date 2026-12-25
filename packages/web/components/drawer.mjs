import { esc } from './top-bar.mjs';
import { serializeWorkingContext } from '../state.mjs';

const KIND_LABEL = {
  correction: '纠正',
  counterexample: '一手反例',
  'evidence-extension': '证据与复盘',
  'mechanism-extension': '机制扩展',
  'competing-proposal': '竞争提案',
  'upstream-invalidated': '上游失效',
  'expired-debt': '过期债务'
};

export function renderDrawer(el, state, actions) {
  const surfacing = state.fixtureId
    ? (state.fixtureData?.computed?.surfacing || [])
    : (state.scopeData?.surfacing || []);
  const allProposals = state.fixtureId
    ? (state.fixtureData?.proposals || [])
    : (state.scopeData?.proposals || []);

  // Bug #2 Fix: Deduplicate open proposals already listed in the Surfacing Queue!
  const surfacedPropIds = new Set(surfacing.map(s => s.proposalId).filter(Boolean));
  const archivedProposals = allProposals.filter(p => p.status !== 'open' || !surfacedPropIds.has(p.id));

  const tabs = [
    ['surfacing', `回合账 (${surfacing.length})`],
    ['capture', `随手留痕 (${state.promotedSparks.length})`],
    ['context', 'AI 共场']
  ];

  let bodyHtml = '';
  if (state.drawerTab === 'surfacing') {
    bodyHtml = `
      <div class="rail-title">当前空间主动浮现队列 (${surfacing.length}${state.surfacingCounts && !state.fixtureId ? ` / 全库 ${state.surfacingCounts.workspaceTotal}` : ''})</div>
      ${surfacing.length === 0
        ? '<div class="drawer-card" style="color:var(--ink-muted)">当前空间无待决纠正、反例或提案。</div>'
        : surfacing.map(item => `
          <div class="drawer-card" style="${item.kind === 'correction' || item.kind === 'counterexample' ? 'border-left:3px solid var(--danger)' : ''}">
            <div style="display:flex;gap:5px;align-items:center;margin-bottom:3px;flex-wrap:wrap;">
              <span class="badge ${item.kind === 'correction' || item.kind === 'counterexample' ? 'badge-correction' : item.kind === 'evidence-extension' ? 'badge-other-scope' : item.kind === 'mechanism-extension' ? 'badge-adopted' : 'badge-candidate'}">${esc(KIND_LABEL[item.kind] || item.kind)}</span>
              <span class="badge badge-neutral">${esc(item.obligation === 'blocking' ? '须优先核查' : item.obligation === 'action-needed' ? '待审阅' : '提示')}</span>
            </div>
            <div style="font-weight:600">${esc(item.title)}</div>
            <div style="color:var(--ink-muted);margin-top:2px;">${esc((item.summary || '').slice(0, 140))}</div>
            ${item.sourceAnchor?.presenceId ? `<button class="btn btn-sm" style="margin-top:5px;" data-open-pid="${esc(item.sourceAnchor.presenceId)}">跳转到来源</button>` : ''}
          </div>
        `).join('')}

      <div class="rail-title" style="margin-top:12px;">已裁决 / 历史提案 (${archivedProposals.length})</div>
      ${archivedProposals.slice(0, 10).map(p => `
        <div class="drawer-card">
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <span class="badge ${p.status === 'open' ? 'badge-warn' : p.status === 'adopted' ? 'badge-adopted' : 'badge-neutral'}">${esc(p.status)}</span>
            <span class="badge badge-neutral badge-mono">${esc(p.kind || 'single')}</span>
          </div>
          <div style="font-weight:600;margin-top:3px;">${esc(p.title || p.reason?.slice(0, 48) || p.id)}</div>
          <div style="font-size:11px;color:var(--ink-soft)">作者: ${esc(p.author)}</div>
        </div>
      `).join('') || '<div class="drawer-card" style="color:var(--ink-muted)">无已裁决历史提案</div>'}
    `;
  } else if (state.drawerTab === 'capture') {
    const canPersist = Boolean(state.health?.allowIsolatedWrites);
    bodyHtml = `
      <div class="rail-title">第四幕 · 零门槛随手留痕（无需标题/空间/分类）</div>
      <div class="drawer-card">
        <textarea id="quick-capture-text" rows="3" style="width:100%" placeholder="直接写下任意念头、疑惑或观察，不必先起标题或选分类…"></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <span class="badge ${canPersist ? 'badge-adopted' : 'badge-warn'}">${canPersist ? '写入隔离 v4 副本' : '仅前端沙盒'}</span>
          <button id="btn-quick-capture" class="btn btn-primary btn-sm">留痕入库</button>
        </div>
      </div>

      <div class="rail-title" style="margin-top:12px;">已升格 / 留痕对象（带 originAnchor）</div>
      ${state.promotedSparks.length === 0
        ? '<div class="drawer-card" style="color:var(--ink-muted)">在正文段落或表格行上点击「升格为独立对象」，即可在此查看并随时一键回到原始现场。</div>'
        : state.promotedSparks.map(sp => `
          <div class="drawer-card" data-testid="promoted-spark-card">
            <div style="display:flex;gap:5px;align-items:center;">
              <span class="badge badge-candidate">${esc(sp.maturity)}</span>
              <span style="font-size:11px;color:var(--ink-soft);font-family:var(--mono)">${esc(sp.id)}</span>
            </div>
            <div style="font-weight:600;margin-top:3px;">${esc(sp.title || '(无标题念头)')}</div>
            <div style="color:var(--ink-muted);margin-top:2px;">${esc(sp.body)}</div>
            ${sp.originAnchor ? `
              <div style="margin-top:5px;font-family:var(--mono);font-size:10.5px;color:var(--ink-soft)">origin: ${esc(sp.originAnchor.presenceId)} · ${esc(sp.originAnchor.locator?.kind)}</div>
              <button class="btn btn-sm" style="margin-top:5px;" data-jump-origin="${esc(sp.originAnchor.presenceId)}">回到原始现场</button>
            ` : ''}
          </div>
        `).join('')}
    `;
  } else {
    const ctxSnapshot = serializeWorkingContext(state);
    bodyHtml = `
      <div class="rail-title">第六幕 · 工作境与 AI 同源共场</div>
      <div class="drawer-card">
        <div style="font-size:12px;color:var(--ink-muted);margin-bottom:6px;">
          浏览器、MCP v4 与空间 Agent v4 读到的都是下面这份精确 <code>WorkingContext</code>。
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
          <button class="btn btn-primary btn-sm" id="btn-drawer-save-ctx">保存并复制分享链接</button>
          <span class="badge badge-neutral">已保存: ${state.savedContexts.length}</span>
        </div>
        ${state.savedContextId ? `<div style="font-size:11px;font-family:var(--mono);color:var(--adopted)">当前已保存 ID: ${esc(state.savedContextId)}</div>` : ''}
      </div>

      <div class="rail-title" style="margin-top:10px;">AI 可见精确上下文 JSON</div>
      <div class="code-box">${esc(JSON.stringify(ctxSnapshot, null, 2))}</div>

      ${state.savedContexts.length > 0 ? `
        <div class="rail-title" style="margin-top:10px;">历史已保存工作境</div>
        ${state.savedContexts.map(c => `
          <div class="drawer-card" style="display:flex;justify-content:space-between;align-items:center;">
            <span>${esc(c.name)}</span>
            <button class="btn btn-sm" data-load-ctx="${esc(c.id)}">恢复</button>
          </div>
        `).join('')}
      ` : ''}

      <div class="rail-title" style="margin-top:10px;">存储与索引状态</div>
      <div class="drawer-card" style="font-family:var(--mono);font-size:10.5px;color:var(--ink-muted)">
        rev: ${esc((state.health?.v4Revision || '').slice(0, 14))}…<br/>
        scopes: ${state.health?.counts?.scopes ?? '-'} · presences: ${state.health?.counts?.presences ?? '-'}<br/>
        versions: ${state.health?.counts?.versions ?? '-'} · participations: ${state.health?.counts?.participations ?? '-'}
      </div>
    `;
  }

  el.innerHTML = `
    <div class="drawer-tabs">
      ${tabs.map(([k, label]) => `<button class="drawer-tab ${state.drawerTab === k ? 'active' : ''}" data-drawer-tab="${k}">${esc(label)}</button>`).join('')}
    </div>
    <div class="drawer-body">${bodyHtml}</div>
  `;

  el.querySelectorAll('[data-drawer-tab]').forEach(btn => {
    btn.addEventListener('click', () => actions.openDrawerTab(btn.dataset.drawerTab));
  });
  el.querySelectorAll('[data-open-pid]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.openPid));
  });
  el.querySelectorAll('[data-jump-origin]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.jumpOrigin));
  });
  el.querySelectorAll('[data-load-ctx]').forEach(btn => {
    btn.addEventListener('click', () => actions.restoreSavedContext(btn.dataset.loadCtx));
  });
  const captureBtn = el.querySelector('#btn-quick-capture');
  if (captureBtn) {
    captureBtn.addEventListener('click', () => {
      const text = el.querySelector('#quick-capture-text').value.trim();
      if (text) actions.quickCapture(text);
    });
  }
  const saveBtn = el.querySelector('#btn-drawer-save-ctx');
  if (saveBtn) saveBtn.addEventListener('click', () => actions.saveAndShareContext());
}
