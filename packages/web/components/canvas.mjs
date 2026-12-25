import { esc, renderEpistemicStrip, renderCorrectionBanner, renderTechDetails } from './shared.mjs';
import { renderAtlasRail } from './atlas-rail.mjs';
import { renderMacroAtlas, renderObjectDirectionalFlow, bindFlowEvents } from './flow-canvas.mjs';
import { renderReadView, bindReadViewEvents } from './read-view.mjs';
import { renderModelStudio, bindModelStudioEvents } from './model-studio.mjs';
import { renderDataStudio, bindDataStudioEvents } from './data-studio.mjs';
import { renderEvolutionView, bindEvolutionViewEvents } from './evolution-view.mjs';
import { renderTransferStudio, bindTransferStudioEvents } from './transfer-studio.mjs';

export function renderLeftRail(el, state, actions) {
  renderAtlasRail(el, state, actions);
}

function renderAnchorInspector(state) {
  const sel = state.selectedAnchor;
  if (!sel) return '';
  return `
    <div class="margin-card" data-testid="anchor-inspector">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong>已选中局部 · ${esc(sel.label || '原文片段')}</strong>
        <button class="btn btn-sm" id="btn-close-inspector">收起</button>
      </div>
      <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:5px;">${esc(sel.excerpt)}</div>
      <div style="margin-top:9px;display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" id="btn-promote-anchor">独立成新想法（保留原始出处）</button>
        <button class="btn btn-sm" id="btn-flag-anchor-trace">在此挂一个疑点</button>
      </div>
    </div>
  `;
}

export function renderCanvas(el, state, actions) {
  // 1) Cross-domain fixture view
  if (state.fixtureId && state.fixtureData) {
    const fx = state.fixtureData;
    const p = fx.presences.find(x => x.id === state.focusPresenceId) || fx.presences[0];
    const ver = p?.versions?.[p.versions.length - 1];
    el.innerHTML = `
      <div class="hero-header">
        <span class="badge badge-plum">跨领域验证样例 · ${esc(fx.scope?.name || fx.fixtureId)}</span>
        <h1>${esc(ver?.title || '（无标题初始念头）')}</h1>
        <p class="hero-subtitle">${esc(fx.description || '')}</p>
      </div>
      <div class="view-tabs">
        <button class="view-tab ${state.activeLens !== 'transfer' ? 'active' : ''}" data-lens="read">查看样例内容</button>
        <button class="view-tab ${state.activeLens === 'transfer' ? 'active' : ''}" data-lens="transfer">方法迁移与反事实推演</button>
      </div>
      ${state.activeLens === 'transfer'
        ? renderTransferStudio(state)
        : `<div class="card"><p class="editorial-prose" style="margin:0;">${esc(ver?.body || JSON.stringify(ver?.representation || {}, null, 2))}</p></div>`}
      ${renderTechDetails({ presenceId: p?.id, versionId: ver?.id, repType: ver?.representationType })}
    `;
    el.querySelectorAll('[data-lens]').forEach(btn => btn.addEventListener('click', () => actions.setLens(btn.dataset.lens)));
    if (state.activeLens === 'transfer') bindTransferStudioEvents(el, actions);
    return;
  }

  // 2) Cross-object Transfer Lab (independent of focused object)
  if (state.activeLens === 'transfer') {
    el.innerHTML = `
      <div class="hero-header">
        <span class="badge badge-plum">方法迁移与反事实实验</span>
        <h1>把在一个领域提炼的方法，搬到另一个现场检验</h1>
        <p class="hero-subtitle">不隐藏失效的前提：严格模式下自动隔离不可靠输出；反事实模式下强制留痕理由并禁止直接采纳为事实。</p>
      </div>
      <div class="view-tabs">
        <button class="view-tab" id="btn-exit-transfer">← 返回对象现场</button>
        <button class="view-tab active">方法迁移与反事实推演</button>
      </div>
      ${renderTransferStudio(state)}
    `;
    el.querySelector('#btn-exit-transfer').addEventListener('click', () => actions.setLens(state.overviewMode ? 'flow' : 'read'));
    bindTransferStudioEvents(el, actions);
    return;
  }

  // 3) Macro Structural Atlas Overview
  if (state.overviewMode) {
    const atlas = state.atlas;
    if (!atlas) {
      el.innerHTML = '<div class="card">正在加载对象全景…</div>';
      return;
    }
    const scopeSurfacing = state.scopeData?.surfacing || [];
    el.innerHTML = `
      <div class="hero-header">
        <span class="badge badge-slate">全景结构 · ${atlas.parts.length} 个组成部分 · ${atlas.totalAdopted} 条已采用</span>
        <h1>${esc(atlas.scopeName)}</h1>
        ${atlas.scopeDescription ? `<p class="hero-subtitle">${esc(atlas.scopeDescription)}</p>` : ''}
      </div>
      ${renderCorrectionBanner(scopeSurfacing)}
      ${renderMacroAtlas(state)}
      ${renderTechDetails({
        presenceId: atlas.scopeId,
        versionId: atlas.structureHead,
        repType: 'scope-atlas',
        rawJson: { scopeId: atlas.scopeId, structureHead: atlas.structureHead, reason: atlas.structureReason }
      })}
    `;
    el.querySelectorAll('[data-corr-jump]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.corrJump)));
    bindFlowEvents(el, state, actions);
    return;
  }

  // 4) Focused Object Living Canvas
  const detail = state.presenceDetail;
  if (!detail) {
    el.innerHTML = '<div class="card">正在打开对象…</div>';
    return;
  }
  const ver = detail.activeVersion;
  const rep = ver.representation || {};
  const isModel = rep.type === 'model' && (rep.modelKind === 'formula-model' || rep.modelKind === 'boundary-model');
  const isDataset = rep.type === 'dataset';
  const epistemic = state.modelRunData?.epistemicLayer || detail.epistemicLayer || (
    (detail.surfacing || []).some(s => s.kind === 'correction' || s.kind === 'counterexample')
      ? { layer: 'correction', tone: 'crimson', label: '存在生效纠正或反例', guidance: '该对象的原有判断受到纠正或反例约束，请先看顶部提醒。' }
      : isModel
        ? { layer: 'sandbox', tone: 'ochre', label: '可运行试算模型 · 未采纳', guidance: '拖动参数或切换边界不会改动原件，可随时保存运行快照。' }
        : isDataset
          ? { layer: 'fact', tone: 'forest', label: '结构化数据表', guidance: '已标注主键与可加性口径，点击任意行可独立追问或验证跨表护栏。' }
          : { layer: 'mechanism', tone: 'plum', label: '论述与机制解释', guidance: '点击正文任意段落可原地留痕或升格为独立对象，保留原始出处。' }
  );

  const tabs = [
    ['flow', '联系与流向'],
    ['read', '连续阅读'],
    ['model', isModel ? '◈ 亲手试算' : '可调模型'],
    ['data', isDataset ? '◈ 数据与口径' : '数据与口径'],
    ['bitemporal', '时间与演化'],
    ['transfer', '跨对象迁移']
  ];

  let bodyHtml = '';
  if (state.activeLens === 'flow') {
    bodyHtml = renderObjectDirectionalFlow(detail, state.graphData, state.selectedEdge);
  } else if (state.activeLens === 'read') {
    bodyHtml = renderReadView(state);
  } else if (state.activeLens === 'model') {
    bodyHtml = renderModelStudio(state);
  } else if (state.activeLens === 'data') {
    bodyHtml = renderDataStudio(state);
  } else if (state.activeLens === 'bitemporal') {
    bodyHtml = renderEvolutionView(state);
  }

  const displayUri = `concresco://workspace/${detail.presence.id}@${ver.id}`;
  el.innerHTML = `
    <div class="hero-header">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px;">
        <button class="btn btn-ghost btn-sm" id="btn-back-to-atlas">← 回到全景图</button>
        ${detail.presence.originAnchor ? `<button class="btn btn-sm" id="btn-jump-origin-top">↗ 回到衍生出处</button>` : ''}
      </div>
      <h1>${esc(ver.title || '（无标题初始想法）')}</h1>
    </div>
    ${renderEpistemicStrip(epistemic)}
    ${renderCorrectionBanner(detail.surfacing || [])}
    <div class="view-tabs" role="tablist">
      ${tabs.map(([k, label]) => `<button class="view-tab ${state.activeLens === k ? 'active' : ''}" data-lens="${k}">${esc(label)}</button>`).join('')}
    </div>
    ${renderAnchorInspector(state)}
    ${bodyHtml}
    ${renderTechDetails({
      displayUri,
      presenceId: detail.presence.id,
      versionId: ver.id,
      repType: ver.representationType,
      participations: detail.participations || []
    })}
  `;

  el.querySelector('#btn-back-to-atlas')?.addEventListener('click', () => actions.goOverview());
  el.querySelector('#btn-jump-origin-top')?.addEventListener('click', () => actions.openPresence(detail.presence.originAnchor.presenceId));
  el.querySelectorAll('[data-corr-jump]').forEach(btn => btn.addEventListener('click', () => actions.openPresence(btn.dataset.corrJump)));
  el.querySelectorAll('[data-lens]').forEach(btn => btn.addEventListener('click', () => actions.setLens(btn.dataset.lens)));
  el.querySelector('#btn-close-inspector')?.addEventListener('click', () => actions.closeInspector());
  el.querySelector('#btn-promote-anchor')?.addEventListener('click', () => actions.promoteSelectedAnchor());
  el.querySelector('#btn-flag-anchor-trace')?.addEventListener('click', () => actions.flagCurrentTrace());

  if (state.activeLens === 'flow') bindFlowEvents(el, state, actions);
  else if (state.activeLens === 'read') bindReadViewEvents(el, actions);
  else if (state.activeLens === 'model') bindModelStudioEvents(el, state, actions);
  else if (state.activeLens === 'data') bindDataStudioEvents(el, actions);
  else if (state.activeLens === 'bitemporal') bindEvolutionViewEvents(el, actions);
}
