import { esc } from './shared.mjs';

export function renderTransferStudio(state) {
  const res = state.transferResult;
  const premises = state.transferPremises;
  const statusLabel = {
    valid: '全部有效',
    'partially-quarantined': '部分隔离（硬前提失效）',
    'counterfactual-exploration': '反事实推演中（不可采纳为事实）',
    caution: '带提醒有效'
  };

  const outLabel = {
    valid: '有效',
    quarantined: '已隔离',
    'counterfactual-unverified': '反事实推演 · 不可直接采纳为事实',
    'valid-with-caveat': '带条件提醒有效'
  };

  return `
    <div class="card" data-testid="transfer-studio">
      <div class="card-title">
        <span>方法迁移与反事实推演</span>
        <span class="badge badge-plum">宏观经济瓶颈模型 → 医院急诊排队</span>
      </div>
      <p style="font-size:13px;color:var(--ink-secondary);margin:0 0 12px;">
        把从「美国经济」抽离出来的「流量平衡与瓶颈出清」方法接到「急诊分诊排队」。
        在<strong>严格门控</strong>下，失效前提（价格出清）会自动隔离其依赖输出；切换到<strong>反事实推演</strong>后，你可以写明假设理由强行试算，但结果会永久带着「不可采纳为事实」的标记。
      </p>

      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
        <div class="mode-group">
          <button class="mode-btn ${state.transferMode === 'strict' ? 'active' : ''}" data-transfer-mode="strict">严格门控模式</button>
          <button class="mode-btn ${state.transferMode === 'counterfactual-override' ? 'active' : ''}" data-transfer-mode="counterfactual-override">反事实假设推演</button>
        </div>
        ${state.transferMode === 'counterfactual-override'
          ? `<input type="text" id="transfer-rationale" style="flex:1;min-width:220px;" value="${esc(state.transferRationale)}" placeholder="请写明为何暂时放松此前提…" />`
          : ''}
        <button class="btn btn-primary btn-sm" id="btn-run-transfer">重新计算</button>
      </div>

      <div class="grid-2">
        <div>
          <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:6px;">必须检查的前提条件</div>
          ${Object.entries(premises).map(([pid, info]) => `
            <div class="premise-row">
              <div>
                <strong>${pid === 'flow-conservation' ? '流量守恒（同单位同周期）' : '灵活价格自动出清'}</strong>
                <div style="font-size:11.5px;color:var(--ink-muted)">${esc(info.reason)}</div>
              </div>
              <select data-premise-status="${esc(pid)}" aria-label="前提状态">
                <option value="satisfied" ${info.status === 'satisfied' ? 'selected' : ''}>成立</option>
                <option value="challenged" ${info.status === 'challenged' ? 'selected' : ''}>存疑</option>
                <option value="violated" ${info.status === 'violated' ? 'selected' : ''}>失效</option>
              </select>
            </div>
          `).join('')}
        </div>

        <div>
          <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:6px;">迁移后的计算结果</div>
          ${res ? `
            <div style="margin-bottom:8px;">
              当前状态：<span class="badge ${res.status === 'valid' ? 'badge-forest' : res.status === 'counterfactual-exploration' ? 'badge-ochre' : 'badge-crimson'}" data-testid="transfer-status">${esc(statusLabel[res.status] || res.status)}</span>
            </div>
            ${Object.entries(res.outputs || {}).map(([outId, out]) => `
              <div class="output-box ${esc(out.status)}" data-testid="transfer-output-${esc(outId)}">
                <strong>${outId === 'net_backlog_delta' ? '单期净积压变化（守恒量）' : '价格出清调整幅度'}</strong>
                · ${esc(outLabel[out.status] || out.status)}
                ${out.value !== null && out.value !== undefined ? ` · 计算值：<strong>${esc(out.value)}</strong>` : ''}
                ${out.reason ? `<div style="font-size:11.5px;margin-top:2px;opacity:0.9">${esc(out.reason)}</div>` : ''}
              </div>
            `).join('')}
            ${res.promotableAsFact === false ? `
              <div style="margin-top:10px;">
                <button class="btn btn-ochre btn-sm" id="btn-try-promote-cf">试着把结果直接采纳为事实（验证护栏）</button>
              </div>
            ` : ''}
            ${state.transferPromoError ? `<div class="guard-box blocked" data-testid="cf-promo-blocked" style="margin-top:8px;"><strong>护栏已拦截：</strong>${esc(state.transferPromoError)}</div>` : ''}
          ` : '<div style="color:var(--ink-muted)">点击「重新计算」查看前提门控效果</div>'}
        </div>
      </div>
    </div>
  `;
}

export function bindTransferStudioEvents(el, actions) {
  el.querySelectorAll('[data-transfer-mode]').forEach(btn => btn.addEventListener('click', () => actions.setTransferMode(btn.dataset.transferMode)));
  el.querySelectorAll('[data-premise-status]').forEach(sel => sel.addEventListener('change', () => actions.updateTransferPremise(sel.dataset.premiseStatus, sel.value)));
  el.querySelector('#transfer-rationale')?.addEventListener('input', e => actions.setTransferRationale(e.target.value));
  el.querySelector('#btn-run-transfer')?.addEventListener('click', () => actions.runTransferEvaluation());
  el.querySelector('#btn-try-promote-cf')?.addEventListener('click', () => actions.testPromoteCounterfactual());
}
