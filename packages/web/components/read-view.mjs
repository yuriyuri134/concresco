import { esc } from './shared.mjs';

export function renderReadView(state) {
  const detail = state.presenceDetail;
  const ver = detail?.activeVersion;
  if (!ver) return '';
  const rep = ver.representation || {};
  const body = String(ver.body || rep.body || '').trim();
  const paragraphs = body ? body.split(/\n{2,}/).filter(Boolean) : [];
  const isModel = rep.type === 'model' && (rep.modelKind === 'formula-model' || rep.modelKind === 'boundary-model');
  const isDataset = rep.type === 'dataset';
  const selPara = state.selectedAnchor?.paraIndex;

  const cta = isModel
    ? `<button class="btn btn-primary btn-sm" id="btn-read-open-model">◈ 打开可调模型亲手试算</button>`
    : isDataset
      ? `<button class="btn btn-primary btn-sm" id="btn-read-open-data">查看结构化数据表 (${rep.rowCount ?? (rep.rows || []).length} 行)</button>`
      : '';

  return `
    <div class="card" data-testid="read-view">
      <div class="card-title">
        <span>正文阅读（点击任意段落可原地留痕或升格为独立对象）</span>
        ${cta}
      </div>
      ${ver.note ? `<div class="margin-card" style="margin-top:0"><strong>版本说明：</strong>${esc(ver.note)}</div>` : ''}
      <article class="editorial-prose">
        ${paragraphs.length === 0
          ? '<p style="color:var(--ink-muted)">该对象暂未填写正文说明，可切换到「全景与联系」或「时间与演化」查看结构。</p>'
          : paragraphs.map((p, idx) => `
              <div class="prose-para ${selPara === idx ? 'selected' : ''}" data-para-idx="${idx}" data-para-text="${esc(p)}">${esc(p).replace(/\n/g, '<br/>')}</div>
            `).join('')}
      </article>
    </div>
  `;
}

export function bindReadViewEvents(el, actions) {
  el.querySelector('#btn-read-open-model')?.addEventListener('click', () => actions.setLens('model'));
  el.querySelector('#btn-read-open-data')?.addEventListener('click', () => actions.setLens('data'));
  el.querySelectorAll('[data-para-idx]').forEach(node => {
    node.addEventListener('click', () => actions.inspectProse(Number(node.dataset.paraIdx), node.dataset.paraText));
  });
}
