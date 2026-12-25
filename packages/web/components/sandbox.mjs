import { esc } from './top-bar.mjs';

export function renderSandboxSection(state) {
  const b = state.boundary;
  const dims = [
    ['attention', '关注范围 (Attention)', '纳入视线，不自动参与加总'],
    ['composition', '实物组成 (Composition)', '物理/组织拆合边界'],
    ['accounting', '统计计算范围 (Accounting)', '受单位/存量流量/可加性约束'],
    ['causal', '因果影响范围 (Causal)', '机制传导与时滞边界'],
    ['temporal', '时空与批次 (Temporal)', 'validPeriod × releaseVintage']
  ];

  const detail = state.presenceDetail;
  const modelSpec = detail?.activeVersion?.representation?.spec;
  const isFormula = detail?.activeVersion?.representation?.modelKind === 'formula-model' && Array.isArray(modelSpec?.inputs);

  let formulaHtml = '';
  if (isFormula) {
    const inputs = modelSpec.inputs;
    const scope = {};
    const sliders = inputs.map(inp => {
      const val = state.sandboxParams[inp.id] !== undefined ? Number(state.sandboxParams[inp.id]) : Number(inp.value);
      scope[inp.id] = val;
      return `
        <div style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:12px;">
          <span style="min-width:120px">${esc(inp.label)}</span>
          <input type="range" data-sb-param="${esc(inp.id)}" min="${inp.min ?? 0}" max="${inp.max ?? 100}" step="${inp.step ?? 1}" value="${val}" style="flex:1" />
          <span style="font-family:var(--mono);min-width:75px;text-align:right">${val} ${esc(inp.unit || '')}</span>
        </div>
      `;
    }).join('');
    const computed = (modelSpec.formulas || []).map(f => {
      let out = 'n/a';
      try {
        // Safe arithmetic-only sandbox preview evaluator
        const expr = String(f.expr || '').replace(/[^0-9a-zA-Z_+\-*/().\s]/g, '');
        const keys = Object.keys(scope);
        const vals = keys.map(k => scope[k]);
        const fn = new Function(...keys, `return (${expr});`);
        const num = fn(...vals);
        out = Number.isFinite(num) ? num.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : String(num);
      } catch {}
      return `<span class="lineage-pill"><strong>${esc(f.label)}</strong>: ${esc(out)} ${esc(f.unit || '')}</span>`;
    }).join(' ');
    formulaHtml = `
      <div style="margin-top:10px;padding-top:10px;border-top:1px dashed #dfcaa6;">
        <div style="font-weight:600;font-size:12px;margin-bottom:4px;">公式参数原地试算（不污染原件）</div>
        ${sliders}
        <div style="margin-top:6px">${computed}</div>
      </div>
    `;
  }

  let guardHtml = '';
  if (state.sandboxGuardResult) {
    const gr = state.sandboxGuardResult;
    if (gr.blocked) {
      guardHtml = `
        <div class="guard-output blocked" data-testid="semantic-guard-blocked">
          <strong>机器级语义拦阻生效：${esc(gr.code)}</strong><br/>
          ${esc(gr.message)}
        </div>
      `;
    } else if (gr.ok && gr.result?.rows) {
      guardHtml = `
        <div class="guard-output ok" data-testid="semantic-guard-ok">
          <strong>声明式算子执行成功：${esc(gr.operator)}</strong> (${esc(gr.result.caliberNote)})
          <div style="margin-top:4px;font-family:var(--mono);font-size:11px;">
            ${gr.result.rows.map(r => esc(JSON.stringify(r))).join('<br/>')}
          </div>
        </div>
      `;
    }
  }

  return `
    <div class="sandbox-panel" id="act3-sandbox">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <div>
          <strong style="font-size:13px;">第三幕 · 原地沙盒与五维边界（M0 沙盒预览 · 不修改原件）</strong>
          <div style="font-size:11.5px;color:var(--ink-muted)">扩大「关注范围」绝不自动污染「统计计算范围」；混用存量/流量或不可加口径会被核心算子拦阻。</div>
        </div>
        <button class="btn btn-sm" id="btn-sandbox-reset">撤销 / 重置沙盒</button>
      </div>
      <div class="boundary-grid">
        ${dims.map(([k, title, desc]) => `
          <div class="boundary-card">
            <label><input type="checkbox" data-boundary-dim="${k}" ${b[k] ? 'checked' : ''} /> ${esc(title)}</label>
            <div style="color:var(--ink-soft);font-size:11px;margin-top:2px;">${esc(desc)}</div>
          </div>
        `).join('')}
      </div>
      ${formulaHtml}
      <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <span style="font-size:12px;color:var(--ink-muted);font-weight:600;">校验声明式算子护栏：</span>
        <button class="btn btn-sm btn-danger" data-guard-test="stock-plus-flow">试算：存量债务 + 年度流量</button>
        <button class="btn btn-sm btn-danger" data-guard-test="non-additive-share">试算：不可加占比直接求和</button>
        <button class="btn btn-sm btn-primary" data-guard-test="join-and-deflate">试算：跨表 join + CPI 平减</button>
      </div>
      ${guardHtml}
    </div>
  `;
}

export function bindSandboxEvents(container, actions) {
  container.querySelectorAll('[data-boundary-dim]').forEach(cb => {
    cb.addEventListener('change', () => actions.toggleBoundary(cb.dataset.boundaryDim, cb.checked));
  });
  container.querySelectorAll('[data-sb-param]').forEach(slider => {
    slider.addEventListener('input', () => actions.setSandboxParam(slider.dataset.sbParam, Number(slider.value)));
  });
  container.querySelectorAll('[data-guard-test]').forEach(btn => {
    btn.addEventListener('click', () => actions.runSemanticGuardTest(btn.dataset.guardTest));
  });
  const resetBtn = container.querySelector('#btn-sandbox-reset');
  if (resetBtn) resetBtn.addEventListener('click', () => actions.resetSandbox());
}
