import { esc, humanRelationLabel } from './shared.mjs';

/**
 * Macro Interactive System Atlas Map (SVG + Subsystem Cards with Pinned Local Traces)
 * Solves GPT's #1 Flow requirement: returning to the macro view keeps every local
 * experiment, saved run, and doubt trace visibly anchored on the whole system!
 */
export function renderMacroAtlas(state) {
  const atlas = state.atlas;
  if (!atlas) return '<div class="card">正在展开对象全景…</div>';
  const parts = atlas.parts || [];
  const q = state.focusQuestion.trim().toLowerCase();

  // Lay out top subsystems cleanly in a radial/layered SVG map (max 14 shown visually in SVG; all shown in cards)
  const visParts = parts.slice(0, 14);
  const width = 820;
  const height = 310;
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(visParts.length))));
  const rows = Math.ceil(visParts.length / cols);
  const pos = new Map();

  visParts.forEach((pt, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const xStep = width / (cols + 1);
    const yStep = height / (rows + 1);
    const xOffset = (r % 2 === 1 && cols >= 3) ? 18 : 0;
    pos.set(pt.id, { x: xStep * (c + 1) + xOffset, y: yStep * (r + 1) });
  });

  const arrows = (atlas.partFlows || []).map(fl => {
    const a = pos.get(fl.fromPartId);
    const b = pos.get(fl.toPartId);
    if (!a || !b) return '';
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
      stroke="${fl.hasCorrection ? '#a12626' : fl.kind === 'participation' ? '#224b6e' : '#c9c0b1'}"
      stroke-width="${fl.hasCorrection ? 2.4 : fl.count > 2 ? 2 : 1.2}"
      stroke-dasharray="${fl.hasCorrection ? '5 3' : fl.kind === 'participation' ? 'none' : '2 3'}"
      opacity="0.72" />`;
  }).join('');

  const nodes = visParts.map(pt => {
    const p = pos.get(pt.id);
    const traces = (state.tracesByNode[`part:${pt.id}`] || []).length;
    const matched = !q || pt.name.toLowerCase().includes(q) || (pt.members || []).some(m => m.title.toLowerCase().includes(q));
    const fill = pt.correctionCount > 0 ? '#fbeaea' : traces > 0 ? '#fbf1e2' : '#fffefb';
    const stroke = pt.correctionCount > 0 ? '#a12626' : traces > 0 ? '#945611' : '#8ea7bd';
    const shortName = pt.name.length > 10 ? `${pt.name.slice(0, 9)}…` : pt.name;
    return `
      <g class="atlas-svg-node" data-zoom-part="${esc(pt.id)}" style="cursor:pointer;opacity:${matched ? 1 : 0.35}">
        <rect x="${p.x - 68}" y="${p.y - 24}" width="136" height="48" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="${traces > 0 || pt.correctionCount > 0 ? 2 : 1.3}" />
        <text x="${p.x}" y="${p.y - 3}" text-anchor="middle" font-size="12" font-weight="600" fill="#1a1917">${esc(shortName)}</text>
        <text x="${p.x}" y="${p.y + 13}" text-anchor="middle" font-size="10.5" fill="#7b7469">${pt.memberCount} 条${pt.modelCount ? ` · ${pt.modelCount} 模型` : ''}${traces ? ` · ${traces} 痕迹` : ''}</text>
      </g>
    `;
  }).join('');

  const cardsHtml = parts.map(pt => {
    const traces = state.tracesByNode[`part:${pt.id}`] || [];
    const matched = !q || pt.name.toLowerCase().includes(q) || (pt.members || []).some(m => m.title.toLowerCase().includes(q));
    if (q && !matched) return '';
    return `
      <button class="subsystem-card ${pt.correctionCount > 0 ? 'has-correction' : ''} ${traces.length > 0 ? 'has-trace' : ''}" data-zoom-part="${esc(pt.id)}">
        <div class="subsystem-card-head">
          <div class="subsystem-card-title">${esc(pt.name)}</div>
          ${pt.correctionCount > 0 ? `<span class="badge badge-crimson">${pt.correctionCount} 纠正</span>` : ''}
        </div>
        <div class="subsystem-card-meta">
          <span>${pt.memberCount} 项记录</span>
          ${pt.datasetCount ? `<span>· ${pt.datasetCount} 数据表</span>` : ''}
          ${pt.modelCount ? `<span style="color:var(--ochre);font-weight:600">· ${pt.modelCount} 可调模型</span>` : ''}
        </div>
        ${traces.length > 0 ? `<div class="pinned-trace-pill" data-testid="macro-trace-pin">留有局部痕迹：${esc(traces[traces.length - 1].summary)}</div>` : ''}
        ${pt.entryTitle ? `<div style="font-size:11.5px;color:var(--ink-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">入口：${esc(pt.entryTitle)}</div>` : ''}
      </button>
    `;
  }).join('');

  const modelHighlights = (atlas.liveModels || []).slice(0, 6);

  return `
    <div class="card">
      <div class="card-title">
        <span>整体构成与流向图（点击任意部分深入，退回时你的实验结果会留在图上）</span>
        <span style="font-size:12px;color:var(--ink-muted);font-weight:400;">红虚线表示存在纠正或反例</span>
      </div>
      <div class="atlas-svg-wrap">
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">${arrows}${nodes}</svg>
      </div>
    </div>

    ${modelHighlights.length > 0 ? `
      <div class="card">
        <div class="card-title"><span>可直接动手运行的模型（改条件 · 看传导 · 存快照）</span></div>
        <div class="subsystem-grid">
          ${modelHighlights.map(lm => `
            <button class="subsystem-card" data-open-model="${esc(lm.id)}">
              <div class="subsystem-card-title">◈ ${esc(lm.title)}</div>
              <div class="subsystem-card-meta"><span class="badge badge-ochre">${lm.modelKind === 'boundary-model' ? '边界翻转模型' : '动态试算模型'}</span></div>
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-title"><span>全部组成部分（${parts.length} 个）</span></div>
      <div class="subsystem-grid">${cardsHtml || '<div style="color:var(--ink-muted)">没有符合当前关注词的部分</div>'}</div>
    </div>
  `;
}

/**
 * Micro 3-Column Directional Flow Diagram for a focused object
 * Replaces the flat pill dump with: Upstream Sources -> Focus Object -> Downstream Impacts & Rebuts
 * Includes 1-click Lazy Reification (reifyParticipation) on any selected edge!
 */
export function renderObjectDirectionalFlow(detail, graphData, selectedEdge) {
  const focusId = detail.presence.id;
  const focusTitle = detail.activeVersion?.title || focusId;
  const nodesById = new Map((graphData?.nodes || []).map(n => [n.id, n]));
  const edges = graphData?.edges || detail.participations || [];

  const upstream = [];
  const downstream = [];
  for (const e of edges) {
    if (e.to === focusId) {
      upstream.push({ edge: e, otherId: e.from, otherTitle: nodesById.get(e.from)?.title || e.from });
    } else if (e.from === focusId) {
      downstream.push({ edge: e, otherId: e.to, otherTitle: nodesById.get(e.to)?.title || e.to });
    }
  }

  const card = (item, arrowSymbol) => {
    const isCorr = item.edge.participationMode === 'counterexample' || /correct|rebut|纠正|反例/i.test(item.edge.relationType || '');
    return `
      <div class="flow-edge-card ${isCorr ? 'is-corr' : ''}" data-select-edge="${esc(item.edge.id)}">
        <div class="flow-edge-label">${arrowSymbol} ${esc(humanRelationLabel(item.edge.relationType))} ${item.edge.reifiedPresenceId ? '<span class="badge badge-plum">已独立成篇</span>' : ''}</div>
        <div class="flow-edge-target">${esc(item.otherTitle)}</div>
      </div>
    `;
  };

  let edgeDetailHtml = '';
  if (selectedEdge) {
    edgeDetailHtml = `
      <div class="margin-card" data-testid="edge-inspector">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>关系详情：${esc(humanRelationLabel(selectedEdge.relationType))}</strong>
          <button class="btn btn-sm" id="btn-close-edge">收起</button>
        </div>
        ${selectedEdge.conditions || selectedEdge.basis ? `<div style="font-size:12.5px;margin-top:5px;color:var(--ink-secondary)">${esc(selectedEdge.conditions || selectedEdge.basis)}</div>` : ''}
        <div style="margin-top:9px;display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" data-edge-jump="${esc(selectedEdge.from === focusId ? selectedEdge.to : selectedEdge.from)}">前往对方对象</button>
          <button class="btn btn-primary btn-sm" id="btn-reify-edge">${selectedEdge.reifiedPresenceId ? '打开这条关系的独立研究' : '把这条关系展开为独立研究对象'}</button>
        </div>
      </div>
    `;
  }

  return `
    ${edgeDetailHtml}
    <div class="card">
      <div class="card-title">
        <span>上下游联系与传导路径</span>
        <span style="font-size:12px;color:var(--ink-muted);font-weight:400;">点击任意连线可展开这条关系本身</span>
      </div>
      <div class="tri-flow">
        <div class="flow-col">
          <div class="flow-col-title">上游来源与依据 (${upstream.length})</div>
          ${upstream.slice(0, 10).map(it => card(it, '←')).join('') || '<div style="font-size:12px;color:var(--ink-muted);text-align:center;padding:12px;">暂无显式上游</div>'}
        </div>
        <div class="flow-col">
          <div class="flow-col-title">当前对象</div>
          <div class="flow-node-center">
            <div style="font-weight:700;font-size:14px;line-height:1.4;">${esc(focusTitle)}</div>
            <div style="font-size:11.5px;opacity:0.85;margin-top:6px;">${edges.length} 条关联路径</div>
          </div>
        </div>
        <div class="flow-col">
          <div class="flow-col-title">下游影响、延伸与反例 (${downstream.length})</div>
          ${downstream.slice(0, 10).map(it => card(it, '→')).join('') || '<div style="font-size:12px;color:var(--ink-muted);text-align:center;padding:12px;">暂无显式下游</div>'}
        </div>
      </div>
    </div>
  `;
}

export function bindFlowEvents(el, state, actions) {
  el.querySelectorAll('[data-zoom-part]').forEach(node => {
    node.addEventListener('click', () => actions.zoomIntoPart(node.dataset.zoomPart));
  });
  el.querySelectorAll('[data-open-model]').forEach(btn => {
    btn.addEventListener('click', () => actions.openModel(btn.dataset.openModel));
  });
  el.querySelectorAll('[data-select-edge]').forEach(card => {
    card.addEventListener('click', () => actions.selectEdge(card.dataset.selectEdge));
  });
  el.querySelectorAll('[data-edge-jump]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.edgeJump));
  });
  el.querySelector('#btn-close-edge')?.addEventListener('click', () => actions.closeEdgeInspector());
  el.querySelector('#btn-reify-edge')?.addEventListener('click', () => actions.reifySelectedEdge());
}
