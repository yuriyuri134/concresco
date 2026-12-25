import { esc } from './top-bar.mjs';

export function renderTransferView(state) {
  const res = state.transferResult?.result;
  const tpl = state.transferResult?.template;
  const premises = state.transferPremises;

  return `
    <div class="card" id="act5-transfer">
      <div class="card-title">
        <span>第五幕 · 脱离与迁移（方法模板 ports[] 与前提门控评估）</span>
        <span class="badge badge-warn">跨领域实测：宏观经济 → 急诊排队</span>
      </div>
      <p style="font-size:12.5px;color:var(--ink-muted);margin:0 0 10px;">
        将从固件 A（美国经济）抽离的通用方法模板「<strong>${esc(tpl?.name || '流量平衡与瓶颈出清')}</strong>」绑定到固件 C（医院急诊分诊排队过程）。
        切换任意成立前提的状态，系统会先做前提门控判定：硬前提失效时，依赖它的输出自动隔离（quarantined），而物理守恒输出保持有效。
      </p>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;">
        <div>
          <div class="rail-title">输入 / 输出端口（ports[]）</div>
          ${(tpl?.ports || [
            { id: 'inflow', label: '单位时间流入量', direction: 'input', stockFlowHint: 'flow' },
            { id: 'capacity', label: '单位时间最大通过能力', direction: 'input', stockFlowHint: 'flow' },
            { id: 'net_backlog_delta', label: '单期净积压变化（守恒量）', direction: 'output' },
            { id: 'price_clearing_signal', label: '价格出清调整幅度', direction: 'output' }
          ]).map(p => `
            <div class="drawer-card" style="display:flex;justify-content:space-between;align-items:center;">
              <div><strong>${esc(p.label)}</strong> <span class="badge badge-neutral badge-mono">${esc(p.id)}</span></div>
              <span class="badge ${p.direction === 'input' ? 'badge-adopted' : 'badge-candidate'}">${p.direction === 'input' ? '输入' : '输出'}${p.stockFlowHint ? ` · ${esc(p.stockFlowHint)}` : ''}</span>
            </div>
          `).join('')}
        </div>

        <div>
          <div class="rail-title">成立前提检查（requiredPremises[]）</div>
          ${Object.entries(premises).map(([pid, info]) => `
            <div class="premise-row">
              <div>
                <strong>${esc(pid)}</strong>
                <div style="font-size:11.5px;color:var(--ink-muted)">${esc(info.reason)}</div>
              </div>
              <select data-premise-status="${esc(pid)}" aria-label="前提状态 ${esc(pid)}">
                <option value="satisfied" ${info.status === 'satisfied' ? 'selected' : ''}>satisfied (成立)</option>
                <option value="challenged" ${info.status === 'challenged' ? 'selected' : ''}>challenged (存疑)</option>
                <option value="violated" ${info.status === 'violated' ? 'selected' : ''}>violated (失效)</option>
              </select>
            </div>
          `).join('')}
          <button id="btn-run-transfer" class="btn btn-primary" style="margin-top:6px;">重新执行前提门控求值</button>
        </div>
      </div>

      ${res ? `
        <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
          <div style="font-size:12.5px;margin-bottom:6px;">
            <strong>总体迁移状态：</strong>
            <span class="badge ${res.status === 'valid' ? 'badge-adopted' : 'badge-correction'}" data-testid="transfer-status">${esc(res.status)}</span>
            ${res.quarantinedOutputs.length ? ` · 已隔离输出：<span class="badge badge-neutral badge-mono">${esc(res.quarantinedOutputs.join(', '))}</span>` : ''}
          </div>
          ${Object.entries(res.outputs || {}).map(([outId, out]) => `
            <div class="output-box ${out.status === 'quarantined' ? 'quarantined' : 'valid'}" data-testid="transfer-output-${esc(outId)}">
              <strong>${esc(outId)}</strong> · 状态：<code>${esc(out.status)}</code>
              ${out.value !== null && out.value !== undefined ? ` · 计算值：<strong>${esc(out.value)}</strong>` : ''}
              ${out.reason ? ` — ${esc(out.reason)}` : ''}
            </div>
          `).join('')}
          ${(res.failureBounds || []).length ? `
            <div style="margin-top:8px;font-size:11.5px;color:var(--ink-muted)">
              <strong>声明的失效边界：</strong>${res.failureBounds.map(esc).join('；')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

export function bindTransferEvents(container, actions) {
  container.querySelectorAll('[data-premise-status]').forEach(sel => {
    sel.addEventListener('change', () => actions.updateTransferPremise(sel.dataset.premiseStatus, sel.value));
  });
  const btn = container.querySelector('#btn-run-transfer');
  if (btn) btn.addEventListener('click', () => actions.runTransferEvaluation());
}
