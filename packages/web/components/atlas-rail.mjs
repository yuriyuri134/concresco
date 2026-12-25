import { esc } from './shared.mjs';

/**
 * Left Structural Atlas & Question-Driven Navigator
 * Replaces the flat 15-card file list with the scope's real subsystem structure,
 * live focus question filtering, correction pulse dots, and experiment trace pins.
 */
export function renderAtlasRail(el, state, actions) {
  if (state.fixtureId && state.fixtureData) {
    const fx = state.fixtureData;
    el.innerHTML = `
      <div class="rail-section-title"><span>跨领域样例 · ${esc(fx.scope?.name || fx.fixtureId)}</span></div>
      ${(fx.presences || []).map(p => {
        const v = p.versions[p.versions.length - 1];
        return `<button class="atlas-member-btn ${state.focusPresenceId === p.id ? 'active' : ''}" data-fx-pid="${esc(p.id)}">
          <span class="atlas-member-title">${esc(v.title || '（无标题初始念头）')}</span>
        </button>`;
      }).join('')}
      <div class="rail-section-title" style="margin-top:16px;">快捷切换</div>
      <button class="atlas-shortcut-btn" id="btn-fx-to-transfer"><span>方法迁移与反事实实验</span><span>→</span></button>
    `;
    el.querySelectorAll('[data-fx-pid]').forEach(btn => btn.addEventListener('click', () => actions.selectFixturePresence(btn.dataset.fxPid)));
    el.querySelector('#btn-fx-to-transfer')?.addEventListener('click', () => actions.setLens('transfer'));
    return;
  }

  const atlas = state.atlas;
  if (!atlas) {
    el.innerHTML = '<div style="color:var(--ink-muted);padding:12px;">正在整理对象结构…</div>';
    return;
  }

  const q = state.focusQuestion.trim().toLowerCase();
  const parts = atlas.parts || [];

  const partsHtml = parts.map(pt => {
    const matchingMembers = q
      ? (pt.members || []).filter(m => m.title.toLowerCase().includes(q) || pt.name.toLowerCase().includes(q))
      : (pt.members || []);
    if (q && matchingMembers.length === 0 && !pt.name.toLowerCase().includes(q)) return '';
    const isOpen = Boolean(q) || state.openPartIds.has(pt.id) || (pt.members || []).some(m => m.id === state.focusPresenceId);
    const traceCount = (state.tracesByNode[`part:${pt.id}`] || []).length;
    return `
      <div class="atlas-part ${isOpen ? 'open' : ''}">
        <button class="atlas-part-head ${q ? 'highlighted' : ''}" data-toggle-part="${esc(pt.id)}" title="${esc(pt.note || pt.name)}">
          <span class="atlas-part-name">
            <span style="color:var(--ink-muted);font-size:10px;">${isOpen ? '▾' : '▸'}</span>
            ${pt.correctionCount > 0 ? '<span class="corr-dot" title="该部分存在生效纠正或反例"></span>' : ''}
            <span>${esc(pt.name)}</span>
          </span>
          <span class="atlas-part-meta">
            ${traceCount > 0 ? `<span class="trace-dot" title="${traceCount} 条局部实验痕迹">${traceCount}</span>` : ''}
            ${pt.modelCount > 0 ? `<span title="含 ${pt.modelCount} 个可运行模型" style="color:var(--ochre)">◈${pt.modelCount}</span>` : ''}
            <span>${pt.memberCount}</span>
          </span>
        </button>
        ${isOpen ? `
          <div class="atlas-members">
            ${(matchingMembers.length ? matchingMembers : pt.members).map(m => {
              const isModel = m.representationType === 'model' && m.modelKind !== 'run';
              const mTraces = (state.tracesByNode[m.id] || []).length;
              return `<button class="atlas-member-btn ${!state.overviewMode && state.focusPresenceId === m.id ? 'active' : ''}" data-open-pid="${esc(m.id)}">
                <span class="atlas-member-title">
                  ${m.correctionCount > 0 ? '<span class="corr-dot" style="display:inline-block;margin-right:4px"></span>' : ''}
                  ${isModel ? '<span style="color:var(--ochre);margin-right:3px" title="可运行模型">◈</span>' : ''}
                  ${esc(m.title)}
                </span>
                ${mTraces > 0 ? `<span class="trace-dot">${mTraces}</span>` : ''}
              </button>`;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  el.innerHTML = `
    <div class="question-box">
      <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-bottom:5px;">此刻关心的问题或变化</div>
      <input id="focus-question-input" type="text" placeholder="输入关键词聚焦相关部分…" value="${esc(state.focusQuestion)}" />
      ${(atlas.openQuestions || []).slice(0, 3).map(oq =>
        `<button class="question-chip" data-pick-q="${esc(oq.id)}">? ${esc(oq.title)}</button>`
      ).join('')}
    </div>

    ${(atlas.liveModels || []).length > 0 ? `
      <div class="rail-section-title"><span>可直接运行的模型 (${atlas.liveModels.length})</span></div>
      ${atlas.liveModels.slice(0, 5).map(lm => `
        <button class="atlas-shortcut-btn" data-open-model="${esc(lm.id)}">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">◈ ${esc(lm.title)}</span>
        </button>
      `).join('')}
    ` : ''}

    <div class="rail-section-title">
      <span>结构导览 (${parts.length} 部分 · ${atlas.totalAdopted} 条)</span>
      <button class="btn btn-ghost btn-sm" id="btn-rail-overview">全景图</button>
    </div>
    ${partsHtml || '<div style="font-size:12px;color:var(--ink-muted);padding:6px;">无匹配部分</div>'}

    <div class="rail-section-title" style="margin-top:16px;">跨对象实验</div>
    <button class="atlas-shortcut-btn" id="btn-open-transfer">
      <span>方法迁移与反事实推演</span>
      <span>→</span>
    </button>
  `;

  el.querySelector('#focus-question-input').addEventListener('input', e => {
    actions.setFocusQuestion(e.target.value);
  });
  el.querySelectorAll('[data-pick-q]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.pickQ));
  });
  el.querySelectorAll('[data-open-model]').forEach(btn => {
    btn.addEventListener('click', () => actions.openModel(btn.dataset.openModel));
  });
  el.querySelectorAll('[data-toggle-part]').forEach(btn => {
    btn.addEventListener('click', () => actions.togglePart(btn.dataset.togglePart));
  });
  el.querySelectorAll('[data-open-pid]').forEach(btn => {
    btn.addEventListener('click', () => actions.openPresence(btn.dataset.openPid));
  });
  el.querySelector('#btn-rail-overview').addEventListener('click', () => actions.goOverview());
  el.querySelector('#btn-open-transfer').addEventListener('click', () => actions.openTransferLab());
}
