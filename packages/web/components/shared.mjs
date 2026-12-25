export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtNum(n, maxFrac = 2) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return String(n ?? '—');
  return n.toLocaleString('zh-CN', { maximumFractionDigits: maxFrac });
}

export const SURFACING_KIND_LABEL = {
  correction: '生效纠正',
  counterexample: '一手反例',
  'evidence-extension': '证据与复盘',
  'mechanism-extension': '机制扩展',
  'competing-proposal': '竞争方案',
  'upstream-invalidated': '上游修订',
  'expired-debt': '待清回访'
};

export const OBLIGATION_LABEL = {
  blocking: '须优先核查',
  'action-needed': '待审阅',
  informational: '供参考'
};

export function humanRelationLabel(rawType) {
  const t = String(rawType || '关联');
  // Strip technical prefix codes like "rebuts:", "audit:", "bridge:", "fin:"
  const cleaned = t
    .replace(/^corrects:/i, '纠正 · ')
    .replace(/^rebuts:/i, '反驳 · ')
    .replace(/^audit:/i, '复核 · ')
    .replace(/^mechanism:/i, '机制 · ')
    .replace(/^plan:/i, '方案 · ')
    .replace(/^bridge:/i, '衔接 · ')
    .replace(/^reconcile:/i, '口径对照 · ')
    .replace(/^framework:/i, '框架 · ')
    .replace(/^fin:/i, '金融传导 · ')
    .replace(/^fiscal:/i, '财政传导 · ')
    .replace(/^external:/i, '对外传导 · ')
    .replace(/^io:/i, '投入产出 · ')
    .replace(/^nipa:/i, '国民账户 · ')
    .replace(/^design:/i, '设计演进 · ')
    .replace(/^index:/i, '索引覆盖 · ')
    .replace(/^question:/i, '追问 · ')
    .replace(/^history:/i, '历史 · ')
    .replace(/^governance:/i, '治理 · ')
    .replace(/^seq:/i, '接续 · ');
  return cleaned.replace(/-/g, ' ');
}

export function renderEpistemicStrip(layer) {
  if (!layer) return '';
  return `
    <div class="epistemic-strip ${esc(layer.tone || 'slate')}" data-testid="epistemic-strip">
      <div><strong>${esc(layer.label)}</strong> · ${esc(layer.guidance)}</div>
    </div>
  `;
}

export function renderCorrectionBanner(items, { onJumpAttr = 'data-corr-jump' } = {}) {
  const corr = (items || []).filter(s => s.kind === 'correction' || s.kind === 'counterexample' || s.kind === 'upstream-invalidated');
  if (corr.length === 0) return '';
  return `
    <div class="correction-banner" data-testid="correction-banner">
      <div class="correction-banner-title">
        <span>请先看 · 生效纠正、反例与上游变动</span>
        <span>${corr.length} 项</span>
      </div>
      ${corr.slice(0, 3).map(c => `
        <div class="correction-item">
          <span>
            <span class="badge badge-crimson">${esc(SURFACING_KIND_LABEL[c.kind] || '提醒')}</span>
            <strong>${esc(c.title)}</strong>
            ${c.summary ? `<span style="color:var(--ink-secondary)"> — ${esc(c.summary.slice(0, 110))}</span>` : ''}
          </span>
          ${c.sourceAnchor?.presenceId ? `<button class="btn btn-sm" ${onJumpAttr}="${esc(c.sourceAnchor.presenceId)}">核查依据</button>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

export function renderTechDetails({ uri, displayUri, presenceId, versionId, repType, participations = [], rawJson = null }) {
  return `
    <details class="tech-details">
      <summary>技术与溯源详情（供排查或外部工具使用）</summary>
      <div style="margin-top:8px;display:flex;flex-direction:column;gap:4px;">
        ${presenceId ? `<div>对象标识：<code>${esc(presenceId)}</code>${versionId ? ` · 版本：<code>${esc(versionId)}</code>` : ''}</div>` : ''}
        ${displayUri || uri ? `<div>坐标地址：<code style="word-break:break-all">${esc(displayUri || uri)}</code></div>` : ''}
        ${repType ? `<div>内部表示类型：<code>${esc(repType)}</code> · 参与关系数：${participations.length}</div>` : ''}
        ${rawJson ? `<div class="code-box">${esc(typeof rawJson === 'string' ? rawJson : JSON.stringify(rawJson, null, 2))}</div>` : ''}
      </div>
    </details>
  `;
}
