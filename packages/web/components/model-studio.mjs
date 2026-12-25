import { esc, fmtNum } from './shared.mjs';

function renderSeriesSvg(seriesList) {
  if (!Array.isArray(seriesList) || seriesList.length === 0) return '';
  const width = 620;
  const height = 190;
  const padL = 46;
  const padR = 16;
  const padT = 22;
  const padB = 34;

  return seriesList.slice(0, 2).map(ser => {
    const pts = ser.points || [];
    const vals = pts.flatMap(p => [p.baseline, p.current]).filter(v => typeof v === 'number');
    const maxVal = Math.max(1, ...vals);
    const minVal = Math.min(0, ...vals);
    const range = Math.max(1, maxVal - minVal);
    const yOf = v => padT + ((maxVal - v) / range) * (height - padT - padB);
    const slotW = (width - padL - padR) / Math.max(1, pts.length);
    const barW = Math.min(26, slotW * 0.32);

    const bars = pts.map((p, idx) => {
      const cx = padL + slotW * idx + slotW / 2;
      const yBase = yOf(p.baseline ?? 0);
      const yCur = yOf(p.current ?? 0);
      const yZero = yOf(0);
      const bhBase = Math.max(1, Math.abs(yZero - yBase));
      const bhCur = Math.max(1, Math.abs(yZero - yCur));
      return `
        <g>
          <rect x="${cx - barW - 2}" y="${Math.min(yBase, yZero)}" width="${barW}" height="${bhBase}" rx="3" fill="#b7cde2" />
          <rect x="${cx + 2}" y="${Math.min(yCur, yZero)}" width="${barW}" height="${bhCur}" rx="3" fill="${p.current !== p.baseline ? '#c27119' : '#224b6e'}" />
          <text x="${cx + 2 + barW / 2}" y="${Math.max(12, Math.min(yCur, yZero) - 5)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${p.current !== p.baseline ? '#945611' : '#1a1917'}">${fmtNum(p.current, 1)}</text>
          <text x="${cx}" y="${height - 11}" text-anchor="middle" font-size="11.5" fill="#4e4941">${esc(p.stepLabel)}</text>
        </g>
      `;
    }).join('');

    return `
      <div class="chart-box">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;font-size:12px;">
          <strong>${esc(ser.name)}${ser.unit ? `（${esc(ser.unit)}）` : ''}</strong>
          <span style="color:var(--ink-muted)"><span style="display:inline-block;width:10px;height:10px;background:#b7cde2;border-radius:2px;margin-right:4px"></span>默认基准 &nbsp;<span style="display:inline-block;width:10px;height:10px;background:#224b6e;border-radius:2px;margin-right:4px"></span>当前试算 &nbsp;<span style="display:inline-block;width:10px;height:10px;background:#c27119;border-radius:2px;margin-right:4px"></span>已变动</span>
        </div>
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">
          <line x1="${padL}" y1="${yOf(0)}" x2="${width - padR}" y2="${yOf(0)}" stroke="#c9c0b1" stroke-width="1" />
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="11" fill="#7b7469">${fmtNum(maxVal, 0)}</text>
          <text x="${padL - 6}" y="${yOf(0) + 4}" text-anchor="end" font-size="11" fill="#7b7469">0</text>
          ${bars}
        </svg>
      </div>
    `;
  }).join('');
}

function renderBoundaryContractBar(state) {
  const b = state.boundary;
  const dims = [
    ['attention', '关注范围', '纳入视线，不自动参与加总'],
    ['composition', '实物组成', '物理或组织拆合边界'],
    ['accounting', '统计计算范围', '受单位、存量/流量与可加性约束'],
    ['causal', '因果影响范围', '传导机制与时滞范围'],
    ['temporal', '时间与批次', '发生时间与发布批次']
  ];
  return `
    <div class="card">
      <div class="card-title">
        <span>五维边界分开控制（扩大关注范围不会污染统计加总）</span>
      </div>
      <div class="boundary-grid">
        ${dims.map(([k, label, desc]) => `
          <div class="boundary-card">
            <label><input type="checkbox" data-boundary-dim="${k}" ${b[k] ? 'checked' : ''} /> ${esc(label)}</label>
            <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">${esc(desc)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export function renderModelStudio(state) {
  const runData = state.modelRunData;
  const atlasModels = state.atlas?.liveModels || [];

  // If no executable model is currently focused, present a welcoming launcher for all real models in this scope
  if (!runData) {
    return `
      <div class="card">
        <div class="card-title"><span>选择一个可运行模型开始亲手试算</span></div>
        ${atlasModels.length === 0
          ? '<div style="color:var(--ink-muted)">当前对象空间暂无可运行模型，可从左侧前往「方法迁移与反事实推演」。</div>'
          : `<div class="subsystem-grid">${atlasModels.map(m => `
              <button class="subsystem-card" data-open-model="${esc(m.id)}">
                <div class="subsystem-card-title">◈ ${esc(m.title)}</div>
                <div class="subsystem-card-meta"><span class="badge badge-ochre">${m.modelKind === 'boundary-model' ? '自由边界翻转' : '参数联动推演'}</span></div>
              </button>
            `).join('')}</div>`}
      </div>
      ${renderBoundaryContractBar(state)}
    `;
  }

  const ev = runData.evaluation;
  if (runData.modelKind === 'formula-model') {
    const inputsHtml = (ev.inputs || []).map(inp => `
      <div class="slider-row">
        <div class="slider-head">
          <span><strong>${esc(inp.label)}</strong>${inp.changed ? ` <span class="badge badge-ochre">已调整</span>` : ''}</span>
          <span class="tnum">${fmtNum(inp.current, 2)} ${esc(inp.unit || '')}</span>
        </div>
        <input type="range" data-formula-input="${esc(inp.id)}"
          min="${inp.min ?? 0}" max="${inp.max ?? 100}" step="${inp.step ?? 1}" value="${inp.current}" />
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-muted)">
          <span>基准: ${fmtNum(inp.baseline, 2)}</span>
          <span>${fmtNum(inp.min ?? 0, 0)} ~ ${fmtNum(inp.max ?? 100, 0)}</span>
        </div>
      </div>
    `).join('');

    const kpisHtml = (ev.outputs || []).slice(0, 12).map(o => {
      const changed = typeof o.delta === 'number' && Math.abs(o.delta) > 1e-6;
      return `
        <div class="kpi-card ${changed ? 'changed' : ''}">
          <div class="kpi-label">${esc(o.label)}</div>
          <div class="kpi-val">${o.error ? '错误' : fmtNum(o.current, 2)} <span style="font-size:11px;font-weight:400;color:var(--ink-muted)">${esc(o.unit || '')}</span></div>
          ${changed
            ? `<div class="kpi-delta ${o.delta > 0 ? 'up' : 'down'}">相对基准 ${o.delta > 0 ? '+' : ''}${fmtNum(o.delta, 2)}</div>`
            : `<div style="font-size:11px;color:var(--ink-muted)">基准 ${fmtNum(o.baseline, 2)}</div>`}
        </div>
      `;
    }).join('');

    return `
      <div class="card" data-testid="formula-studio">
        <div class="card-title">
          <span>◈ ${esc(ev.title || runData.title)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-reset-model">还原默认</button>
            <button class="btn btn-primary btn-sm" id="btn-save-run-snapshot">保存运行快照并回挂到全景图</button>
          </div>
        </div>
        ${ev.description ? `<p style="font-size:13px;color:var(--ink-secondary);margin:0 0 12px;">${esc(ev.description)}</p>` : ''}
        <div class="model-grid">
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px 14px;">
            <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);margin-bottom:10px;">调整条件（不修改原件）</div>
            ${inputsHtml}
          </div>
          <div>
            ${renderSeriesSvg(ev.series)}
          </div>
        </div>
        <div class="kpi-grid" style="margin-top:14px;">${kpisHtml}</div>
        ${ev.assumptions ? `<div style="font-size:12px;color:var(--ink-muted);padding-top:10px;border-top:1px dashed var(--border);"><strong>适用前提与限制：</strong>${esc(ev.assumptions)}</div>` : ''}
      </div>
      ${renderBoundaryContractBar(state)}
    `;
  }

  if (runData.modelKind === 'boundary-model') {
    const metricsHtml = (ev.currentYearMetrics || []).map(m => {
      const maxAbs = Math.max(1, Math.abs(m.baseTotal), Math.abs(m.scopeTotal));
      const basePct = Math.min(100, (Math.abs(m.baseTotal) / maxAbs) * 100);
      const scopePct = Math.min(100, (Math.abs(m.scopeTotal) / maxAbs) * 100);
      return `
        <div class="drawer-card" style="${m.flipped ? 'border-color:var(--crimson-bd);background:var(--crimson-bg);' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong>${esc(m.label)}</strong>
            ${m.flipped ? '<span class="badge badge-crimson" data-testid="boundary-flip-badge">方向翻转！</span>' : '<span class="badge badge-neutral">方向一致</span>'}
          </div>
          <div style="margin-top:7px;font-size:12px;" class="tnum">
            <div>基准范围 A：<strong>${fmtNum(m.baseTotal, 2)}</strong> ${esc(ev.unit)}</div>
            <div style="height:7px;background:#e8e3d9;border-radius:4px;overflow:hidden;margin:3px 0 6px;">
              <div style="height:100%;width:${basePct}%;background:${m.baseTotal < 0 ? '#b24b4b' : '#264c73'}"></div>
            </div>
            <div>对照范围 B：<strong>${fmtNum(m.scopeTotal, 2)}</strong> ${esc(ev.unit)}（差值 ${m.delta > 0 ? '+' : ''}${fmtNum(m.delta, 2)}）</div>
            <div style="height:7px;background:#e8e3d9;border-radius:4px;overflow:hidden;margin:3px 0;">
              <div style="height:100%;width:${scopePct}%;background:${m.scopeTotal < 0 ? '#a12626' : '#1c6447'}"></div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const yearBtns = (ev.years || []).length > 1
      ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px;">
          ${ev.years.map(yr => `<button class="btn btn-sm ${yr === ev.selectedYear ? 'btn-primary' : ''}" data-boundary-year="${yr}">${yr} 年</button>`).join('')}
        </div>`
      : '';

    const entityChips = (ev.entities || []).map(ent => {
      const cls = ent.inBase ? 'in-base' : ent.inScope ? 'in-scope-only' : '';
      const roleTag = ent.inBase ? 'A+B' : ent.inScope ? '仅B' : '未纳入';
      return `<button class="entity-chip ${cls}" data-toggle-entity="${esc(ent.id)}" title="点击切换该对象是否纳入对照范围 B">
        ${esc(ent.name)} <span style="opacity:0.75;font-size:10.5px;">${roleTag}</span>
      </button>`;
    }).join('');

    return `
      <div class="card" data-testid="boundary-studio">
        <div class="card-title">
          <span>◈ ${esc(ev.title || runData.title)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-reset-model">还原默认边界</button>
            <button class="btn btn-primary btn-sm" id="btn-save-run-snapshot">保存对照快照并回挂到全景图</button>
          </div>
        </div>
        ${ev.anyFlip
          ? `<div class="flip-banner" data-testid="boundary-any-flip">边界变更导致结论方向发生翻转！请留意哪些对象进了统计范围 B。</div>`
          : `<div class="no-flip-banner">当前年份与边界下，范围 A 与范围 B 的正负方向一致。试着点击下方实体标签增减范围 B。</div>`}
        ${yearBtns}
        <div class="grid-2">${metricsHtml}</div>
        <div style="margin-top:14px;">
          <div style="font-size:12px;font-weight:700;color:var(--ink-secondary);">点击切换纳入对照范围 B 的对象（蓝色为基准 A+B，琥珀为仅纳入 B）：</div>
          <div class="entity-chip-grid">${entityChips}</div>
        </div>
        ${ev.note ? `<div style="margin-top:12px;font-size:12px;color:var(--ink-muted);border-top:1px dashed var(--border);padding-top:8px;">${esc(ev.note)}</div>` : ''}
      </div>
      ${renderBoundaryContractBar(state)}
    `;
  }

  return `<div class="card"><div class="card-title"><span>运行快照详情</span></div><p>${esc(runData.evaluation?.spec?.summary || '')}</p></div>`;
}

export function bindModelStudioEvents(el, state, actions) {
  el.querySelectorAll('[data-open-model]').forEach(btn => btn.addEventListener('click', () => actions.openModel(btn.dataset.openModel)));
  el.querySelectorAll('[data-formula-input]').forEach(slider => {
    slider.addEventListener('input', () => actions.setFormulaParam(slider.dataset.formulaInput, Number(slider.value)));
  });
  el.querySelectorAll('[data-boundary-year]').forEach(btn => {
    btn.addEventListener('click', () => actions.setBoundaryYear(Number(btn.dataset.boundaryYear)));
  });
  el.querySelectorAll('[data-toggle-entity]').forEach(chip => {
    chip.addEventListener('click', () => actions.toggleBoundaryEntity(chip.dataset.toggleEntity));
  });
  el.querySelector('#btn-reset-model')?.addEventListener('click', () => actions.resetModelParams());
  el.querySelector('#btn-save-run-snapshot')?.addEventListener('click', () => actions.saveModelRun());
  el.querySelectorAll('[data-boundary-dim]').forEach(cb => {
    cb.addEventListener('change', () => actions.toggleBoundary(cb.dataset.boundaryDim, cb.checked));
  });
}
