import { esc } from './top-bar.mjs';
import { renderSandboxSection, bindSandboxEvents } from './sandbox.mjs';
import { renderTransferView, bindTransferEvents } from './transfer.mjs';

function renderFlowSvg(graphData, focusId) {
  const nodes = graphData?.nodes || [];
  if (nodes.length === 0) return '<div style="padding:12px;color:var(--ink-muted)">当前节点无邻接关系边</div>';
  const width = 760;
  const height = 250;
  const cx = width / 2;
  const cy = height / 2;
  const others = nodes.filter(n => n.id !== focusId).slice(0, 12);
  const pos = new Map([[focusId, { x: cx, y: cy }]]);
  others.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, others.length) - Math.PI / 2;
    pos.set(n.id, { x: cx + Math.cos(angle) * 240, y: cy + Math.sin(angle) * 92 });
  });

  const lines = (graphData.edges || []).map(e => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) return '';
    const isCorr = e.participationMode === 'counterexample' || /correct|纠正/i.test(e.relationType || '');
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${isCorr ? '#a42a2a' : '#b7c6d4'}" stroke-width="${isCorr ? 2.2 : 1.2}" stroke-dasharray="${isCorr ? '4 2' : 'none'}" />`;
  }).join('');

  const circles = [...pos.entries()].map(([id, pt]) => {
    const n = nodes.find(x => x.id === id);
    const isCenter = id === focusId;
    const label = (n?.title || id).slice(0, 12);
    return `
      <g class="svg-node" data-node-id="${esc(id)}" style="cursor:pointer">
        <rect x="${pt.x - 58}" y="${pt.y - 16}" width="116" height="32" rx="7" fill="${isCenter ? '#224b6e' : '#fffdf9'}" stroke="${isCenter ? '#224b6e' : '#9fb3c4'}" stroke-width="1.3" />
        <text x="${pt.x}" y="${pt.y + 4}" text-anchor="middle" font-size="11" fill="${isCenter ? '#ffffff' : '#1d1b18'}">${esc(label)}</text>
      </g>
    `;
  }).join('');

  return `<div class="flow-svg-box"><svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">${lines}${circles}</svg></div>`;
}

function renderInspector(state) {
  const sel = state.selectedAnchor;
  if (!sel) return '';
  return `
    <div class="inspector-box" id="act2-inspector" data-testid="in-place-inspector">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <strong>第二幕 · 原地展开检查（不跳丢当前现场）</strong>
        <button class="btn btn-sm" id="btn-close-inspector">收起</button>
      </div>
      <div style="margin-top:6px;font-size:12.5px;"><strong>定位类型：</strong><span class="badge badge-neutral badge-mono">${esc(sel.anchor.locator.kind)}</span></div>
      <div style="margin-top:3px;font-size:12.5px;"><strong>稳定坐标 URI：</strong><span class="uri-pill">${esc(sel.uri || '')}</span></div>
      <div style="margin-top:6px;font-size:12.5px;">${esc(sel.excerpt)}</div>
      ${sel.meta ? `<div style="margin-top:4px;font-size:11.5px;color:var(--ink-muted)">${esc(sel.meta)}</div>` : ''}
      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" id="btn-promote-anchor">升格为独立对象 (保留 originAnchor)</button>
        <button class="btn btn-sm" id="btn-flag-trace">在此节点留下疑点痕迹</button>
      </div>
    </div>
  `;
}

function renderDatasetTable(rep, focusId, versionId, selectedRowKey) {
  const cols = rep.columns || [];
  const rows = rep.rows || [];
  const keyCol = rep.keyColumn;
  return `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;font-size:12px;">
      <span class="badge badge-neutral">主键列: ${esc(keyCol)}</span>
      <span class="badge badge-neutral">存量/流量: ${esc(rep.stockFlow || 'categorical')}</span>
      <span class="badge badge-neutral">价格口径: ${esc(rep.priceBasis || 'n/a')}</span>
      <span class="badge ${rep.nonAdditive ? 'badge-warn' : 'badge-adopted'}">${rep.nonAdditive ? '不可加 (nonAdditive)' : '可加'}</span>
      <span class="badge badge-neutral">共 ${rep.rowCount ?? rows.length} 行</span>
    </div>
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead>
        <tbody>
          ${rows.slice(0, 50).map((r, idx) => {
            const cells = Array.isArray(r) ? r : cols.map(c => r[c.name]);
            const rKey = Array.isArray(r) ? String(r[0] ?? idx) : String(r[keyCol] ?? idx);
            const selected = selectedRowKey === rKey;
            return `<tr class="clickable-row ${selected ? 'selected' : ''}" data-row-key="${esc(rKey)}" data-row-preview="${esc(cells.join(' | '))}">
              ${cells.map(v => `<td>${v === null || v === undefined ? '<em style="color:var(--ink-soft)">null</em>' : esc(v)}</td>`).join('')}
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div style="font-size:11px;color:var(--ink-soft);margin-top:4px;">点击任意数据行可原地展开其 rowKey 锚点并升格为独立对象（不炸碎原表）。</div>
  `;
}

export function renderLeftRail(el, state, actions) {
  if (state.fixtureId && state.fixtureData) {
    const list = state.fixtureData.presences || [];
    el.innerHTML = `
      <div class="rail-section">
        <div class="rail-title">固件存在单元 (${list.length})</div>
        ${list.map(p => {
          const v = p.versions[p.versions.length - 1];
          return `<button class="object-item ${state.focusPresenceId === p.id ? 'active' : ''}" data-fx-pid="${esc(p.id)}">
            <div class="object-item-title">${esc(v.title || '(无标题念头)')}</div>
            <div class="object-item-meta"><span class="badge badge-neutral badge-mono">${esc(v.representationType)}</span><span>${esc(p.maturity)}</span></div>
          </button>`;
        }).join('')}
      </div>
    `;
    el.querySelectorAll('[data-fx-pid]').forEach(btn => {
      btn.addEventListener('click', () => actions.selectFixturePresence(btn.dataset.fxPid));
    });
    return;
  }

  const items = state.scopeData?.presences?.items || [];
  el.innerHTML = `
    <div class="rail-section">
      <div class="rail-title">空间采用对象 (${items.length})</div>
      ${items.map(it => {
        const traceCount = (state.tracesByNode[it.id] || []).length;
        return `<button class="object-item ${state.focusPresenceId === it.id ? 'active' : ''}" data-pid="${esc(it.id)}">
          <div class="object-item-title">${esc(it.title)}</div>
          <div class="object-item-meta">
            <span class="badge badge-neutral badge-mono">${esc(it.representationType)}</span>
            ${it.versionCount > 1 ? `<span>v×${it.versionCount}</span>` : ''}
            ${traceCount > 0 ? `<span class="crumb-trace">${traceCount}</span>` : ''}
          </div>
        </button>`;
      }).join('')}
    </div>
  `;
  el.querySelectorAll('[data-pid]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.pid));
  });
}

export function renderCanvas(el, state, actions) {
  // Transfer lens can run directly from any scope or fixture
  if (state.activeLens === 'transfer') {
    const lenses = [
      ['flow', '运行流 Flow'], ['read', '连续导读 Read'], ['data', '构成分布 Data'],
      ['bitemporal', '演化与批次 Bitemporal'], ['competing', '竞争论证 Competing'], ['transfer', '方法迁移 Transfer']
    ];
    el.innerHTML = `
      <div class="lens-bar">${lenses.map(([k, l]) => `<button class="lens-btn ${state.activeLens === k ? 'active' : ''}" data-lens="${k}">${l}</button>`).join('')}</div>
      ${renderTransferView(state)}
      ${renderSandboxSection(state)}
    `;
    el.querySelectorAll('[data-lens]').forEach(b => b.addEventListener('click', () => actions.setLens(b.dataset.lens)));
    bindTransferEvents(el, actions);
    bindSandboxEvents(el, actions);
    return;
  }

  // Fixture mode rendering
  if (state.fixtureId && state.fixtureData) {
    const fx = state.fixtureData;
    const p = fx.presences.find(x => x.id === state.focusPresenceId) || fx.presences[0];
    const v = p.versions[p.versions.length - 1];
    const corr = (fx.computed?.surfacing || []).filter(s => s.kind === 'correction' || s.kind === 'counterexample');
    const lineage = fx.computed?.lineageDemo;
    const impact = fx.computed?.impactDemo;

    el.innerHTML = `
      ${corr.length > 0 ? `
        <div class="correction-banner">
          <div class="correction-banner-title"><span>纠正优先提醒 (Correction-First · 先于正文浮现)</span><span>${corr.length} 条</span></div>
          ${corr.map(c => `<div class="correction-item"><span><strong>${esc(c.title)}</strong> — ${esc(c.summary)}</span></div>`).join('')}
        </div>
      ` : ''}
      <div class="object-header">
        <div class="object-meta-row">
          <span class="badge badge-warn">M0 参考固件 · ${esc(fx.domain)}</span>
          <span class="badge badge-neutral badge-mono">${esc(p.id)}</span>
          <span class="badge badge-neutral">${esc(p.maturity)}</span>
        </div>
        <h1>${esc(v.title || '(无标题初始念头)')}</h1>
      </div>
      <div class="lens-bar">
        ${[['flow', '运行流 Flow'], ['read', '连续导读 Read'], ['data', '构成分布 Data'], ['bitemporal', '演化与批次 Bitemporal'], ['competing', '竞争论证 Competing'], ['transfer', '方法迁移 Transfer']].map(([k, l]) =>
          `<button class="lens-btn ${state.activeLens === k ? 'active' : ''}" data-lens="${k}">${l}</button>`
        ).join('')}
      </div>
      <div class="card">
        <div class="card-title"><span>内容表示 (${esc(v.representationType)})</span></div>
        <p>${esc(v.body)}</p>
        ${v.representation?.type === 'dataset' ? renderDatasetTable(v.representation, p.id, v.id, state.selectedAnchor?.rowKey) : ''}
      </div>
      ${impact ? `
        <div class="card">
          <div class="card-title"><span>四档影响分化对照（numeric vs caliber-prose-only）</span></div>
          <div class="competing-grid">
            <div class="drawer-card"><strong>数值修订：</strong> recalculate ${impact.numericChange.counts.recalculate} · review ${impact.numericChange.counts.review} · unaffected ${impact.numericChange.counts.unaffected} · unknown ${impact.numericChange.counts.unknown}</div>
            <div class="drawer-card"><strong>仅改口径说明：</strong> recalculate ${impact.caliberOnlyChange.counts.recalculate} · review ${impact.caliberOnlyChange.counts.review} · unaffected ${impact.caliberOnlyChange.counts.unaffected} · unknown ${impact.caliberOnlyChange.counts.unknown}</div>
          </div>
        </div>
      ` : ''}
      ${lineage ? `
        <div class="card">
          <div class="card-title"><span>双向身份连续性（1→3 拆分 + 合并后再拆分）</span></div>
          <div>祖先: ${lineage.ancestors.map(esc).join(', ') || '无'} · 后代: ${lineage.descendants.map(esc).join(', ')} · 争议断言: ${lineage.contestedAssertions.length}</div>
        </div>
      ` : ''}
      ${renderSandboxSection(state)}
    `;
    el.querySelectorAll('[data-lens]').forEach(b => b.addEventListener('click', () => actions.setLens(b.dataset.lens)));
    bindSandboxEvents(el, actions);
    return;
  }

  // Real migrated v4 Presence rendering
  const detail = state.presenceDetail;
  if (!detail) {
    el.innerHTML = `<div class="card">正在加载真实迁入工作区…</div>`;
    return;
  }

  const p = detail.presence;
  const v = detail.activeVersion;
  const rep = v.representation || {};
  const corrItems = (detail.surfacing || []).filter(s => s.kind === 'correction' || s.kind === 'counterexample');
  const scopeCorr = corrItems.length > 0 ? corrItems : (state.scopeData?.surfacing || []).filter(s => s.kind === 'correction' || s.kind === 'counterexample').slice(0, 2);

  const lenses = [
    ['flow', '运行流 Flow'],
    ['read', '连续导读 Read'],
    ['data', '构成分布 Data'],
    ['bitemporal', '演化与批次 Bitemporal'],
    ['competing', '竞争论证 Competing'],
    ['transfer', '方法迁移 Transfer']
  ];

  const adpBadge = detail.adoptionState.state === 'adopted'
    ? '<span class="badge badge-adopted">空间已采用</span>'
    : detail.adoptionState.state === 'historical'
      ? '<span class="badge badge-historical">历史版本</span>'
      : '<span class="badge badge-candidate">候选分支</span>';

  let mainBody = '';
  if (state.activeLens === 'flow') {
    const edges = state.graphData?.edges || detail.participations || [];
    mainBody = `
      <div class="card">
        <div class="card-title"><span>第一幕 · 系统运行流与邻接关系（点击节点深入 · 点击边原地检查）</span><span class="badge badge-neutral">${edges.length} 条参与关系</span></div>
        ${renderFlowSvg(state.graphData, p.id)}
        <div>
          ${edges.slice(0, 24).map(e => {
            const isCorr = e.participationMode === 'counterexample' || /correct|纠正/i.test(e.relationType || '');
            return `<button class="edge-chip ${isCorr ? 'counterexample' : ''}" data-edge-id="${esc(e.id)}" data-edge-desc="${esc(`${e.from} —[${e.relationType}]→ ${e.to} · mode=${e.participationMode || 'unknown'}`)}">
              <span>${esc(e.relationType)}</span>
              <span class="badge badge-neutral badge-mono">${esc(e.participationMode || 'unknown')}</span>
            </button>`;
          }).join('') || '<span style="color:var(--ink-muted)">无外联边</span>'}
        </div>
      </div>
      ${rep.type === 'dataset' ? `<div class="card"><div class="card-title">关联数据表</div>${renderDatasetTable(rep, p.id, v.id, state.selectedAnchor?.rowKey)}</div>` : ''}
    `;
  } else if (state.activeLens === 'read') {
    const paras = String(v.body || '').split(/\n+/).filter(Boolean);
    mainBody = `
      <div class="card">
        <div class="card-title"><span>连续导读（点击任意段落原地展开出处并支持升格为独立对象）</span></div>
        ${paras.length ? paras.map((para, i) => `
          <div class="prose-para ${state.selectedAnchor?.paraIndex === i ? 'selected' : ''}" data-para-idx="${i}" data-para-text="${esc(para)}">${esc(para)}</div>
        `).join('') : '<div style="color:var(--ink-muted)">(此存在单元无正文段落)</div>'}
      </div>
      ${rep.type === 'dataset' ? `<div class="card"><div class="card-title">内嵌数据表</div>${renderDatasetTable(rep, p.id, v.id, state.selectedAnchor?.rowKey)}</div>` : ''}
    `;
  } else if (state.activeLens === 'data') {
    if (rep.type === 'dataset') {
      mainBody = `<div class="card"><div class="card-title"><span>构成分布 · 结构化数据表</span></div>${renderDatasetTable(rep, p.id, v.id, state.selectedAnchor?.rowKey)}</div>`;
    } else if (rep.type === 'model') {
      mainBody = `<div class="card"><div class="card-title"><span>模型结构 (${esc(rep.modelKind)})</span></div><div class="code-box">${esc(JSON.stringify(rep.spec, null, 2))}</div></div>`;
    } else {
      mainBody = `<div class="card"><div class="card-title"><span>结构元数据</span></div><div class="code-box">${esc(JSON.stringify({ presence: p, representationType: v.representationType, note: v.note, epistemic: v.epistemic }, null, 2))}</div></div>`;
    }
  } else if (state.activeLens === 'bitemporal') {
    const impact = state.impactData;
    mainBody = `
      <div class="card">
        <div class="card-title"><span>双时态版本链（点击任意版本切换查看）</span></div>
        ${p.versionSummaries.map(vs => `
          <div class="drawer-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <span class="badge ${vs.adoption.state === 'adopted' ? 'badge-adopted' : vs.adoption.state === 'historical' ? 'badge-historical' : 'badge-candidate'}">${esc(vs.adoption.state)}</span>
              <strong>${esc(vs.title || vs.id)}</strong>
              <div style="font-size:11px;color:var(--ink-soft);font-family:var(--mono)">ver=${esc(vs.id)} · at=${esc(vs.at)} ${vs.releaseVintage ? `· vintage=${esc(vs.releaseVintage)}` : ''}</div>
            </div>
            <button class="btn btn-sm" data-switch-ver="${esc(vs.id)}">查看此版</button>
          </div>
        `).join('')}
      </div>
      ${impact ? `
        <div class="card">
          <div class="card-title">
            <span>四档影响分析（${esc(impact.changeType)}）</span>
            <select id="impact-change-type" aria-label="修订类型">
              <option value="numeric-data-change" ${state.impactChangeType === 'numeric-data-change' ? 'selected' : ''}>数值变更 (numeric)</option>
              <option value="caliber-prose-only-change" ${state.impactChangeType === 'caliber-prose-only-change' ? 'selected' : ''}>仅改口径说明 (caliber-only)</option>
            </select>
          </div>
          <div class="competing-grid">
            <div class="drawer-card"><strong>重算 (recalculate): ${impact.counts.recalculate}</strong><div style="font-size:11px;color:var(--ink-muted)">${impact.recalculate.map(x => esc(x.title)).join('、') || '无'}</div></div>
            <div class="drawer-card"><strong>复核 (review): ${impact.counts.review}</strong><div style="font-size:11px;color:var(--ink-muted)">${impact.review.map(x => esc(x.title)).join('、') || '无'}</div></div>
            <div class="drawer-card"><strong>不受影响 (unaffected): ${impact.counts.unaffected}</strong><div style="font-size:11px;color:var(--ink-muted)">${impact.unaffected.map(x => esc(x.title)).join('、') || '无'}</div></div>
            <div class="drawer-card"><strong>无法判断 (unknown): ${impact.counts.unknown}</strong><div style="font-size:11px;color:var(--ink-muted)">${impact.unknown.map(x => esc(x.title)).join('、') || '无'}</div></div>
          </div>
        </div>
      ` : ''}
    `;
  } else if (state.activeLens === 'competing') {
    const props = (state.scopeData?.proposals || []).filter(pr => pr.status === 'open');
    mainBody = `
      <div class="card">
        <div class="card-title"><span>竞争论证与开放提案并列对照（反对不删原文）</span></div>
        <div class="competing-grid">
          <div class="drawer-card">
            <span class="badge badge-adopted">当前采用 / 查看态</span>
            <h3 style="margin:6px 0 4px;font-size:14px;">${esc(v.title)}</h3>
            <p style="font-size:12px;color:var(--ink-muted)">${esc((v.body || '').slice(0, 260))}</p>
          </div>
          ${props.slice(0, 3).map(pr => `
            <div class="drawer-card">
              <span class="badge badge-warn">竞争提案 · ${esc(pr.status)}</span>
              <h3 style="margin:6px 0 4px;font-size:14px;">${esc(pr.title || pr.id)}</h3>
              <p style="font-size:12px;color:var(--ink-muted)">${esc((pr.reason || '').slice(0, 220))}</p>
              <div style="font-size:11px;color:var(--ink-soft)">作者: ${esc(pr.author)}</div>
            </div>
          `).join('') || '<div class="drawer-card" style="color:var(--ink-muted)">当前空间暂无开放竞争提案</div>'}
        </div>
      </div>
    `;
  }

  el.innerHTML = `
    ${scopeCorr.length > 0 ? `
      <div class="correction-banner" data-testid="correction-banner">
        <div class="correction-banner-title">
          <span>Correction-First 纠正与反例优先浮现</span>
          <span>${scopeCorr.length} 条生效</span>
        </div>
        ${scopeCorr.slice(0, 3).map(c => `
          <div class="correction-item">
            <span><span class="badge badge-correction">${esc(c.kind)}</span> <strong>${esc(c.title)}</strong> — ${esc((c.summary || '').slice(0, 120))}</span>
            ${c.sourceAnchor?.presenceId ? `<button class="btn btn-sm" data-corr-jump="${esc(c.sourceAnchor.presenceId)}">核查</button>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div class="object-header">
      <div class="object-meta-row">
        ${adpBadge}
        <span class="badge badge-neutral badge-mono">${esc(v.representationType)}</span>
        <span class="badge badge-neutral">${esc(p.maturity)}</span>
        ${v.releaseVintage ? `<span class="badge badge-historical">批次 ${esc(v.releaseVintage)}</span>` : ''}
        ${p.originAnchor ? `<button class="btn btn-sm" data-jump-origin="${esc(p.originAnchor.presenceId)}">← 回到 originAnchor 现场</button>` : ''}
      </div>
      <h1>${esc(v.title || '(无标题)')}</h1>
      <div class="object-meta-row">
        <span class="uri-pill">${esc(detail.displayUri || detail.uri)}</span>
      </div>
    </div>

    <div class="lens-bar" role="tablist">
      ${lenses.map(([k, label]) => `<button class="lens-btn ${state.activeLens === k ? 'active' : ''}" role="tab" aria-selected="${state.activeLens === k}" data-lens="${k}">${label}</button>`).join('')}
    </div>

    ${renderInspector(state)}
    ${mainBody}
    ${renderSandboxSection(state)}
  `;

  el.querySelectorAll('[data-lens]').forEach(btn => btn.addEventListener('click', () => actions.setLens(btn.dataset.lens)));
  el.querySelectorAll('[data-corr-jump]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.corrJump)));
  el.querySelectorAll('[data-jump-origin]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.jumpOrigin)));
  el.querySelectorAll('[data-switch-ver]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(p.id, btn.dataset.switchVer)));
  el.querySelectorAll('.svg-node').forEach(node => node.addEventListener('click', () => actions.openPresence(node.dataset.nodeId)));
  el.querySelectorAll('[data-edge-id]').forEach(btn => btn.addEventListener('click', () => actions.inspectEdge(btn.dataset.edgeId, btn.dataset.edgeDesc)));
  el.querySelectorAll('[data-para-idx]').forEach(div => div.addEventListener('click', () => actions.inspectProse(Number(div.dataset.paraIdx), div.dataset.paraText)));
  el.querySelectorAll('[data-row-key]').forEach(tr => tr.addEventListener('click', () => actions.inspectRow(tr.dataset.rowKey, tr.dataset.rowPreview)));
  const ctSel = el.querySelector('#impact-change-type');
  if (ctSel) ctSel.addEventListener('change', () => actions.setImpactChangeType(ctSel.value));

  const closeInsp = el.querySelector('#btn-close-inspector');
  if (closeInsp) closeInsp.addEventListener('click', () => actions.closeInspector());
  const promoteBtn = el.querySelector('#btn-promote-anchor');
  if (promoteBtn) promoteBtn.addEventListener('click', () => actions.promoteSelectedAnchor());
  const flagBtn = el.querySelector('#btn-flag-trace');
  if (flagBtn) flagBtn.addEventListener('click', () => actions.flagCurrentTrace());

  bindSandboxEvents(el, actions);
}
