import { esc, humanRelationLabel } from './shared.mjs';

const TIER_META = {
  recalculate: { label: '需要重新计算', cls: 'badge-crimson', hint: '作为计算输入直接引用了当前数据' },
  review: { label: '需要人工复核', cls: 'badge-ochre', hint: '作为现状论据或前提引用，需核对口径变化' },
  unaffected: { label: '保持不变', cls: 'badge-forest', hint: '仅作为历史快照或背景上下文引用' },
  unknown: { label: '影响范围待定', cls: 'badge-neutral', hint: '尚未声明参与角色，建议补齐引用说明' }
};

export function renderEvolutionView(state) {
  const detail = state.presenceDetail;
  if (!detail) return '';
  const versions = [...(detail.versions || [])].reverse();
  const activeId = detail.activeVersion?.id;
  const impact = state.impactData;
  const tiers = impact?.tiers || { recalculate: [], review: [], unaffected: [], unknown: [] };
  const lineage = detail.identityLineage;

  const versionItems = versions.map(v => {
    const isActive = v.id === activeId;
    const isAdopted = detail.adoptedInScopes?.some(s => s.version_id === v.id);
    const validStr = v.validTime?.label || v.validTime?.start || '';
    const vintageStr = v.releaseVintage || '';
    return `
      <div class="drawer-card" style="${isActive ? 'border-color:var(--accent);background:var(--accent-soft);' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>
            <strong>${esc(v.title || '（无标题版本）')}</strong>
            ${isAdopted ? '<span class="badge badge-forest">当前已采用</span>' : ''}
            ${isActive ? '<span class="badge badge-slate">正在查看</span>' : ''}
          </span>
          ${!isActive ? `<button class="btn btn-sm" data-switch-ver="${esc(v.id)}">查看此历史版</button>` : ''}
        </div>
        <div style="font-size:11.5px;color:var(--ink-muted);margin-top:4px;display:flex;gap:10px;flex-wrap:wrap;">
          <span>录入时间：${esc(String(v.at || '').slice(0, 16).replace('T', ' '))}</span>
          ${validStr ? `<span>发生区间：${esc(validStr)}</span>` : ''}
          ${vintageStr ? `<span>发布批次：${esc(vintageStr)}</span>` : ''}
          ${v.author ? `<span>作者：${esc(v.author)}</span>` : ''}
        </div>
        ${v.note ? `<div style="font-size:12px;color:var(--ink-secondary);margin-top:4px;">${esc(v.note)}</div>` : ''}
      </div>
    `;
  }).join('');

  const impactCols = ['recalculate', 'review', 'unaffected', 'unknown'].map(tierKey => {
    const meta = TIER_META[tierKey];
    const items = tiers[tierKey] || [];
    return `
      <div class="drawer-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="badge ${meta.cls}">${esc(meta.label)}</span>
          <strong class="tnum">${items.length}</strong>
        </div>
        <div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px;">${esc(meta.hint)}</div>
        ${items.slice(0, 6).map(it => `
          <div style="padding:4px 0;border-top:1px dashed var(--border);font-size:12px;">
            <button class="btn btn-ghost btn-sm" style="padding:0;text-align:left;white-space:normal;" data-impact-jump="${esc(it.dependentPresenceId)}">
              ${esc(it.dependentTitle || it.dependentPresenceId)}
            </button>
            <div style="font-size:11px;color:var(--ink-muted)">${esc(humanRelationLabel(it.relationType))}</div>
          </div>
        `).join('') || '<div style="font-size:11.5px;color:var(--ink-muted)">无</div>'}
      </div>
    `;
  }).join('');

  const lineageHtml = lineage && ((lineage.ancestors || []).length || (lineage.descendants || []).length)
    ? `
      <div class="card">
        <div class="card-title"><span>身份连续性（拆分 / 合并 / 曾用身份）</span></div>
        <div class="grid-2">
          <div>
            <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:5px;">前身来源 (${(lineage.ancestors || []).length})</div>
            ${(lineage.ancestors || []).map(a => `<div class="drawer-card">${esc(a.kind)} · ${esc(a.id)}</div>`).join('') || '<div style="font-size:12px;color:var(--ink-muted)">无</div>'}
          </div>
          <div>
            <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:5px;">后续演变 (${(lineage.descendants || []).length})</div>
            ${(lineage.descendants || []).map(d => `<div class="drawer-card">${esc(d.kind)} · ${esc(d.id)}</div>`).join('') || '<div style="font-size:12px;color:var(--ink-muted)">无</div>'}
          </div>
        </div>
      </div>
    `
    : '';

  return `
    <div class="card" data-testid="evolution-impact">
      <div class="card-title">
        <span>假设此对象发生修订，波及范围会怎样区分？</span>
        <div class="mode-group">
          <button class="mode-btn ${state.impactChangeType === 'numeric-data-change' ? 'active' : ''}" data-impact-kind="numeric-data-change">假设数值变动</button>
          <button class="mode-btn ${state.impactChangeType === 'caliber-prose-only-change' ? 'active' : ''}" data-impact-kind="caliber-prose-only-change">仅修订口径说明</button>
        </div>
      </div>
      <div class="grid-2">${impactCols}</div>
    </div>

    ${lineageHtml}

    <div class="card" data-testid="evolution-timeline">
      <div class="card-title"><span>版本演化记录（共 ${versions.length} 个不可变版本）</span></div>
      ${versionItems}
    </div>
  `;
}

export function bindEvolutionViewEvents(el, actions) {
  el.querySelectorAll('[data-switch-ver]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.pid || null, btn.dataset.switchVer));
  });
  el.querySelectorAll('[data-impact-kind]').forEach(btn => {
    btn.addEventListener('click', () => actions.setImpactChangeType(btn.dataset.impactKind));
  });
  el.querySelectorAll('[data-impact-jump]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.impactJump));
  });
}
