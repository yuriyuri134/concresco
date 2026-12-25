import { esc } from './shared.mjs';

export function renderDataStudio(state) {
  const detail = state.presenceDetail;
  const rep = detail?.activeVersion?.representation || {};
  const isDataset = rep.type === 'dataset';
  const scopeDatasets = (state.scopeData?.presences?.items || []).filter(it => it.representationType === 'dataset');

  let tableHtml = '';
  if (isDataset) {
    const cols = rep.columns || [];
    const rows = rep.rows || [];
    const keyCol = rep.keyColumn;
    tableHtml = `
      <div class="card">
        <div class="card-title">
          <span>结构化数据表（点击任意一行可单独追问或升格为独立对象）</span>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="badge badge-neutral">主键：${esc(keyCol)}</span>
            <span class="badge ${rep.nonAdditive ? 'badge-ochre' : 'badge-forest'}">${rep.nonAdditive ? '不可直接相加' : '可加'}</span>
            <span class="badge badge-neutral">共 ${rep.rowCount ?? rows.length} 行</span>
          </div>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.slice(0, 50).map((r, idx) => {
                const cells = Array.isArray(r) ? r : cols.map(c => r[c.name]);
                const rKey = Array.isArray(r) ? String(r[0] ?? idx) : String(r[keyCol] ?? idx);
                const selected = state.selectedAnchor?.rowKey === rKey;
                return `<tr class="clickable-row ${selected ? 'selected' : ''}" data-row-key="${esc(rKey)}" data-row-preview="${esc(cells.join(' | '))}">
                  ${cells.map(v => `<td>${v === null || v === undefined ? '<em style="color:var(--ink-muted)">缺失</em>' : esc(v)}</td>`).join('')}
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    tableHtml = `
      <div class="card">
        <div class="card-title"><span>当前对象不是数据表 · 你可以直接打开本空间的数据表</span></div>
        <div class="subsystem-grid">
          ${scopeDatasets.slice(0, 8).map(ds => `
            <button class="subsystem-card" data-open-ds="${esc(ds.id)}">
              <div class="subsystem-card-title">${esc(ds.title)}</div>
              <div class="subsystem-card-meta"><span class="badge badge-forest">数据表</span></div>
            </button>
          `).join('') || '<div style="color:var(--ink-muted)">本空间暂无数据表</div>'}
        </div>
      </div>
    `;
  }

  let guardHtml = '';
  if (state.tableOpResult) {
    const gr = state.tableOpResult;
    if (gr.blocked) {
      guardHtml = `<div class="guard-box blocked" data-testid="semantic-guard-blocked"><strong>口径保护已拦截：</strong>${esc(gr.message)}</div>`;
    } else if (gr.ok) {
      const preview = gr.result?.rows
        ? `共生成 ${gr.result.rows.length} 行（${esc(gr.result.caliberNote || '')}）`
        : `${esc(gr.result?.op || '')} = ${esc(gr.result?.value)} ${esc(gr.result?.unit || '')}`;
      guardHtml = `<div class="guard-box ok" data-testid="semantic-guard-ok"><strong>运算完成：</strong>${preview}</div>`;
    }
  }

  return `
    ${tableHtml}
    <div class="card">
      <div class="card-title"><span>跨表运算与口径护栏验证（不修改原表）</span></div>
      <p style="font-size:12.5px;color:var(--ink-secondary);margin:0 0 10px;">
        不同口径的数字（如存量债务与年度流量、或不可加的州占比）如果直接拿去相加，系统会主动拦截并说明原因；而按年份/主键对齐做跨表平减则会顺利计算出实际值。
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-danger btn-sm" data-guard-test="stock-plus-flow">检验拦截：存量债务 + 年度流量</button>
        <button class="btn btn-danger btn-sm" data-guard-test="non-additive-share">检验拦截：不可加占比求和</button>
        <button class="btn btn-primary btn-sm" data-guard-test="join-and-deflate">演示可行：跨表对齐 + 通胀平减</button>
      </div>
      ${guardHtml}
    </div>
  `;
}

export function bindDataStudioEvents(el, actions) {
  el.querySelectorAll('[data-row-key]').forEach(tr => tr.addEventListener('click', () => actions.inspectRow(tr.dataset.rowKey, tr.dataset.rowPreview)));
  el.querySelectorAll('[data-open-ds]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.openDs)));
  el.querySelectorAll('[data-guard-test]').forEach(btn => btn.addEventListener('click', () => actions.runSemanticGuardTest(btn.dataset.guardTest)));
}
