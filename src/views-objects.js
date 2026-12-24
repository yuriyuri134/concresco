(function () {
  'use strict';

  const M = () => globalThis.ConcrescoModels;
  const P = () => globalThis.ConcrescoPacks;
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const trim = s => String(s ?? '').trim();
  const short = (s, n = 40) => { const str = String(s ?? ''); return str.length > n ? str.slice(0, n - 1) + '…' : str; };
  const safeUrl = u => typeof u === 'string' && /^https?:\/\/[^\s]+$/i.test(u) ? u : '';
  const fmtNum = (x, n = 1) => x == null || !Number.isFinite(x) ? '未分列' : x.toLocaleString('en-US', { maximumFractionDigits: n, minimumFractionDigits: n });
  const fmtScaled = (x, scale = 1, n = 4) => x == null || !Number.isFinite(x) ? '—' : (x / scale).toLocaleString('en-US', { maximumFractionDigits: scale > 1 ? n : 2, minimumFractionDigits: scale > 1 ? 2 : 0 });
  const engineLabels = {
    'table': '数据表',
    'state-model': '状态反例模型',
    'boundary-model': '自由边界模型',
    'constraint-flow': '约束流模型',
    'formula-model': '公式模型',
    'query-tool': '关系查询工具',
    'mapping': '跨世界映射',
    'run': '运行快照'
  };

  // UI view state (ephemeral interaction state; persistent data always lives in workspace state)
  const ui = {
    objectId: '',
    objectVersionId: '',
    objectLens: 'structure', // 'structure' | 'boundary' | 'reason' | 'content'
    boundaryOverride: {},    // { [itemId+':'+versionId]: { base, scope, year, metric, selectedEntity, predicate } }
    inquiryId: '',
    inquiryVersionId: '',
    inquirySpaceId: '',
    inquiryPinnedId: '',
    inquiryPinnedVersionId: '',
    inquiryMode: 'page',     // 'page' | 'graph'
    modelId: '',
    modelVersionId: '',
    modelFilter: 'all',      // 'all' | 'boundary-model' | 'constraint-flow' | 'state-model' | 'formula-model' | 'query-tool' | 'table' | 'runs'
    modelOverride: {},       // { [itemId+':'+versionId]: params }
    tableChartCol: {},       // { [itemId+':'+versionId]: colIdx }
    inspectRecord: false,
    queryStartId: '',
    querySteps: ['反依赖'],
    bridgeId: ''
  };

  function keyOf(id, vid) { return id + '::' + vid; }

  function pickCtx(ctx) {
    const { state } = ctx;
    const findItem = id => state.items.find(i => i.id === id);
    const findVer = (id, vid) => {
      const it = findItem(id);
      if (!it) return null;
      return (vid && it.versions.find(v => v.id === vid)) || it.versions.at(-1);
    };
    const verNum = (id, vid) => {
      const it = findItem(id);
      if (!it) return '?';
      const idx = it.versions.findIndex(v => v.id === vid);
      return idx >= 0 ? 'v' + (idx + 1) : '?';
    };
    const latestOf = id => findItem(id)?.versions.at(-1) || null;
    const itemLabel = id => latestOf(id)?.title || id;
    const spacesOf = id => state.spaces.filter(s => s.refs.some(r => r.itemId === id));
    const adoptedVersionIn = (spaceId, itemId) => state.spaces.find(s => s.id === spaceId)?.refs.find(r => r.itemId === itemId)?.versionId || null;
    return { findItem, findVer, verNum, latestOf, itemLabel, spacesOf, adoptedVersionIn };
  }

  function hasPack(state, packId) {
    if (packId === 'us-economy') return state.spaces.some(s => s.id === 'us-economy');
    if (packId === 'inquiry-lab') return state.spaces.some(s => s.id === 'inquiry-lab');
    return false;
  }

  function packButtons(state) {
    const packs = P()?.allPacks?.() || [];
    return packs.map(pk => {
      const loaded = hasPack(state, pk.id);
      return `<button type="button" class="small ${loaded ? '' : 'primary'}" data-act="vx-load-pack" data-id="${h(pk.id)}" ${loaded ? 'disabled' : ''}>${loaded ? '已载入 · ' : '＋ 载入'}${h(pk.name)}</button>`;
    }).join('');
  }

  function homeBanner(ctx) {
    const { state } = ctx;
    const bridges = M().collectBridges(state);
    const items = [
      ['objects', '◎', '事物与构造', '多口径 · 自由边界 · 关系'],
      ['inquiry', '◌', '认识与论证', '划词展开 · 并排 · 影响'],
      ['models', '⌘', '模型与推演', `模型 ${bridges.models.length} · 待复核 ${bridges.staleRuns.length}`],
      ['bridges', '⇄', '世界之间', `映射 ${bridges.mappings.length} · 共享 ${bridges.placements.length}`]
    ];
    const unloaded = (P()?.allPacks?.() || []).filter(pk => !hasPack(state, pk.id));
    const compact = state.spaces.some(ctx.hasGuide);
    return `<section class="hub-strip" aria-label="融合工作台入口">
      <div class="hub-grid">
        ${items.map(([id, sym, title, desc]) =>
          `<button type="button" class="hub-card" data-act="vx-go" data-id="${id}">
            <span class="hub-icon">${sym}</span>
            <span><strong>${h(title)}</strong><small>${h(desc)}</small></span>
          </button>`
        ).join('')}
      </div>
      ${unloaded.length && compact ? `<details><summary>载入其他示例（将向工作区添加数据）</summary><div class="hub-packs">${packButtons(state)}</div></details>` :
        unloaded.length ? `<div class="hub-packs"><span class="subtitle">示例世界包（纯工作区数据，可独立修改与分支）：</span>${packButtons(state)}</div>` : ''}
    </section>`;
  }

  // ---------- Shared Visual Renderers ----------

  function renderEntityMapSvg(payload, selectedEntityId, metricId, yearIdx, onSelectAct = 'vx-b-entity') {
    const entities = payload.entities;
    const W = 792, H = 507;
    const coords = new Map();
    const n = entities.length;
    entities.forEach((e, i) => {
      if (Number.isFinite(e.x) && Number.isFinite(e.y)) {
        coords.set(e.id, [e.x, e.y]);
      } else {
        const angle = (Math.PI * 2 * i) / Math.max(1, n) - Math.PI / 2;
        coords.set(e.id, [W / 2 + Math.cos(angle) * 265, H / 2 + Math.sin(angle) * 168]);
      }
    });
    const linksSvg = (payload.links || []).map(l => {
      const a = coords.get(l.from), b = coords.get(l.to);
      if (!a || !b) return '';
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      return `<path d="M${a[0]} ${a[1]} L${b[0]} ${b[1]}" stroke="#98afa8" stroke-width="1.6"/>
        <rect x="${mx - 42}" y="${my - 12}" width="84" height="24" rx="5" fill="#fafaf5"/>
        <text x="${mx}" y="${my + 5}" font-size="13" text-anchor="middle" fill="#4a675e">${h(short(l.label, 8))}</text>`;
    }).join('');
    const nodesSvg = entities.map(e => {
      const [x, y] = coords.get(e.id);
      const val = e.values?.[metricId]?.[yearIdx];
      const active = e.id === selectedEntityId;
      return `<g class="ax-svg-node" role="button" tabindex="0" data-act="${onSelectAct}" data-id="${h(e.id)}" transform="translate(${x} ${y})">
        <rect x="-86" y="-36" width="172" height="72" rx="13" fill="${active ? '#154940' : '#f0f4ee'}" stroke="${active ? '#154940' : '#bdcec1'}" stroke-width="1.5"/>
        <g fill="${active ? '#ffffff' : '#183a34'}" text-anchor="middle">
          <text font-size="15" font-weight="600" y="-6">${h(short(e.name, 10))}</text>
          <text font-size="18" y="20">${h(fmtNum(val, 1))}</text>
        </g>
      </g>`;
    }).join('');
    return `<div class="ax-pane"><svg class="ax-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(payload.title)} 实体关系图">
      <defs><pattern id="vx-grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#d5dfd8"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#vx-grid)"/>
      ${linksSvg}${nodesSvg}
    </svg></div>`;
  }

  function renderYearBars(payload, entityId, metricId, activeYear, actName = 'vx-b-year') {
    const ent = payload.entities.find(e => e.id === entityId);
    const values = ent?.values?.[metricId];
    if (!values) return '';
    const nums = values.filter(v => Number.isFinite(v));
    if (!nums.length) return '<p class="ax-small">此口径未分列该实体数值，不能当成零。</p>';
    const min = Math.min(0, ...nums), max = Math.max(0, ...nums), range = max - min || 1;
    const w = Math.max(304, payload.years.length * 40);
    const y0 = 76 - 68 * (0 - min) / range;
    return `<svg class="ax-time" viewBox="0 0 ${w} 102" role="img" aria-label="逐年数据，点击切换年份">
      <path stroke="#b9c9bf" d="M0 ${y0} H${w}"/>
      ${payload.years.map((yr, i) => {
        const v = values[i];
        const x = i * 40 + 6;
        if (!Number.isFinite(v)) return `<text x="${x + 12}" y="95" text-anchor="middle" font-size="11" fill="#7c877f">${yr}</text>`;
        const yv = 76 - 68 * (v - min) / range;
        return `<g role="button" tabindex="0" data-act="${actName}" data-id="${yr}" style="cursor:pointer">
          <title>${yr} · ${fmtNum(v, 1)} ${h(payload.unit)}</title>
          <rect x="${x - 6}" y="0" width="38" height="102" fill="transparent"/>
          <rect x="${x}" y="${Math.min(yv, y0)}" width="26" height="${Math.max(1.2, Math.abs(yv - y0))}" fill="${yr === activeYear ? '#007461' : '#a3bcb3'}" rx="2"/>
          <text x="${x + 13}" y="95" text-anchor="middle" font-size="11" fill="#2c443d">${yr}</text>
        </g>`;
      }).join('')}
    </svg>`;
  }

  function renderBoundaryWorkspace(itemId, versionId, payload, opts = {}) {
    const k = keyOf(itemId, versionId);
    const ov = (opts.store || ui.boundaryOverride)[k] || {};
    const evalRes = M().evaluateBoundary(payload, ov);
    const yearIdx = payload.years.indexOf(evalRes.year);
    const selectedEntityId = payload.entities.some(e => e.id === ov.selectedEntity)
      ? ov.selectedEntity
      : (payload.entities.find(e => evalRes.scope.includes(e.id))?.id || payload.entities[0].id);
    const selectedEnt = payload.entities.find(e => e.id === selectedEntityId);
    const actPrefix = opts.prefix || 'vx-b';
    const srcUrl = safeUrl(payload.source);
    const cmp = evalRes.compareMetrics;

    const entityChips = payload.entities.map(e => {
      const inScope = evalRes.scope.includes(e.id);
      const onlyOne = inScope && evalRes.scope.length === 1;
      return `<button type="button" class="ax-chip ${inScope ? 'on' : ''}" data-act="${actPrefix}-toggle-scope" data-id="${h(e.id)}" ${onlyOne ? 'disabled title="至少保留一个成员"' : ''}>${inScope ? '✓ ' : '＋ '}${h(e.name)}</button>`;
    }).join('');

    const yearRows = evalRes.byYear.slice().reverse().map(row => {
      const cls = row.year === evalRes.year ? 'selected' : '';
      const cells = [...row.a, ...row.b].map((val, ci) => {
        const mi = ci % cmp.length;
        const flip = row.a[mi] !== null && row.b[mi] !== null && row.a[mi] * row.b[mi] < 0;
        return `<td class="${flip ? 'disagree' : ''}">${fmtNum(val, 1)}</td>`;
      }).join('');
      return `<tr class="${cls}">
        <th><button type="button" class="flat small" data-act="${actPrefix}-year" data-id="${row.year}">${row.year} ↗</button></th>
        ${cells}
        <td>${row.flippedMetrics.length ? h(row.flippedMetrics.join('、')) : '—'}</td>
      </tr>`;
    }).join('');

    const sectorTableRows = payload.entities.map(e => {
      const vals = cmp.map(m => e.values?.[m.id]?.[yearIdx]);
      const disagree = vals.length >= 2 && vals[0] != null && vals[1] != null && vals[0] * vals[1] < 0;
      const diff = vals.length >= 2 && vals[0] != null && vals[1] != null ? Math.round((vals[1] - vals[0]) * 1e6) / 1e6 : null;
      return `<tr class="${e.id === selectedEntityId ? 'selected' : ''}">
        <th><button type="button" class="flat small" data-act="${actPrefix}-entity" data-id="${h(e.id)}">${h(e.name)}</button></th>
        ${vals.map(v => `<td class="${disagree ? 'disagree' : ''}">${fmtNum(v, 1)}</td>`).join('')}
        ${cmp.length >= 2 ? `<td>${diff == null ? '—' : fmtNum(diff, 1)}</td>` : ''}
      </tr>`;
    }).join('');

    const flipsHtml = evalRes.flips.map(f =>
      `<button type="button" class="ax-flip-btn" data-act="${actPrefix}-apply-flip" data-id="${h(f.entityId)}">${f.action === 'add' ? '纳入' : '移出'}${h(f.entityName)} · ${f.flipCount} 项翻转 ↗</button>`
    ).join('') || '<p class="ax-small">单独增减一个成员无法翻转当前年份的方向。</p>';

    const diffHtml = evalRes.diff.map(d =>
      `<div>${d.action === 'add' ? '纳入' : '移出'} ${h(d.entityName)}<br><b>${d.values.map(v => fmtNum(v, 1)).join(' / ')}</b></div>`
    ).join('<hr>') || '<p class="ax-small">参照 A 与观察 B 相同。点选上方成员增减即可对照。</p>';

    const quickPredicates = (() => {
      const m0 = payload.metrics[0]?.id;
      const m1 = payload.metrics[1]?.id;
      const list = [];
      if (m0) {
        list.push([`${payload.metrics[0].label} < 0`, `${m0} < 0`]);
        list.push([`${payload.metrics[0].label} > 0`, `${m0} > 0`]);
      }
      if (m0 && m1) list.push(['双口径反号成员', `${m0} * ${m1} < 0`]);
      return list;
    })();
    const predStatusHtml = evalRes.predicate
      ? (evalRes.predicateError
        ? `<p class="ax-small" style="color:#a6401d">条件语法错误：${h(evalRes.predicateError)}</p>`
        : evalRes.predicateEmpty
          ? `<p class="ax-small" style="color:#8f5818">条件「${h(evalRes.predicate)}」在 ${evalRes.year} 年未命中任何成员，暂保留原观察边界 B。</p>`
          : `<p class="ax-small">条件「${h(evalRes.predicate)}」在 ${evalRes.year} 年命中 <strong>${evalRes.matchedIds.length}</strong> 项：${h(evalRes.scopeLabel)}</p>`)
      : '';

    return `<div class="atlas-card">
      <div class="ax-columns">
        <div class="ax-work">
          <div class="toolbar">
            <div class="ax-tag">${h(payload.title)} · ${evalRes.year} · ${h(payload.unit)}${payload.edition ? ' · 批次 ' + h(payload.edition) : ''}</div>
            <button type="button" class="ax-chip" data-act="${actPrefix}-edit" data-id="${h(itemId)}" data-ver="${h(versionId)}">编辑边界数据</button>
          </div>
          <div class="ax-tabs">
            ${payload.metrics.map(m => `<button type="button" class="ax-chip ${m.id === evalRes.metric ? 'on' : ''}" data-act="${actPrefix}-metric" data-id="${h(m.id)}">${h(m.label)}</button>`).join('')}
            <select aria-label="选择年份" data-act-change="${actPrefix}-year">
              ${payload.years.slice().reverse().map(yr => `<option value="${yr}" ${yr === evalRes.year ? 'selected' : ''}>${yr}</option>`).join('')}
            </select>
          </div>
          ${renderEntityMapSvg(payload, selectedEntityId, evalRes.metric, yearIdx, actPrefix + '-entity')}
          <h3>自由边界对照（A vs B）</h3>
          <div class="ax-pred">
            <div class="ax-pred-row">
              <input id="vx-b-pred-input" type="text" aria-label="条件谓词" placeholder="用条件动态划定 B，如 ${h(payload.metrics[0]?.id || 'm1')} < 0" value="${h(evalRes.predicate || '')}">
              <button type="button" class="ax-chip solid" data-act="${actPrefix}-apply-pred">应用条件</button>
              ${evalRes.predicate ? `<button type="button" class="ax-chip" data-act="${actPrefix}-clear-pred">清除条件</button>` : ''}
            </div>
            <div class="ax-pred-chips">
              ${quickPredicates.map(([lbl, expr]) => `<button type="button" class="ax-chip ${evalRes.predicate === expr ? 'on' : ''}" data-act="${actPrefix}-quick-pred" data-id="${h(expr)}">${h(lbl)}（${h(expr)}）</button>`).join('')}
            </div>
            ${predStatusHtml}
          </div>
          <div class="ax-note"><b>A 参照</b>　${h(evalRes.baseLabel)}<br><b>B 观察</b>　${h(evalRes.scopeLabel)}</div>
          <div class="ax-tabs">${entityChips}</div>
          <div class="ax-tabs">
            <button type="button" class="ax-chip solid" data-act="${actPrefix}-pin-base">把 B 固定为参照</button>
            <button type="button" class="ax-chip" data-act="${actPrefix}-reset-scope">还原 B = A</button>
            <button type="button" class="ax-chip" data-act="${actPrefix}-swap">交换 A / B</button>
          </div>
          <div class="ax-scroll">
            <table aria-label="自由边界全时期对照">
              <thead>
                <tr><th>边界</th><th colspan="${cmp.length}">A · 参照</th><th colspan="${cmp.length}">B · 观察</th><th>方向翻转</th></tr>
                <tr><th>年份</th>${cmp.map(m => `<th>${h(m.label)}</th>`).join('')}${cmp.map(m => `<th>${h(m.label)}</th>`).join('')}<th>A → B</th></tr>
              </thead>
              <tbody>${yearRows}</tbody>
            </table>
          </div>
          <h3>各成员双口径对照（${evalRes.year}）</h3>
          <div class="ax-scroll">
            <table aria-label="实体双口径对照">
              <thead><tr><th>成员</th>${cmp.map(m => `<th>${h(m.label)}</th>`).join('')}${cmp.length >= 2 ? '<th>差值</th>' : ''}</tr></thead>
              <tbody>${sectorTableRows}</tbody>
            </table>
          </div>
          ${payload.note ? `<p class="ax-small">${h(payload.note)}</p>` : ''}
        </div>
        <div class="ax-inspector">
          <div class="ax-tag">${evalRes.year} · B − A · ${h(cmp.map(m => m.label).join(' / '))}</div>
          <div class="ax-number">${evalRes.current.delta.map(v => fmtNum(v, 1)).join(' / ')}</div>
          <div class="ax-note">${diffHtml}</div>
          <div class="ax-tag">单步翻转探测</div>
          <p class="ax-small">点击以下候选会把当前 B 固定为参照 A，并翻转至少一项口径的正负方向：</p>
          <div class="ax-flips">${flipsHtml}</div>
          <hr class="ax-sep">
          <div class="ax-tag">选中成员 · ${h(selectedEnt?.name || '')}</div>
          <p class="ax-small">${h(selectedEnt?.role || '')}</p>
          ${renderYearBars(payload, selectedEntityId, evalRes.metric, evalRes.year, actPrefix + '-year')}
          ${srcUrl ? `<p class="ax-small"><a href="${h(srcUrl)}" target="_blank" rel="noopener noreferrer">外部来源 ↗</a></p>` : ''}
          <button type="button" class="primary ax-save-btn" data-act="vx-save-run" data-id="${h(itemId)}" data-ver="${h(versionId)}" data-engine="boundary-model">＋ 保存本次边界运行快照</button>
        </div>
      </div>
    </div>`;
  }

  function renderConstraintFlowSvg(payload, evalRes, itemId = '', versionId = '') {
    const lastIdx = payload.periods.length - 1;
    const lb = evalRes.bounds[lastIdx];
    const q = evalRes.amounts;
    const scale = payload.displayScale || 1;
    const dUnit = payload.displayUnit || payload.unit;
    const total = lb.total || 1;
    const k = 280 / total;
    const y = 62, gap = 36;
    const left = [y, y + q[0] * k, y + lb.outflow * k + gap, y + (lb.outflow + q[2]) * k + gap];
    const right = [y, y + lb.inflow * k + gap, y + q[0] * k, y + (lb.inflow + q[1]) * k + gap];
    const colors = ['#007866', '#437aaf', '#8ab5a4', '#baa992'];
    const band = i => {
      const u = left[i], w = right[i], size = Math.max(0.5, q[i] * k);
      const path = `M152 ${u} C340 ${u} 460 ${w} 648 ${w} v${size} C460 ${w + size} 340 ${u + size} 152 ${u + size}Z`;
      return `<g role="button" tabindex="0" data-act="vx-f-edge" data-id="${i}" data-item="${h(itemId)}" data-ver="${h(versionId)}" style="cursor:pointer">
        <title>${h(payload.edgeLabels[i])} · ${fmtScaled(q[i], scale)} ${h(dUnit)}</title>
        <path d="${path}" fill="${colors[i]}" opacity="${i === evalRes.selectedEdge ? 1 : 0.78}" stroke="${i === evalRes.selectedEdge ? '#123f35' : '#fafaf5'}" stroke-width="1.8"/>
      </g>`;
    };
    const [gMain, gLeftOther, gRightOther] = payload.groupLabels;
    return `<svg class="ax-flow" viewBox="0 0 800 420" role="img" aria-label="${h(payload.title)} 约束流图">
      <text x="12" y="30" font-size="14" fill="#314e45">${h(payload.sideLabels[0])}</text>
      <text x="786" y="30" text-anchor="end" font-size="14" fill="#314e45">${h(payload.sideLabels[1])}</text>
      <text x="400" y="30" text-anchor="middle" font-size="14" fill="#566b61">${h(lb.label)} · ${h(dUnit)}</text>
      ${[3, 2, 1, 0].map(band).join('')}
      ${[
        [lb.outflow, 0, gMain, y + lb.outflow * k / 2],
        [lb.total - lb.outflow, 0, gLeftOther, y + lb.outflow * k + gap + (lb.total - lb.outflow) * k / 2],
        [lb.inflow, 1, gMain, y + lb.inflow * k / 2],
        [lb.total - lb.inflow, 1, gRightOther, y + lb.inflow * k + gap + (lb.total - lb.inflow) * k / 2]
      ].map(([val, side, name, mid]) => {
        const rx = side ? 648 : 145;
        const tx = side ? 662 : 139;
        return `<rect x="${rx}" width="7" y="${mid - Math.max(2, val * k) / 2}" height="${Math.max(2, val * k)}" fill="#20433b"/>
          <g text-anchor="${side ? 'start' : 'end'}">
            <text x="${tx}" y="${mid - 4}" font-size="13" fill="#2c443d">${h(name)}</text>
            <text x="${tx}" y="${mid + 18}" font-size="18" font-weight="600" fill="#183a34">${fmtScaled(val, scale)}</text>
          </g>`;
      }).join('')}
      <g pointer-events="none" fill="#ffffff" text-anchor="middle">
        <text x="400" y="${y + Math.max(26, q[0] * k / 2) - 4}" font-size="14">${h(payload.edgeLabels[0])}</text>
        <text x="400" y="${y + Math.max(26, q[0] * k / 2) + 20}" font-size="22" font-weight="600">${fmtScaled(q[0], scale)}</text>
      </g>
    </svg>
    <div class="ax-edges">
      ${q.map((v, i) => `<button type="button" class="ax-edge-btn ${evalRes.selectedEdge === i ? 'selected' : ''}" data-act="vx-f-edge" data-id="${i}" data-item="${h(itemId)}" data-ver="${h(versionId)}">
        <i style="background:${colors[i]}"></i><span>${h(payload.edgeLabels[i])}</span><strong>${fmtScaled(v, scale)}</strong>
      </button>`).join('')}
    </div>`;
  }

  function renderConstraintFlowWorkspace(itemId, versionId, payload) {
    const k = keyOf(itemId, versionId);
    const ov = ui.modelOverride[k] || {};
    const evalRes = M().evaluateConstraintFlow(payload, ov);
    const scale = payload.displayScale || 1;
    const dUnit = payload.displayUnit || payload.unit;

    return `<div class="atlas-card">
      <div class="ax-columns">
        <div class="ax-work">
          <div class="toolbar">
            <div class="ax-tag">${h(payload.title)} · 守恒流约束推演 · ${h(dUnit)}${payload.edition ? ' · 批次 ' + h(payload.edition) : ''}</div>
            <button type="button" class="ax-chip" data-act="vx-f-edit" data-id="${h(itemId)}" data-ver="${h(versionId)}">编辑约束数据</button>
          </div>
          ${evalRes.presets.length ? `<div class="ax-tabs">
            ${evalRes.presets.map((pr, idx) => `<button type="button" class="ax-chip ${Math.abs((evalRes.delta ?? 0) - pr.delta) < 1e-4 ? 'on' : ''}" data-act="vx-f-preset" data-id="${idx}" data-item="${h(itemId)}" data-ver="${h(versionId)}">${h(pr.name)}（${pr.delta >= 0 ? '+' : ''}${fmtScaled(pr.delta, scale)}）</button>`).join('')}
          </div>` : ''}
          <div id="vx-flow-ribbons">${renderConstraintFlowSvg(payload, evalRes, itemId, versionId)}</div>
          <div class="ax-sliders">
            ${evalRes.bounds.map((b, i) => `
              <label class="ax-slider">
                <span>${h(b.label)}</span>
                <input type="range" data-vx-flow-idx="${i}" data-id="${h(itemId)}" data-ver="${h(versionId)}" min="${b.low}" max="${b.high}" step="${b.high - b.low > 10 ? 0.1 : 0.01}" value="${evalRes.assumptions[i]}">
                <output data-vx-flow-out="${i}">${fmtScaled(evalRes.assumptions[i], scale)}</output>
              </label>`).join('')}
          </div>
          ${payload.periods.some(p => (p.knownExtra || 0) > 0) ? `
            <label class="ax-check">
              <input type="checkbox" id="vx-flow-known" ${evalRes.useKnown ? 'checked' : ''} data-id="${h(itemId)}" data-ver="${h(versionId)}">
              <span>${h(payload.knownLabel || '启用已知外部约束，收紧可行域')}</span>
            </label>` : ''}
          ${payload.note ? `<p class="ax-small">${h(payload.note)}</p>` : ''}
        </div>
        <div class="ax-inspector" id="vx-flow-detail">
          ${renderConstraintFlowDetail(itemId, versionId, payload, evalRes)}
        </div>
      </div>
    </div>`;
  }

  function renderConstraintFlowDetail(itemId, versionId, payload, evalRes) {
    const scale = payload.displayScale || 1;
    const dUnit = payload.displayUnit || payload.unit;
    const lastIdx = payload.periods.length - 1;
    const srcUrl = safeUrl(payload.source);
    return `
      <div class="ax-tag">${evalRes.delta !== null ? h(payload.periods[lastIdx - 1].label + ' → ' + payload.periods[lastIdx].label) + ' 增量推演' : '当期约束推演'}</div>
      <div class="ax-number">${evalRes.delta === null ? fmtScaled(evalRes.amounts[0], scale) : (evalRes.delta >= 0 ? '+' : '−') + fmtScaled(Math.abs(evalRes.delta), scale)} <small>${h(dUnit)}</small></div>
      <div class="ax-note">选中 · ${h(payload.edgeLabels[evalRes.selectedEdge])}<br><b>${fmtScaled(evalRes.amounts[evalRes.selectedEdge], scale)} ${h(dUnit)}</b></div>
      ${evalRes.outflowDelta !== null ? `<p class="ax-small">流出/应付变化 ${fmtScaled(evalRes.outflowDelta, scale)} ${h(dUnit)}；对其他部门变化 ${fmtScaled(evalRes.crossDelta, scale)} ${h(dUnit)}。两者之差即为内部连接增量。</p>` : ''}
      <div class="ax-tag">条件可行范围（${h(dUnit)}）</div>
      ${evalRes.bounds.map(b => `<div class="ax-small">${h(b.label)}：${fmtScaled(b.low, scale)} – ${fmtScaled(b.high, scale)}</div>`).join('')}
      <p class="ax-small">下界 = max(0, D + R − T${evalRes.useKnown ? ' + Z' : ''})；上界 = min(D, R)。满足全部现有约束的世界可能得出相反方向。</p>
      ${srcUrl ? `<p class="ax-small"><a href="${h(srcUrl)}" target="_blank" rel="noopener noreferrer">外部来源 ↗</a></p>` : ''}
      <button type="button" class="primary ax-save-btn" data-act="vx-save-run" data-id="${h(itemId)}" data-ver="${h(versionId)}" data-engine="constraint-flow">＋ 保存运行快照</button>
      <button type="button" class="small" style="width:100%" data-act="vx-go-bridges">作为可借用模型前往世界之间 →</button>`;
  }

  const flowNum=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:3});
  function scenarioParams(p,k) {
    const self=ui.modelOverride[k]||{};
    if(!p?.chain)return self;
    const src=p.chain.source;
    return {values:{...self.values},source:{...ui.modelOverride[keyOf(src.itemId,src.versionId)]?.values}};
  }
  function linkedView(state,id,ver,p) {
    const c=p.chain,k=keyOf(id,ver);
    const {origin,matrix,src,target,out,driver}=M().chainSpec(p,state);
    const r=M().transmit(p,scenarioParams(p,k),state);
    const attr=`data-id="${h(id)}" data-ver="${h(ver)}"`;
    const slider=(inp,isSource)=>{
      const value=(isSource?r.chain.sourceValues:r.values)[inp.id];
      return `<label class="fm-slider"><span class="fm-slider-top">${h(inp.label)}
        <output>${flowNum(value)} ${h(inp.unit||'')}</output></span>
        <input type="range" data-chain-var="${h(inp.id)}" data-up="${isSource?'1':'0'}" ${attr} min="${inp.min}" max="${inp.max}" step="${inp.step}" value="${value}"></label>`;
    };
    const picked=src.inputs.filter(v=>c.controls?.includes(v.id));
    const rest=src.inputs.filter(v=>!picked.includes(v));
    const ref=(v,a)=>`<button class="small" data-act="vx-open-inquiry" data-id="${h(a.itemId)}" data-ver="${h(a.versionId)}">${h(v.title)} ↗</button>`;
    return `<section class="fm-card relay">
      <h3>${h(p.title)}</h3><p>${h(p.description||'')}</p>
      <div class="relay-options actions">${(c.presets||[]).map((t,i)=>`<button class="small" data-act="vx-preset" data-index="${i}" ${attr}>${h(t.label)}</button>`).join('')}
      <button class="small" data-act="vx-preset" data-index="-1" ${attr}>恢复基线</button></div>
      <div class="relay-flow">
        <div><h4>01　改变上游条件</h4>${picked.map(i=>slider(i,true)).join('')}
        ${rest.length?`<details ${picked.length?'':'open'}><summary>上游参数 · ${rest.length}</summary>${rest.map(i=>slider(i,true)).join('')}</details>`:''}
        <small>${h(out.label)} 的变化 → ${h(target.label)}</small></div>
        <div><h4>02　决定传递多少</h4>${p.inputs.filter(i=>i!==target).map(i=>slider(i,false)).join('')}
        <small>${h(driver.label)} → ${h(c.entry)}</small></div>
      </div>
      <div class="relay-live">${flowReport(r,p,state)}</div>
      <details class="fm-notes"><summary>追溯输入、换算公式与系数表</summary>
      <p>${ref(origin,c.source)} ${ref(matrix,c.table)}</p>
      <p>${p.inputs.map(x=>h(x.id)+' = '+h(x.label)).join('，')}</p>
      ${p.formulas.map(f=>`<p>${h(f.label)} · ${h(f.id)} = ${h(f.expr)}</p>`).join('')}
      <p>系数表每一列代表一个发出需求的对象，每一行代表接收方。每轮将上一轮各项乘以对应列，逐行相加，再累计各轮。各项测量值分别由累计量乘以该行测量系数得到。</p></details>
      <p class="notice">${h(p.assumptions||'请核对固定系数的适用范围。')}</p>
      <div class="actions"><button class="small primary" data-act="vx-save-run" data-engine="formula-model" ${attr}>＋ 保存运行快照</button>
        <button class="small" data-act="vx-fm-edit" ${attr}>编辑公式规则</button></div>
    </section>`;
  }
  function flowReport(r,p,state) {
    const f=flowNum,d=r.chain,{t,offset,seed,out}=M().chainSpec(p,state);
    const u=h(d.unit),cells=(arr,tag='td')=>arr.map(v=>`<${tag}>${h(v)}</${tag}>`).join('');
    const rank=d.rows.map((r,i)=>({...r,i})).sort((a,b)=>Math.abs(b.total)-Math.abs(a.total));
    const top=rank.filter(x=>x.i!==seed&&x.total!==0).slice(0,6);
    const first=d.rounds[1],later=d.gross-first-d.shock;
    const bar=(label,v,max)=>`<div class="relay-bar"><span>${h(label)}</span><i><b style="width:${100*Math.abs(v)/(max||1)}%"></b></i><strong>${f(v)}</strong></div>`;
    const names=d.metrics.map(m=>m.name);
    return `<div class="relay-track" aria-live="polite"><div>${h(out.label)} · ${f(d.before)} → ${f(d.after)} ${h(out.unit)}</div>
      ${r.outputs.map(o=>`<div>${h(o.label)}<b>${h(flowNum(o.value))} ${h(o.unit)}</b></div>`).join('')}</div>
      <h4>03　沿关系逐轮传递 · ${u}</h4>
      ${!d.shock?'<p class="relay-zero">传入量为零。上游条件即使改变，也未形成下游增量。</p>':''}
      <div class="relay-sums">
        ${[...d.metrics,{name:'累计流量',total:d.gross,direct:d.shock}].map(m=>`<div>${h(m.name)}<strong>${f(m.total)}</strong><small>直接 ${f(m.direct)}<br>间接 ${f(m.total-m.direct)}</small></div>`).join('')}
      </div>
      <p class="subtitle">以上各项分别计算，不能相加。累计流量含中间交易。</p>
      <div class="relay-rounds">
        ${[p.chain.entry+' · 起点','首轮需求','后续各轮合计'].map((a,i)=>bar(a,[d.shock,first,later][i],Math.max(Math.abs(d.shock),Math.abs(first),Math.abs(later)))).join('')}
      </div>
      ${top.length?`<h4>起点以外，哪些对象受影响最大？</h4>
      <p class="subtitle">按累计流量绝对值排序 · ${u}</p>
      ${top.map(x=>bar(x.name,x.total,Math.abs(top[0].total))).join('')}`:''}
      <details><summary>查看全部 ${d.rows.length} 项与传递路径</summary>
        <div class="table-scroll"><table class="native-table"><thead><tr>${cells(['对象','起点','首轮','累计',...names],'th')}</tr></thead>
        <tbody>${rank.map(x=>`<tr><td><details><summary>${h(x.name)}</summary>
          ${d.rows.map((other,j)=>({from:other.name,v:t.rows[x.i][offset+j]*other.total})).filter(a=>a.v)
            .sort((a,b)=>Math.abs(b.v)-Math.abs(a.v)).slice(0,5).map(a=>`<div>← ${h(a.from)}　${f(a.v)}</div>`).join('')||'没有传入量'}
          </details></td>${cells([x.direct,x.first,x.total,...x.measures].map(f))}</tr>`).join('')}</tbody></table></div>
        <small>展开行名查看传入最多的五项。首轮已包含在累计值内。金额按显示精度四舍五入。</small></details>
      <details><summary>逐轮核对 · ${d.rounds.length-1} 轮</summary>
        <p>${d.rounds.map((v,i)=>`${i?'第 '+i+' 轮':'起点'}　${f(v)}`).join(' → ')}</p>
        <p>这是层层采购的分解，各轮没有指定日历时间。余项绝对值上界 ${d.tail.toExponential(2)} ${u}。</p></details>`;
  }


  function renderFormulaWorkspace(itemId, versionId, payload,state,space) {
    if(payload.chain)return linkedView(state,itemId,versionId,payload);
    const downstream=(space?.refs||[]).flatMap(ref=>{
      const ver=state.items.find(i=>i.id===ref.itemId)?.versions.find(v=>v.id===ref.versionId);
      const src=ver?.payload?.chain?.source;
      if(src?.itemId!==itemId||src.versionId!==versionId)return [];
      return [`<a class="relay-link" href="#${h(new URLSearchParams({read:space.id,focus:ref.itemId}).toString())}">带着当前参数继续推演 · ${h(ver.title)} →</a>`];
    }).join('');
    const k = keyOf(itemId, versionId);
    const ov = ui.modelOverride[k] || {};
    const evalRes = M().evaluateFormulaModel(payload, ov);
    return `<section class="fm-card" aria-label="${h(payload.title)}">
      <div class="toolbar">
        <div>
          <h3>⌘ ${h(payload.title)}</h3>
          ${payload.description ? `<p class="subtitle">${h(payload.description)}</p>` : ''}
        </div>
        <div class="actions">
          <button type="button" class="small" data-act="vx-fm-reset" data-id="${h(itemId)}" data-ver="${h(versionId)}">恢复初始参数</button>
          <button type="button" class="small" data-act="vx-fm-edit" data-id="${h(itemId)}" data-ver="${h(versionId)}">编辑公式规则</button>
          <button type="button" class="small primary" data-act="vx-save-run" data-id="${h(itemId)}" data-ver="${h(versionId)}" data-engine="formula-model">＋ 保存运行快照</button>
        </div>
      </div>
      ${downstream}
      <div class="fm-grid">
        <div>
          <div class="ax-tag">输入参数</div>
          ${payload.inputs.map(inp => `<label class="fm-slider">
            <span class="fm-slider-top"><span>${h(inp.label)}</span><output data-vx-fm-in-out="${h(inp.id)}">${evalRes.values[inp.id]}${inp.unit ? ' ' + h(inp.unit) : ''}</output></span>
            <input type="range" data-vx-fm-input="${h(inp.id)}" data-id="${h(itemId)}" data-ver="${h(versionId)}" min="${inp.min}" max="${inp.max}" step="${inp.step}" value="${evalRes.values[inp.id]}">
          </label>`).join('')}
        </div>
        <div id="vx-fm-outputs">
          ${renderFormulaOutputs(evalRes, payload)}
        </div>
      </div>
      <details class="fm-notes"><summary>查看计算公式</summary>
        <p>${payload.inputs.map(inp => `${h(inp.id)} = ${h(inp.label)}`).join('，')}</p>
        ${payload.formulas.map(o => `<div class="fm-out-expr">${h(o.label)} · ${h(o.id)} = ${h(o.expr)}</div>`).join('')}
      </details>
      ${payload.assumptions ? `<div class="notice" style="margin-top:10px">${h(payload.assumptions)}</div>` : ''}
    </section>`;
  }

  function renderFormulaOutputs(evalRes, payload) {
    const base = M().evaluateFormulaModel(payload);
    const format = n => typeof n === 'number' ? n.toLocaleString('en-US', { maximumFractionDigits: 6 }) : h(String(n));
    const compare = (o, i) => {
      const initial = base.outputs[i].value;
      if (initial === o.value) return '与初始值相同';
      const delta = o.value - initial;
      const unit = o.unit === '%' ? ' 个百分点' : (o.unit ? ' ' + h(o.unit) : '');
      const diff = typeof o.value === 'number' && typeof initial === 'number' ? ` · ${delta > 0 ? '+' : ''}${format(delta)}${unit}` : '';
      return `初始 ${format(initial)}${h(o.unit)}${diff}`;
    };
    return `<div class="ax-tag">实时计算输出</div>` + evalRes.outputs.map((o,i) => `<div class="fm-out">
      <div class="subtitle">${h(o.label)}</div>
      <div class="fm-out-val">${format(o.value)}${o.unit ? ` <small>${h(o.unit)}</small>` : ''}</div>
      <div class="fm-change">${compare(o,i)}</div>
    </div>`).join('');
  }

  function renderTableStripChart(itemId, versionId, payload) {
    const numCols = payload.columns.map((c, i) => ({ c, i })).filter(x => x.c.type === 'number');
    if (!numCols.length || !payload.rows.length) return '';
    const k = keyOf(itemId, versionId);
    const chosen = numCols.some(x => x.i === ui.tableChartCol[k]) ? ui.tableChartCol[k] : numCols.at(-1).i;
    const labelCol = Math.max(0, payload.columns.findIndex(c => c.type === 'text'));
    const maxAbs = Math.max(1, ...payload.rows.map(r => r[chosen] === null ? 0 : Math.abs(Number(r[chosen]) || 0)));
    return `<div class="tb-strip-wrap">
      <div class="toolbar">
        <strong>条形比例对照</strong>
        <select class="tb-strip-col" data-id="${h(itemId)}" data-ver="${h(versionId)}" aria-label="选择数值列">
          ${numCols.map(({ c, i }) => `<option value="${i}" ${i === chosen ? 'selected' : ''}>${h(c.name)}</option>`).join('')}
        </select>
      </div>
      ${payload.rows.slice(0, 40).map(r => {
        const raw = r[chosen];
        if (raw === null) {
          return `<div class="tb-strip-row">
          <span>${h(short(r[labelCol] ?? '', 26))}</span>
          <div class="tb-strip-bar"><u style="width:0%"></u></div>
          <strong class="cell-missing">缺失</strong>
        </div>`;
        }
        const val = Number(raw) || 0;
        const pct = Math.min(100, Math.abs(val) / maxAbs * 100);
        return `<div class="tb-strip-row">
          <span>${h(short(r[labelCol] ?? '', 26))}</span>
          <div class="tb-strip-bar"><u class="${val < 0 ? 'neg' : ''}" style="width:${pct.toFixed(1)}%"></u></div>
          <strong>${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}</strong>
        </div>`;
      }).join('')}
      ${payload.rows.length > 40 ? `<p class="subtitle">仅预览前 40 / ${payload.rows.length} 行，展开表格可查看全部数据。</p>` : ''}
    </div>`;
  }

  function renderLegacyBanner(itemId, ver) {
    const leg = M().parseLegacyMarker(ver?.body);
    if (!leg) return '';
    const label = leg.kind === 'legacy-atlas' ? '旧版对象研究参数' : '旧版状态实验「' + leg.caption + '」';
    return `<div class="legacy-banner">
      <span>检测到${h(label)}，恢复时可能向工作区添加示例数据或模型。</span>
      <button type="button" class="small primary" data-act="vx-restore-legacy" data-id="${h(itemId)}" data-ver="${h(ver.id)}">恢复旧研究现场 ↗</button>
    </div>`;
  }

  function renderInquiryGraph(ctx, focusId) {
    const { state } = ctx;
    const nodes = state.items.slice(0, 48);
    const graphTruncated = state.items.length > 48;
    if (!nodes.length) return '<div class="empty">暂无记录。</div>';
    const pos = new Map();
    const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(nodes.length))));
    const W = Math.max(680, cols * 210 + 40);
    const rows = Math.ceil(nodes.length / cols);
    const H = Math.max(300, rows * 96 + 40);
    nodes.forEach((it, idx) => {
      pos.set(it.id, [115 + (idx % cols) * 200, 56 + Math.floor(idx / cols) * 90]);
    });
    const edges = [];
    for (const it of nodes) {
      const rt = it.versions[0]?.replyTo?.itemId;
      if (rt && pos.has(rt)) edges.push({ from: rt, to: it.id, kind: 'reply' });
    }
    for (const r of state.relations || []) {
      if (pos.has(r.from) && pos.has(r.to)) edges.push({ from: r.from, to: r.to, kind: 'rel', label: r.type });
    }
    return `<div class="inq-graph-wrap">
      <p class="subtitle" style="margin-bottom:8px">实线表示「回应 / 展开」，虚线表示「显式关系」。点击任意节点切回该记录的研究页。</p>
      <svg class="inq-graph-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="展开与引用关系图">
        ${edges.map(e => {
          const [x1, y1] = pos.get(e.from), [x2, y2] = pos.get(e.to);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${e.kind === 'reply' ? '#2c7a62' : '#7b8fa0'}" stroke-width="1.6" ${e.kind === 'rel' ? 'stroke-dasharray="5 4"' : ''}/>`;
        }).join('')}
        ${nodes.map(it => {
          const [x, y] = pos.get(it.id);
          const v = it.versions.at(-1);
          const active = it.id === focusId;
          return `<g class="inq-graph-node" role="button" tabindex="0" data-act="vx-open-inquiry" data-id="${h(it.id)}" data-ver="${h(v.id)}" transform="translate(${x} ${y})">
            <rect x="-86" y="-26" width="172" height="52" rx="9" fill="${active ? '#e2f0e7' : '#ffffff'}" stroke="${active ? '#1d664f' : '#cbd7cf'}" stroke-width="${active ? '2.2' : '1.2'}"/>
            <text x="0" y="-6" font-size="10" fill="#597268" text-anchor="middle">${h(ctx.klabel(it.kind))}</text>
            <text x="0" y="12" font-size="12" font-weight="600" fill="#1e352e" text-anchor="middle">${h(short(v.title, 12))}</text>
          </g>`;
        }).join('')}
      </svg>
      ${graphTruncated ? `<p class="subtitle" style="padding:8px 12px;margin:0">图中展示前 48 / ${state.items.length} 条记录。</p>` : ''}
    </div>`;
  }

  function renderStateModelResult(model, evalRes) {
    const isLamps = model.rows.length === 4 && model.rows.every((row, i) => row[0] === ['00', '01', '10', '11'][i]);
    const node = (i, last) => {
      const [name, obs] = model.rows[i];
      return `<div class="sm-state ${last ? 'last' : ''}">
        ${isLamps ? `<span class="sm-bits">${[...name].map((b, k) => `<i class="sm-bulb b${b}">${k ? 'B' : 'A'}</i>`).join('')}</span>` : ''}
        <b>${h(name)}</b><em>${h(obs)}</em>
      </div>`;
    };
    let path = evalRes.path;
    if (path.length === 1 && !evalRes.different && model.enabled.some(Boolean)) {
      const k = model.enabled.indexOf(true);
      path = [...path, { via: k, pair: model.pair.map(i => model.rows[i][2 + k]) }];
    }
    return `<div class="sm-paths"><div class="sm-paths-inner">
      ${path.map(({ via, pair }, i) => `${i ? `<div class="sm-wire"><i></i><span>${h(model.actions[via])}</span><i></i></div>` : ''}
        <div class="sm-pair">${pair.map(j => node(j, evalRes.different && i === path.length - 1)).join('')}</div>`).join('')}
    </div></div>
    <div class="sm-finding ${evalRes.different ? 'diff' : 'ok'}">
      <strong>${evalRes.different ? (evalRes.path.length === 1 ? '初始观察值已经不同' : '找到最短反例 · ' + (evalRes.path.length - 1) + ' 步') : '未发现差异'}</strong>
      <p>${h(evalRes.summary)}</p>
    </div>`;
  }

  function renderStateModelWorkspace(itemId, versionId, payload, opts = {}) {
    const k = keyOf(itemId, versionId);
    const ov = ui.modelOverride[k] || {};
    const evalRes = M().evaluateStateModel(payload, ov);
    const enabled = evalRes.enabled;
    return `<section class="sm-card" aria-label="${h(payload.caption || '状态反例模型')}">
      <div class="sm-head">
        <h3>⌘ ${h(payload.caption || '状态反例模型')}</h3>
        <div class="actions">
          <button type="button" class="small" data-act="vx-sm-edit" data-id="${h(itemId)}" data-ver="${h(versionId)}">编辑规则</button>
          <button type="button" class="small" data-act="vx-save-run" data-id="${h(itemId)}" data-ver="${h(versionId)}" data-engine="state-model">引用这次结果</button>
        </div>
      </div>
      <div class="sm-toggles">
        <span class="subtitle">允许的操作：</span>
        ${payload.actions.map((a, i) => `<button type="button" class="sm-toggle" data-act="vx-sm-toggle" data-id="${h(itemId)}" data-ver="${h(versionId)}" data-value="${i}" aria-pressed="${enabled[i]}">${enabled[i] ? '✓ ' : ''}${h(a)}</button>`).join('')}
      </div>
      ${renderStateModelResult(payload, evalRes)}
    </section>`;
  }

  function renderQueryRunner(ctx, startId, steps, opts = {}) {
    const { state } = ctx;
    const { itemLabel } = pickCtx(ctx);
    const allRelTypes = [...new Set([
      ...(state.relations || []).map(r => r.type),
      '组成', '依据', '质疑', '依赖', '产出', '回应', '运行依赖', '输入依赖', '借用模型', '映射目标'
    ])];
    const stepOpts = ['正', '反'].flatMap(d => allRelTypes.map(t => d + t));
    const safeStart = state.items.some(i => i.id === startId) ? startId : state.items[0]?.id;
    const result = safeStart ? M().evaluateQuery(state, safeStart, steps) : { paths: [], count: 0, summary: '工作区暂无记录。' };
    return `<section class="qt-card">
      <div class="toolbar">
        <h3>组合关系查询工具</h3>
        <div class="actions">
          <button type="button" class="small" data-act="vx-qt-add-step">＋ 增加一步</button>
          <button type="button" class="small primary" data-act="vx-qt-save">另存为查询工具</button>
          ${opts.toolItemId ? `<button type="button" class="small" data-act="vx-save-run" data-id="${h(opts.toolItemId)}" data-ver="${h(opts.toolVersionId)}" data-engine="query-tool">保存运行快照</button>` : ''}
        </div>
      </div>
      <div class="qt-controls">
        <label class="qt-label">起点记录
          <select id="vx-qt-start" aria-label="查询起点">
            ${state.items.map(i => `<option value="${h(i.id)}" ${i.id === safeStart ? 'selected' : ''}>${h(short(itemLabel(i.id), 48))}</option>`).join('')}
          </select>
        </label>
        <div class="qt-chain">
          ${steps.map((s, idx) => `<div class="qt-step">
            <select data-vx-qt-step="${idx}" aria-label="关系步骤 ${idx + 1}">
              ${stepOpts.map(opt => `<option value="${h(opt)}" ${opt === s ? 'selected' : ''}>${opt.startsWith('反') ? '反向 · ' : '正向 · '}${h(opt.slice(1))}</option>`).join('')}
            </select>
            ${steps.length > 1 ? `<button type="button" class="flat small" data-act="vx-qt-drop-step" data-id="${idx}" aria-label="移除步骤">✕</button>` : ''}
          </div>`).join('')}
        </div>
      </div>
      <p class="subtitle">命中 ${result.count} 个对象</p>
      <div class="qt-paths">
        ${result.paths.map(row => `<div class="qt-trail">
          ${row.map((id, i) => `${i ? `<small class="tag">${h(steps[i - 1])}</small>` : ''}<button type="button" class="flat small" data-act="vx-open-inquiry" data-id="${h(id)}">${h(short(itemLabel(id), 32))}</button>`).join('')}
        </div>`).join('') || '<p class="subtitle">没有沿当前步骤找到匹配对象。</p>'}
      </div>
    </section>`;
  }

  function renderRunSnapshotCard(ctx, item, ver, spaceId = null) {
    const p = ver.payload;
    const { itemLabel, verNum } = pickCtx(ctx);
    const fresh = M().checkRunFreshness(ctx.state, p, spaceId);
    return `<div class="run-card ${fresh.stale ? 'stale' : 'fresh'}">
      <div class="toolbar">
        <strong>${h(ver.title)}</strong>
        <span class="tag ${fresh.stale ? 'warn' : 'adopted'}">${fresh.stale ? '条件已变化 · 待复核' : '与当前条件一致'}</span>
      </div>
      <div class="meta">引擎：${h(engineLabels[p.engine] || p.engine)} · 模型：${h(itemLabel(p.modelRef.itemId))} (${verNum(p.modelRef.itemId, p.modelRef.versionId)})</div>
      <p>${h(p.summary)}</p>
      ${fresh.stale ? `<div class="notice warn">${h(fresh.reasons.join('；'))}</div>` : ''}
      <div class="actions">
        <button type="button" class="small" data-act="vx-run-compare" data-id="${h(item.id)}" data-ver="${h(ver.id)}">古今对照</button>
        ${p.result.chain?`<button type="button" class="small" data-act="vx-restore-chain" data-id="${h(item.id)}" data-ver="${h(ver.id)}">按当时条件重算</button>`:''}
        <button type="button" class="small" data-act="vx-run-reopen" data-id="${h(p.modelRef.itemId)}" data-ver="${h(p.modelRef.versionId)}">打开原模型</button>
        <button type="button" class="small" data-act="vx-open-inquiry" data-id="${h(item.id)}" data-ver="${h(ver.id)}">在研究台查看</button>
      </div>
    </div>`;
  }

  // ---------- 1. 事物与构造 (Objects) ----------

  function renderObjects(ctx) {
    const shelf=ctx.guideShelf();
    if(shelf&&!ui.inspectRecord) {
      return `<h1>事物与构造</h1>${shelf}
        <section><h2>继续构造</h2><div class="actions">
        <button data-act="vx-inspect">从记录、模型或材料进入</button>
        <button data-act="new-space">新建空间</button>
        <button data-act="vx-new-boundary">新建边界模型</button></div></section>`;
    }
    const { state } = ctx;
    const { findItem, findVer, verNum, spacesOf } = pickCtx(ctx);
    if (!state.items.length) {
      return `<div class="eyebrow">01 · OBJECTS &amp; CONSTRUCTIONS</div>
        <h1>事物与构造</h1>
        <p class="desc">工作区还是空的。你可以创建任意新起点、新建自由边界模型，或一键载入示例世界包。</p>
        <div class="actions"><button type="button" class="primary" data-act="vx-new-boundary">＋ 新建边界模型</button>${packButtons(state)}</div>`;
    }
    const defaultItem = state.items.find(i => i.id === ui.objectId)
      || state.items.find(i => i.versions.at(-1)?.payload?.type === 'boundary-model')
      || state.items[0];
    ui.objectId = defaultItem.id;
    const ver = findVer(defaultItem.id, ui.objectVersionId) || defaultItem.versions.at(-1);
    ui.objectVersionId = ver.id;
    const payload = ver.payload;
    const activeLens = (ui.objectLens === 'boundary' && payload?.type !== 'boundary-model') ? 'structure' : ui.objectLens;
    const ms = spacesOf(defaultItem.id);
    const rels = state.relations.filter(r => r.from === defaultItem.id || r.to === defaultItem.id);
    const impact = M().impactAnalysis(state, defaultItem.id);

    const lenses = [
      ['structure', '整体结构与关系'],
      ...(payload?.type === 'boundary-model' ? [['boundary', '多口径与自由边界']] : []),
      ['reason', '依据与质疑（影响 ' + impact.affected.length + '）'],
      ['content', '数据与原文']
    ];

    let bodyHtml = '';
    if (activeLens === 'boundary' && payload?.type === 'boundary-model') {
      bodyHtml = renderBoundaryWorkspace(defaultItem.id, ver.id, payload);
    } else if (activeLens === 'reason') {
      const replies = state.items.filter(i => i.versions[0]?.replyTo?.itemId === defaultItem.id);
      bodyHtml = `<div class="two-col">
        <section class="panel">
          <h3>直接关系与回应</h3>
          ${rels.map(r => {
            const out = r.from === defaultItem.id;
            const other = out ? r.to : r.from;
            return `<div class="linkrow"><button type="button" class="flat small" data-act="vx-pick-object" data-id="${h(other)}">${out ? '→' : '←'} ${h(findItem(other)?.versions.at(-1)?.title || other)}</button><span class="tag">${h(r.type)}</span></div>`;
          }).join('') || '<p class="subtitle">暂无显式关系。</p>'}
          ${replies.map(r => `<div class="linkrow"><button type="button" class="flat small" data-act="vx-open-inquiry" data-id="${h(r.id)}">回应 · ${h(r.versions[0].title)}</button><span class="tag">${h(r.versions[0].replyTo.stance)}</span></div>`).join('')}
          <div class="actions" style="margin-top:12px">
            <button type="button" class="small" data-act="select" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">查看详情 / 建关系</button>
            <button type="button" class="small primary" data-act="vx-open-inquiry" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">进入研究台回应</button>
          </div>
        </section>
        <section class="panel">
          <h3>如果该对象改变 · 影响范围（${impact.affected.length}）</h3>
          <p class="subtitle">沿依据、依赖、回应、运行快照与跨世界映射反向追溯。</p>
          ${impact.affected.map(a => `<div class="linkrow">
            <button type="button" class="flat small" data-act="vx-pick-object" data-id="${h(a.itemId)}">${h(short(a.title, 34))}</button>
            <span><span class="tag">${h(a.via)}</span> ${a.stale ? '<span class="tag warn">待复核</span>' : ''}</span>
          </div>`).join('') || '<p class="subtitle">未找到已连接的下游对象。</p>'}
        </section>
      </div>`;
    } else if (activeLens === 'content') {
      bodyHtml = `<section class="panel">
        <div class="toolbar">
          <h3>${h(ver.title)} <span class="tag">${verNum(defaultItem.id, ver.id)}</span></h3>
          <button type="button" class="small" data-act="vx-open-inquiry" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">在研究台打开 →</button>
        </div>
        <div class="bodytext">${h(ver.body || '暂无正文说明。')}</div>
        ${renderLegacyBanner(defaultItem.id, ver)}
        ${payload?.type === 'table' ? renderTableStripChart(defaultItem.id, ver.id, payload) : ''}
        ${payload?.type === 'run' ? renderRunSnapshotCard(ctx, defaultItem, ver) : ''}
        <div class="detail-section">
          <h3>全部版本（${defaultItem.versions.length}）</h3>
          ${defaultItem.versions.slice().reverse().map(a => `<button type="button" class="small ${a.id === ver.id ? 'primary' : ''}" data-act="vx-pick-object" data-id="${h(defaultItem.id)}" data-ver="${h(a.id)}">${verNum(defaultItem.id, a.id)} · ${h(short(a.title, 20))}</button>`).join(' ')}
        </div>
      </section>`;
    } else {
      bodyHtml = `<div class="two-col">
        <section class="panel">
          <h3>所属空间与采用版本</h3>
          ${ms.map(s => {
            const ref = s.refs.find(r => r.itemId === defaultItem.id);
            return `<div class="linkrow"><button type="button" class="flat small" data-act="nav" data-id="${h(s.id)}">◈ ${h(s.name)}</button><span class="tag adopted">采用 ${verNum(defaultItem.id, ref.versionId)}</span></div>`;
          }).join('') || '<p class="subtitle">当前为独立对象，尚未加入任何空间。</p>'}
          <h3 style="margin-top:18px">显式关系（${rels.length}）</h3>
          ${rels.map(r => {
            const out = r.from === defaultItem.id;
            const other = out ? r.to : r.from;
            return `<div class="linkrow"><button type="button" class="flat small" data-act="vx-pick-object" data-id="${h(other)}">${out ? '→' : '←'} ${h(findItem(other)?.versions.at(-1)?.title || other)}</button><span class="tag">${h(r.type)}</span></div>`;
          }).join('') || '<p class="subtitle">尚未建立关系。点击下方「查看详情 / 建关系」连接其他对象。</p>'}
        </section>
        <section class="panel">
          <h3>当前对象的内部切面与能力</h3>
          <p class="subtitle">类型：${h(ctx.klabel(defaultItem.kind))}${payload ? ' · 原生表示：' + h(engineLabels[payload.type] || payload.type) : ' · 文字记录'}</p>
          <p>${h(short(ver.body || '暂无正文说明。', 280))}</p>
          <div class="actions" style="margin-top:12px">
            ${payload?.type === 'boundary-model' ? `<button type="button" class="primary" data-act="vx-obj-lens" data-id="boundary">展开自由边界对照 ↗</button>` : ''}
            ${payload && ['state-model', 'constraint-flow', 'formula-model', 'query-tool'].includes(payload.type) ? `<button type="button" class="primary" data-act="vx-open-model" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">在模型台运行 ↗</button>` : ''}
            ${payload?.type === 'mapping' ? `<button type="button" class="primary" data-act="vx-open-bridge" data-id="${h(defaultItem.id)}">在世界之间查看 ↗</button>` : ''}
            <button type="button" data-act="vx-open-inquiry" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">进入研究台</button>
            <button type="button" data-act="select" data-id="${h(defaultItem.id)}" data-ver="${h(ver.id)}">详情 / 编辑</button>
          </div>
          ${impact.staleRuns.length ? `<div class="notice warn" style="margin-top:12px">下游有 ${impact.staleRuns.length} 项运行快照因上游变动已标为「待复核」。</div>` : ''}
        </section>
      </div>`;
    }

    return `<div class="eyebrow">01 · OBJECTS &amp; CONSTRUCTIONS</div>
      <div class="spacehead">
        <div>
          <h1>事物与构造</h1>
          <p class="desc">围绕同一对象向内展开内部构造、切换多口径边界、查看下游影响，不把对象锁死在单一分类或页面里。</p>
        </div>
        <div class="actions">
          <button type="button" class="primary" data-act="vx-new-boundary">＋ 新建边界模型</button>
          ${packButtons(state)}
        </div>
      </div>
      <div class="toolbar">
        <label class="inline-select">当前对象
          <select id="vx-obj-select" aria-label="选择研究对象">
            ${state.items.map(i => `<option value="${h(i.id)}" ${i.id === defaultItem.id ? 'selected' : ''}>${i.versions.at(-1)?.payload ? '[' + h(engineLabels[i.versions.at(-1).payload.type] || i.versions.at(-1).payload.type) + '] ' : ''}${h(short(i.versions.at(-1)?.title || i.id, 46))}</option>`).join('')}
          </select>
        </label>
        <span class="subtitle">${verNum(defaultItem.id, ver.id)} / 共 ${defaultItem.versions.length} 版</span>
      </div>
      <div class="tabs">
        ${lenses.map(([id, label]) => `<button type="button" class="tab ${activeLens === id ? 'active' : ''}" data-act="vx-obj-lens" data-id="${id}">${h(label)}</button>`).join('')}
      </div>
      ${bodyHtml}`;
  }

  // ---------- 3. 认识与论证 (Inquiry Desk) ----------

  function draftKey(id, vid) { return 'concresco.draft.' + id + '.' + vid; }
  function readDraft(id, vid) {
    try { return sessionStorage.getItem(draftKey(id, vid)) || ''; } catch { return ''; }
  }
  function saveDraft(id, vid, text) {
    try { sessionStorage.setItem(draftKey(id, vid), text); } catch {}
  }

  function renderInquiry(ctx) {
    const { state } = ctx;
    const { findItem, findVer, verNum, spacesOf, adoptedVersionIn } = pickCtx(ctx);
    if (!state.items.length) {
      return `<div class="eyebrow">03 · INQUIRY &amp; ARGUMENTATION</div>
        <h1>认识与论证</h1>
        <p class="desc">先创建一条记录或载入示例世界包，即可在此划词展开、并排对照、内嵌活模型并跟踪引用与回应。</p>
        <div class="actions"><button type="button" class="primary" data-act="new-item">＋ 新起点</button>${packButtons(state)}</div>`;
    }
    const targetItem = findItem(ui.inquiryId) || state.items[0];
    ui.inquiryId = targetItem.id;
    const targetVer = findVer(targetItem.id, ui.inquiryVersionId) || targetItem.versions.at(-1);
    ui.inquiryVersionId = targetVer.id;
    const adoptedSpaces = spacesOf(targetItem.id);
    const sid = ui.inquirySpaceId && adoptedSpaces.some(s => s.id === ui.inquirySpaceId)
      ? ui.inquirySpaceId
      : (adoptedSpaces[0]?.id || '');
    ui.inquirySpaceId = sid;

    const pinnedItem = ui.inquiryPinnedId ? findItem(ui.inquiryPinnedId) : null;
    const pinnedVer = pinnedItem ? (findVer(pinnedItem.id, ui.inquiryPinnedVersionId) || pinnedItem.versions.at(-1)) : null;

    const proposals = state.proposals.filter(p => p.kind !== 'bundle' && p.itemId === targetItem.id);
    const references = proposals.flatMap(p => (p.citations || []).flatMap(c => {
      const incoming = c.versionId === targetVer.id;
      if (!incoming && p.next !== targetVer.id) return [];
      const other = incoming ? p.next : c.versionId;
      return [{ p, c, incoming, other }];
    }));
    const replies = state.items.filter(r => r.versions[0]?.replyTo?.itemId === targetItem.id);
    const directReplies = replies.filter(r => r.versions[0].replyTo.versionId === targetVer.id);
    const replyTarget = targetItem.versions[0]?.replyTo;

    // Embedded or linked runnable model
    const linkedModelRel = state.relations.find(r => r.from === targetItem.id && ['依赖', '运行依赖', '借用模型'].includes(r.type) &&
      ['state-model', 'constraint-flow', 'boundary-model', 'formula-model'].includes(findItem(r.to)?.versions.at(-1)?.payload?.type));
    const embeddedModel = ['state-model', 'constraint-flow', 'boundary-model', 'formula-model'].includes(targetVer.payload?.type)
      ? { itemId: targetItem.id, versionId: targetVer.id, payload: targetVer.payload, own: true }
      : (linkedModelRel ? (() => {
        const mi = findItem(linkedModelRel.to);
        const mv = mi.versions.at(-1);
        return { itemId: mi.id, versionId: mv.id, payload: mv.payload, own: false };
      })() : null);

    // Run snapshots referencing this record or its embedded model
    const runItems = state.items.filter(r => {
      const rp = r.versions.at(-1)?.payload;
      if (rp?.type !== 'run') return false;
      return rp.modelRef.itemId === targetItem.id
        || (embeddedModel && rp.modelRef.itemId === embeddedModel.itemId)
        || (rp.inputRefs || []).some(ir => ir.itemId === targetItem.id);
    });

    const impact = M().impactAnalysis(state, targetItem.id);
    const resumeObj = {
      itemId: targetItem.id, versionId: targetVer.id, spaceId: sid || null,
      adoptedIn: adoptedSpaces.map(s => ({ spaceId: s.id, versionId: adoptedVersionIn(s.id, targetItem.id) })),
      proposals: proposals.filter(p => p.next === targetVer.id || p.base === targetVer.id).map(p => ({ proposalId: p.id, base: p.base, candidate: p.next, status: p.status })),
      citations: references.map(({ p, c }) => ({ proposalId: p.id, from: p.next, to: c.versionId, stance: c.stance })),
      directReplies: directReplies.map(r => r.id)
    };

    const embeddedHtml = embeddedModel
      ? `<div class="inq-embedded">
          <div class="toolbar">
            <span class="subtitle">${embeddedModel.own ? '本记录内嵌模型' : '关联的共用模型：' + h(findItem(embeddedModel.itemId).versions.at(-1).title)}</span>
            ${embeddedModel.own ? `<button type="button" class="small" data-act="vx-extract-model" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">提取为独立共用模型</button>` : `<button type="button" class="small" data-act="vx-open-model" data-id="${h(embeddedModel.itemId)}" data-ver="${h(embeddedModel.versionId)}">在模型台打开 ↗</button>`}
          </div>
          ${embeddedModel.payload.type === 'state-model' ? renderStateModelWorkspace(embeddedModel.itemId, embeddedModel.versionId, embeddedModel.payload)
            : embeddedModel.payload.type === 'constraint-flow' ? renderConstraintFlowWorkspace(embeddedModel.itemId, embeddedModel.versionId, embeddedModel.payload)
            : embeddedModel.payload.type === 'formula-model' ? renderFormulaWorkspace(embeddedModel.itemId, embeddedModel.versionId, embeddedModel.payload, state, ctx.space(sid))
            : renderBoundaryWorkspace(embeddedModel.itemId, embeddedModel.versionId, embeddedModel.payload)}
        </div>`
      : '';

    const draftVal = readDraft(targetItem.id, targetVer.id);

    return `<div class="eyebrow">03 · INQUIRY &amp; ARGUMENTATION</div>
      <div class="spacehead">
        <div>
          <h1>认识与论证</h1>
          <p class="desc">直连工作区真实记录：选中文本原地展开问题、并排对照其他记录、内嵌活模型并跟踪版本引用与待复核运行。</p>
        </div>
      </div>
      <div class="toolbar inq-controls">
        <select id="vx-inq-select" aria-label="选择研究记录">
          ${state.items.map(i => `<option value="${h(i.id)}" ${i.id === targetItem.id ? 'selected' : ''}>${h(short(i.versions.at(-1)?.title || i.id, 52))}</option>`).join('')}
        </select>
        <select id="vx-inq-pin" aria-label="并排对照记录">
          <option value="">并排对照：无</option>
          ${state.items.filter(i => i.id !== targetItem.id).map(i => `<option value="${h(i.id)}" ${i.id === ui.inquiryPinnedId ? 'selected' : ''}>并排 · ${h(short(i.versions.at(-1)?.title || i.id, 38))}</option>`).join('')}
        </select>
      </div>
      <div class="inq-versions">
        <button type="button" class="small ${ui.inquiryMode === 'page' ? 'primary' : ''}" data-act="vx-inq-mode" data-id="page">研究页</button>
        <button type="button" class="small ${ui.inquiryMode === 'graph' ? 'primary' : ''}" data-act="vx-inq-mode" data-id="graph">展开与引用图</button>
        <span style="flex:1"></span>
        ${targetItem.versions.map((v, idx) => {
          const adoptedCount = adoptedSpaces.filter(s => adoptedVersionIn(s.id, targetItem.id) === v.id).length;
          return `<button type="button" class="small ${v.id === targetVer.id ? 'primary' : ''}" data-act="vx-inq-ver" data-id="${h(v.id)}">v${idx + 1}${adoptedCount ? ' · 采用' : ''}</button>`;
        }).join('')}
      </div>
      ${ui.inquiryMode === 'graph' ? renderInquiryGraph(ctx, targetItem.id) : `<div class="inq-layout ${pinnedVer ? 'has-pin' : ''}">
        <article class="inq-paper">
          <div class="toolbar">
            <span class="meta">${h(ctx.klabel(targetItem.kind))} · ${verNum(targetItem.id, targetVer.id)} · ${h(targetVer.author)}</span>
            <div class="actions">
              <button type="button" class="small primary" data-act="vx-fork-selection" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">从选文展开</button>
              <button type="button" class="small" data-act="respond" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">回应此版</button>
              <button type="button" class="small" data-act="select" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">详情 / 提案</button>
            </div>
          </div>
          <h2>${h(targetVer.title)}</h2>
          ${replyTarget ? `<div class="notice">${h(replyTarget.stance)} → <button type="button" class="textlink" data-act="vx-open-inquiry" data-id="${h(replyTarget.itemId)}" data-ver="${h(replyTarget.versionId)}">${h(findItem(replyTarget.itemId)?.versions.find(v => v.id === replyTarget.versionId)?.title || replyTarget.itemId)} (${verNum(replyTarget.itemId, replyTarget.versionId)})</button>${replyTarget.quote ? `<blockquote>${h(replyTarget.quote)}</blockquote>` : ''}</div>` : ''}
          ${renderLegacyBanner(targetItem.id, targetVer)}
          <div id="vx-inq-body" class="research-text" tabindex="0">${h(targetVer.body || '该版本暂无文字正文。')}</div>
          ${embeddedHtml}
          <div class="research-refs">
            ${adoptedSpaces.map(s => `<button type="button" class="small ${s.id === sid ? 'primary' : ''}" data-act="nav" data-id="${h(s.id)}">${h(s.name)} · 采用 ${verNum(targetItem.id, adoptedVersionIn(s.id, targetItem.id))}</button>`).join('') || '<span class="subtitle">尚未被空间引用</span>'}
          </div>
          <details class="inq-resume"><summary>固定引用 · 供人或 AI 接续</summary><pre>${h(JSON.stringify(resumeObj, null, 2))}</pre></details>

          <section class="inq-sub">
            <h3>研究草稿笔记（暂存于本标签页，显式写入工作区）</h3>
            <textarea id="vx-inq-draft" rows="4" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}" placeholder="写下你的判断、质疑、反例或下一步想验证的问题…">${h(draftVal)}</textarea>
            <div class="actions" style="margin-top:8px">
              <button type="button" class="small primary" data-act="vx-draft-to-reply" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">存为独立回应</button>
              <button type="button" class="small" data-act="vx-draft-to-branch" data-id="${h(targetItem.id)}" data-ver="${h(targetVer.id)}">存为分支笔记</button>
            </div>
          </section>

          ${runItems.length ? `<section class="inq-sub"><h3>相关运行快照（${runItems.length}）</h3>${runItems.map(r => renderRunSnapshotCard(ctx, r, r.versions.at(-1), sid)).join('')}</section>` : ''}

          <section class="inq-sub">
            <h3>提案差异（${proposals.length}）</h3>
            ${proposals.map(p => {
              const baseV = targetItem.versions.find(x => x.id === p.base);
              const nextV = targetItem.versions.find(x => x.id === p.next);
              const diff = baseV && nextV && ctx.diffLines && ctx.journeyDiff
                ? ctx.diffLines(ctx.journeyDiff(baseV), ctx.journeyDiff(nextV))
                : null;
              return `<details class="inq-proposal">
                <summary>${h(ctx.stateLabels[p.status] || p.status)} · ${h(p.author)} · ${verNum(targetItem.id, p.base)} → ${verNum(targetItem.id, p.next)} · ${h(short(p.reason || '未填写理由', 42))}</summary>
                <div class="actions" style="margin-top:8px"><button type="button" class="small" data-act="compare" data-id="${h(p.id)}">打开比较 / 决定</button></div>
                ${diff ? `<div class="diff-grid"><div class="diff-col"><h3>基线 ${verNum(targetItem.id, p.base)}</h3>${diff.a.map(([line, c]) => `<div class="diff-line ${c}">${h(line) || '&nbsp;'}</div>`).join('')}</div><div class="diff-col"><h3>候选 ${verNum(targetItem.id, p.next)}</h3>${diff.b.map(([line, c]) => `<div class="diff-line ${c}">${h(line) || '&nbsp;'}</div>`).join('')}</div></div>` : ''}
              </details>`;
            }).join('') || '<p class="subtitle">此记录还没有提案。</p>'}
          </section>

          <section class="inq-sub">
            <h3>此版双向引文（${references.length}）与直接回应（${directReplies.length}）</h3>
            ${references.map(({ p, c, incoming, other }) => `<div class="notice">
              <div class="meta">${h(p.author)} · ${h(state.spaces.find(s => s.id === p.spaceId)?.name || p.spaceId)} · ${h(ctx.stateLabels[p.status] || p.status)}</div>
              <strong>${h(c.stance)}</strong> <button type="button" class="textlink" data-act="vx-open-inquiry" data-id="${h(targetItem.id)}" data-ver="${h(other)}">${incoming ? '来自 ' : '引用 '}${verNum(targetItem.id, other)}</button>
              ${c.quote ? `<blockquote>${h(c.quote)}</blockquote>` : ''}
            </div>`).join('')}
            ${directReplies.map(r => `<div class="notice"><div class="meta">${h(r.versions[0].author)} · ${h(r.versions[0].replyTo.stance)}</div><button type="button" class="textlink" data-act="vx-open-inquiry" data-id="${h(r.id)}">${h(r.versions[0].title)}</button>${r.versions[0].replyTo.quote ? `<blockquote>${h(r.versions[0].replyTo.quote)}</blockquote>` : ''}<p>${h(short(r.versions[0].body, 220))}</p></div>`).join('')}
            ${!references.length && !directReplies.length ? '<p class="subtitle">此版暂时没有引文或直接回应。</p>' : ''}
          </section>

          <section class="inq-sub">
            <h3>下游影响追溯（${impact.affected.length}）</h3>
            ${impact.affected.map(a => `<div class="linkrow"><button type="button" class="flat small" data-act="vx-open-inquiry" data-id="${h(a.itemId)}">${h(short(a.title, 36))}</button><span><span class="tag">${h(a.via)}</span> ${a.stale ? '<span class="tag warn">待复核</span>' : ''}</span></div>`).join('') || '<p class="subtitle">暂无已连接的下游影响。</p>'}
          </section>
        </article>
        ${pinnedVer ? `<aside class="inq-pin">
          <div class="toolbar">
            <span class="eyebrow" style="margin:0">并排对照</span>
            <button type="button" class="flat small" data-act="vx-inq-unpin" aria-label="关闭并排">✕</button>
          </div>
          <h3>${h(pinnedVer.title)} <span class="tag">${verNum(pinnedItem.id, pinnedVer.id)}</span></h3>
          <div class="research-text">${h(pinnedVer.body || '暂无正文。')}</div>
          <div class="actions" style="margin-top:10px">
            <button type="button" class="small" data-act="vx-open-inquiry" data-id="${h(pinnedItem.id)}" data-ver="${h(pinnedVer.id)}">切换为主阅读</button>
          </div>
        </aside>` : ''}
      </div>`}`;
  }

  // ---------- 4. 模型与推演 (Models) ----------

  function renderModels(ctx) {
    const { state } = ctx;
    const { findItem, findVer, verNum } = pickCtx(ctx);
    const runnableTypes = ['boundary-model', 'constraint-flow', 'state-model', 'formula-model', 'query-tool'];
    const modelItems = state.items.filter(i => runnableTypes.includes(i.versions.at(-1)?.payload?.type));
    const tableItems = state.items.filter(i => i.versions.at(-1)?.payload?.type === 'table');
    const runItems = state.items.filter(i => i.versions.at(-1)?.payload?.type === 'run');
    const staleCount = runItems.filter(r => M().checkRunFreshness(state, r.versions.at(-1).payload).stale).length;

    const filterTabs = [
      ['all', `全部 (${modelItems.length})`],
      ['boundary-model', '自由边界'],
      ['constraint-flow', '约束流'],
      ['state-model', '状态模型'],
      ['formula-model', '公式模型'],
      ['query-tool', '查询工具'],
      ['table', `数据表 (${tableItems.length})`],
      ['runs', `运行快照 (${runItems.length}${staleCount ? ' · 待复核 ' + staleCount : ''})`]
    ];

    let bodyHtml = '';
    if (ui.modelFilter === 'table') {
      bodyHtml = `<div class="panel">
        <div class="toolbar"><h3>原生数据表与有界计算</h3><button type="button" class="small primary" data-act="new-table">＋ 创建数据表</button></div>
        ${tableItems.map(i => {
          const v = i.versions.at(-1);
          return `<div class="detail-section">
            <div class="linkrow">
              <button type="button" class="flat small" data-act="select" data-id="${h(i.id)}" data-ver="${h(v.id)}">▦ ${h(v.title)}</button>
              <div class="actions">
                <button type="button" class="small" data-act="table-full" data-id="${h(i.id)}" data-ver="${h(v.id)}">展开</button>
                <button type="button" class="small primary" data-act="table-run" data-id="${h(i.id)}" data-ver="${h(v.id)}">基于此版本计算</button>
              </div>
            </div>
            ${renderTableStripChart(i.id, v.id, v.payload)}
          </div>`;
        }).join('') || '<p class="subtitle">暂无数据表。</p>'}
      </div>`;
    } else if (ui.modelFilter === 'runs') {
      bodyHtml = runItems.slice().reverse().map(r => renderRunSnapshotCard(ctx, r, r.versions.at(-1))).join('')
        || '<div class="empty">还没有保存任何运行快照。在任意模型里点击「保存运行快照」即可留下可复核证据。</div>';
    } else {
      const visible = ui.modelFilter === 'all' ? modelItems : modelItems.filter(i => i.versions.at(-1)?.payload?.type === ui.modelFilter);
      const activeItem = (ui.modelId && visible.find(i => i.id === ui.modelId)) || visible[0] || null;
      if (activeItem) {
        ui.modelId = activeItem.id;
        const activeVer = findVer(activeItem.id, ui.modelVersionId) || activeItem.versions.at(-1);
        ui.modelVersionId = activeVer.id;
        const p = activeVer.payload;
        let runner = '';
        if (p.type === 'boundary-model') runner = renderBoundaryWorkspace(activeItem.id, activeVer.id, p);
        else if (p.type === 'constraint-flow') runner = renderConstraintFlowWorkspace(activeItem.id, activeVer.id, p);
        else if (p.type === 'state-model') runner = renderStateModelWorkspace(activeItem.id, activeVer.id, p);
        else if (p.type === 'formula-model') runner = renderFormulaWorkspace(activeItem.id, activeVer.id, p, state, ctx.space(ctx.current));
        else if (p.type === 'query-tool') {
          if (!ui.queryStartId || !state.items.some(i => i.id === ui.queryStartId)) ui.queryStartId = state.items[0]?.id || '';
          runner = renderQueryRunner(ctx, ui.queryStartId, p.steps, { toolItemId: activeItem.id, toolVersionId: activeVer.id });
        }
        bodyHtml = `<div class="model-picker">
          ${visible.map(i => {
            const v = i.versions.at(-1);
            return `<button type="button" class="model-chip ${i.id === activeItem.id ? 'active' : ''}" data-act="vx-pick-model" data-id="${h(i.id)}" data-ver="${h(v.id)}">
              <small>${h(engineLabels[v.payload.type])}</small>
              <strong>${h(short(v.title, 26))}</strong>
            </button>`;
          }).join('')}
        </div>
        <div class="toolbar">
          <span class="meta">当前：${h(activeVer.title)} · ${verNum(activeItem.id, activeVer.id)}（共 ${activeItem.versions.length} 版）</span>
          <div class="actions">
            ${activeItem.versions.map((v, idx) => `<button type="button" class="small ${v.id === activeVer.id ? 'primary' : ''}" data-act="vx-pick-model" data-id="${h(activeItem.id)}" data-ver="${h(v.id)}">v${idx + 1}</button>`).join('')}
            <button type="button" class="small" data-act="vx-open-inquiry" data-id="${h(activeItem.id)}" data-ver="${h(activeVer.id)}">在研究台查看</button>
          </div>
        </div>
        ${runner}`;
      } else {
        bodyHtml = `<div class="empty">当前分类下还没有模型。你可以直接新建模型，或载入示例世界包。</div>`;
      }
      if (ui.modelFilter === 'query-tool' || (ui.modelFilter === 'all' && !activeItem)) {
        if (!ui.queryStartId && state.items.length) ui.queryStartId = state.items[0].id;
        bodyHtml += `<div style="margin-top:20px">${renderQueryRunner(ctx, ui.queryStartId, ui.querySteps)}</div>`;
      }
    }

    return `<div class="eyebrow">04 · MODELS, SIMULATION &amp; POSSIBILITY</div>
      <div class="spacehead">
        <div>
          <h1>模型与推演</h1>
          <p class="desc">所有计算模型都是版本化的工作区对象。无需改源码即可新建边界模型、约束流模型、状态反例模型与关系查询工具；上游变更自动把旧运行标为待复核。</p>
        </div>
        <div class="actions">
          <button type="button" class="primary" data-act="vx-new-formula">＋ 新建公式模型</button>
          <button type="button" data-act="vx-new-flow">＋ 新建约束流模型</button>
          <button type="button" data-act="vx-new-state">＋ 新建状态模型</button>
          <button type="button" data-act="vx-new-boundary">＋ 新建边界模型</button>
          <button type="button" data-act="new-table">＋ 新建数据表</button>
        </div>
      </div>
      ${state.items.length === 0 ? `<div class="notice">还没有任何工作区数据。${packButtons(state)}</div>` : ''}
      <div class="tabs">
        ${filterTabs.map(([id, label]) => `<button type="button" class="tab ${ui.modelFilter === id ? 'active' : ''}" data-act="vx-model-filter" data-id="${id}">${h(label)}</button>`).join('')}
      </div>
      ${bodyHtml}`;
  }

  // ---------- 5. 世界之间 (Bridges) ----------

  function renderBridges(ctx) {
    const { state } = ctx;
    const { verNum } = pickCtx(ctx);
    const bridges = M().collectBridges(state);
    const activeMap = state.items.find(i => i.id === ui.bridgeId && i.versions.at(-1)?.payload?.type === 'mapping')
      || state.items.find(i => i.versions.at(-1)?.payload?.type === 'mapping')
      || null;
    const statusText = { aligned: '对齐', approximate: '近似', challenged: '受到质疑' };

    return `<div class="eyebrow">05 · BRIDGES &amp; REUSE</div>
      <div class="spacehead">
        <div>
          <h1>世界之间</h1>
          <p class="desc">把一个世界的方法提取出来借给另一个世界。每一条对应关系、前提与失效边界都是一等对象，可查看、可质疑、可独立演化。</p>
        </div>
        <div class="actions">
          <button type="button" class="primary" data-act="vx-new-mapping">＋ 新建跨世界映射</button>
          ${packButtons(state)}
        </div>
      </div>

      <section class="section">
        <div class="toolbar"><h2>显式跨世界映射（${bridges.mappings.length}）</h2></div>
        ${bridges.mappings.length ? `
          <div class="model-picker">
            ${bridges.mappings.map(m => `<button type="button" class="model-chip ${activeMap?.id === m.itemId ? 'active' : ''}" data-act="vx-open-bridge" data-id="${h(m.itemId)}">
              <small>${h(m.sourceWorld)} → ${h(m.targetWorld)}</small>
              <strong>${h(short(m.title, 26))}</strong>
            </button>`).join('')}
          </div>
          ${activeMap ? (() => {
            const mv = activeMap.versions.at(-1);
            const mp = mv.payload;
            return `<div class="panel">
              <div class="toolbar">
                <h3>${h(mv.title)} <span class="tag">${verNum(activeMap.id, mv.id)}</span></h3>
                <div class="actions">
                  ${mp.modelRef ? `<button type="button" class="small primary" data-act="vx-open-model" data-id="${h(mp.modelRef.itemId)}" data-ver="${h(mp.modelRef.versionId)}">运行所借模型 ↗</button>` : ''}
                  ${mp.modelRef ? `<button type="button" class="small" data-act="vx-map-instantiate" data-id="${h(activeMap.id)}" data-ver="${h(mv.id)}">按此映射借用生成新模型</button>` : ''}
                  <button type="button" class="small" data-act="vx-map-edit" data-id="${h(activeMap.id)}" data-ver="${h(mv.id)}">编辑映射（新版本）</button>
                  <button type="button" class="small" data-act="respond" data-id="${h(activeMap.id)}" data-ver="${h(mv.id)}">质疑此映射</button>
                  <button type="button" class="small" data-act="vx-open-inquiry" data-id="${h(activeMap.id)}" data-ver="${h(mv.id)}">在研究台展开</button>
                </div>
              </div>
              <p class="subtitle">${h(mp.sourceWorld)} ↔ ${h(mp.targetWorld)}</p>
              <div class="ax-scroll">
                <table class="native-table">
                  <thead><tr><th>源世界概念</th><th>目标世界概念</th><th>状态</th><th>说明</th></tr></thead>
                  <tbody>${mp.correspondences.map(c => `<tr>
                    <td>${h(c.from)}</td><td>${h(c.to)}</td>
                    <td><span class="tag ${c.status === 'challenged' ? 'warn' : c.status === 'aligned' ? 'adopted' : ''}">${h(statusText[c.status] || c.status)}</span></td>
                    <td>${h(c.note || '')}</td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
              <div class="two-col" style="margin-top:12px">
                <div class="notice"><strong>成立前提</strong><br>${h(mp.assumptions || '未填写')}</div>
                <div class="notice warn"><strong>失效边界与差异</strong><br>${h(mp.limits || '未填写')}</div>
              </div>
            </div>`;
          })() : ''}
        ` : '<div class="empty">还没有显式跨世界映射。点击「＋ 新建跨世界映射」或载入示例世界包。</div>'}
      </section>

      <section class="section">
        <div class="toolbar"><h2>可复用独立模型库（${bridges.models.length}）</h2></div>
        <div class="two-col">
          ${bridges.models.map(m => `<div class="panel">
            <div class="card-top"><span class="tag">${h(engineLabels[m.type])}</span><span class="meta">v${m.versionCount} · ${m.refCount} 处引用</span></div>
            <div class="card-title">${h(m.title)}</div>
            <p class="subtitle">所在空间：${m.spaces.length ? h(m.spaces.map(s => s.name).join('、')) : '独立模型'}</p>
            <div class="actions" style="margin-top:10px">
              <button type="button" class="small primary" data-act="vx-open-model" data-id="${h(m.itemId)}" data-ver="${h(m.versionId)}">运行</button>
              <button type="button" class="small" data-act="vx-borrow-model" data-id="${h(m.itemId)}" data-ver="${h(m.versionId)}">借用到其他空间</button>
              <button type="button" class="small" data-act="select" data-id="${h(m.itemId)}" data-ver="${h(m.versionId)}">详情 / 分支</button>
            </div>
          </div>`).join('') || '<div class="empty">暂无独立模型。</div>'}
        </div>
      </section>

      <section class="section">
        <div class="toolbar"><h2>跨空间共享对象（${bridges.placements.length}）</h2></div>
        <div class="panel">
          ${bridges.placements.map(r => `<div class="linkrow">
            <button type="button" class="flat small" data-act="vx-open-inquiry" data-id="${h(r.itemId)}" data-ver="${h(r.version)}"><strong>${h(r.title)}</strong></button>
            <span><span class="tag">${h(r.space)} · v${r.versionNumber}</span> ${r.parts.length ? `<span class="tag">${h(r.parts.join(' / '))}</span>` : ''} ${r.adoptedDiffers ? '<span class="tag warn">各空间采用不同版本</span>' : ''}</span>
          </div>`).join('') || '<p class="subtitle">暂无跨空间或跨结构部分共享的对象。</p>'}
        </div>
      </section>`;
  }

  // ---------- Action Dispatcher & Creation Dialogs ----------

  async function persistNewRecord(ctx, data, toastMsg) {
    if (ctx.workspace.enabled) {
      if (ctx.workspace.busy || ctx.workspace.dirty) throw Error('请先完成当前保存。');
      ctx.workspace.busy = true;
      try {
        const res = await ctx.workspace.createStudy(data);
        ctx.setWorkspaceState(await ctx.workspace.read());
        ctx.toast(toastMsg || '已保存到工作区。');
        return res;
      } finally {
        ctx.workspace.busy = false;
      }
    }
    const r = ctx.createItem({ ...data, author: ctx.state.author });
    ctx.persistRender(toastMsg || '已保存。');
    return { id: r.id, versionId: r.v };
  }

  async function persistRevision(ctx, itemId, parentId, title, body, payload, note, toastMsg) {
    if (ctx.workspace.enabled) {
      if (ctx.workspace.busy || ctx.workspace.dirty) throw Error('请先完成当前保存。');
      ctx.workspace.busy = true;
      try {
        const res = await ctx.workspace.reviseRecord({
          itemId, parent: parentId, title, body, note: note || '', payload
        });
        ctx.setWorkspaceState(await ctx.workspace.read());
        ctx.toast(toastMsg || '已保存新版本。');
        return { itemId: res.itemId || itemId, versionId: res.versionId };
      } finally {
        ctx.workspace.busy = false;
      }
    }
    const it = ctx.state.items.find(i => i.id === itemId);
    if (!it) throw Error('找不到目标记录。');
    const vid = globalThis.crypto?.randomUUID?.() || ('v-' + Date.now());
    it.versions.push({ id: vid, parent: parentId, title, body, payload, note: note || '', author: ctx.state.author, at: new Date().toISOString() });
    ctx.event('创建分支版本「' + title + '」', null);
    ctx.persistRender(toastMsg || '已保存新版本。');
    return { itemId, versionId: vid };
  }

  async function loadPack(ctx, packId) {
    const entry = P()?.allPacks?.().find(pk => pk.id === packId);
    if (!entry) return;
    const data = entry.build();
    if (ctx.workspace.enabled) {
      if (ctx.workspace.busy || ctx.workspace.dirty) {
        ctx.toast('请先完成当前保存。');
        return;
      }
      ctx.workspace.busy = true;
      try {
        const plan = await ctx.workspace.preview(data);
        if (plan.conflicts.length) {
          ctx.toast('部分 ID 已存在冲突，请检查后再导入。');
          return;
        }
        const next = await ctx.workspace.import(plan.revision, data);
        ctx.setWorkspaceState(next);
      } finally {
        ctx.workspace.busy = false;
      }
    } else {
      const mergeGroup = key => {
        const seen = new Set(ctx.state[key].map(x => x.id));
        for (const row of data[key]) if (!seen.has(row.id)) ctx.state[key].push(row);
      };
      ['items', 'spaces', 'relations', 'proposals', 'events'].forEach(mergeGroup);
      ctx.persistRender();
    }
    if (packId === 'us-economy') {
      ui.objectId = 'us-econ-sectors';
      ui.objectLens = 'boundary';
    }
    if (packId === 'inquiry-lab') {
      ui.modelId = 'model-lamps';
    }
    ctx.toast('已载入' + entry.name + '。');
    if (ctx.workspace.enabled) ctx.render();
    return true;
  }

  function openNewFlowDialog(ctx) {
    ctx.modal('新建约束流模型', `
      <p class="desc">通用守恒流上下界模型：适用于任意领域（如物流运输、资金往来、能源调配），无需改源码。</p>
      ${ctx.field('模型名称', 'title', '仓库到商店物流约束流', 'input', 'required maxlength="160"')}
      ${ctx.field('单位', 'unit', '吨', 'input', 'required maxlength="40"')}
      ${ctx.field('两端角色（以逗号分隔）', 'sides', '发货方,收货方', 'input', 'required')}
      ${ctx.field('分组名称（主组,其他及差额,其他组）', 'groups', '核心仓库,其他及差额,外部商店', 'input', 'required')}
      ${ctx.field('四条连接名（逗号分隔）', 'edges', '核心内流,核心至外部,外部至核心,外部间流', 'input', 'required')}
      ${ctx.field('时期 1 标签', 'p1Label', '2024', 'input', 'required')}
      <div class="two-col">
        ${ctx.field('时期 1 流出 D', 'p1D', '100', 'input', 'type="number" step="any" required')}
        ${ctx.field('时期 1 流入 R', 'p1R', '120', 'input', 'type="number" step="any" required')}
      </div>
      ${ctx.field('时期 1 总量 T（≥ max(D,R)）', 'p1T', '180', 'input', 'type="number" step="any" required')}
      ${ctx.field('时期 2 标签（可选）', 'p2Label', '2025', 'input', '')}
      <div class="two-col">
        ${ctx.field('时期 2 流出 D', 'p2D', '110', 'input', 'type="number" step="any"')}
        ${ctx.field('时期 2 流入 R', 'p2R', '130', 'input', 'type="number" step="any"')}
      </div>
      ${ctx.field('时期 2 总量 T', 'p2T', '190', 'input', 'type="number" step="any"')}
      ${ctx.selectField('所属空间', 'spaceId', [['', '独立模型'], ...ctx.state.spaces.map(s => [s.id, s.name])], ctx.space(ctx.current)?.id || '')}
    `, ctx.submitFoot('创建约束流模型'), async f => {
      const title = trim(f.get('title'));
      const unit = trim(f.get('unit'));
      const sideLabels = trim(f.get('sides')).split(',').map(s => s.trim()).filter(Boolean);
      const groupLabels = trim(f.get('groups')).split(',').map(s => s.trim()).filter(Boolean);
      const edgeLabels = trim(f.get('edges')).split(',').map(s => s.trim()).filter(Boolean);
      const p1 = { label: trim(f.get('p1Label')), outflow: Number(f.get('p1D')), inflow: Number(f.get('p1R')), total: Number(f.get('p1T')) };
      const periods = [p1];
      const p2Label = trim(f.get('p2Label'));
      if (p2Label) {
        periods.push({ label: p2Label, outflow: Number(f.get('p2D')), inflow: Number(f.get('p2R')), total: Number(f.get('p2T')) });
      }
      const assumptions = periods.map(pr => Math.round(((Math.max(0, pr.outflow + pr.inflow - pr.total) + Math.min(pr.outflow, pr.inflow)) / 2) * 100) / 100);
      const payload = {
        type: 'constraint-flow', title, unit, sideLabels, groupLabels, edgeLabels,
        periods, assumptions, useKnown: false, selectedEdge: 0
      };
      M().checkConstraintFlow(payload);
      const spaceId = trim(f.get('spaceId')) || undefined;
      const res = await persistNewRecord(ctx, { kind: 'tool', title, body: `通用守恒流约束模型（${unit}）。`, payload, ...(spaceId ? { spaceId } : {}) }, '已创建约束流模型。');
      ui.modelId = res.id;
      ui.modelVersionId = res.versionId;
      ui.modelFilter = 'constraint-flow';
      ctx.closeModal();
      ctx.navigate('all', 'models');
    });
  }

  function openNewBoundaryDialog(ctx) {
    ctx.modal('新建自由边界模型', `
      <p class="desc">每行填写一个实体：名称|口径1数值|口径2数值（支持负数与小数）。至少 2 个实体。</p>
      ${ctx.field('模型名称', 'title', '工厂能耗与现金流对照', 'input', 'required maxlength="160"')}
      ${ctx.field('单位', 'unit', '万元', 'input', 'required maxlength="40"')}
      ${ctx.field('年份', 'year', '2025', 'input', 'type="number" required')}
      ${ctx.field('口径 1 名称', 'm1', '营业现金', 'input', 'required')}
      ${ctx.field('口径 2 名称', 'm2', '账面净额', 'input', 'required')}
      ${ctx.field('实体数据（每行：名称|口径1|口径2）', 'rows', '甲厂|120|-40\n乙厂|-80|-20\n丙厂|150|100', 'textarea', 'required style="min-height:130px"')}
      ${ctx.selectField('所属空间', 'spaceId', [['', '独立模型'], ...ctx.state.spaces.map(s => [s.id, s.name])], ctx.space(ctx.current)?.id || '')}
    `, ctx.submitFoot('创建边界模型'), async f => {
      const title = trim(f.get('title'));
      const unit = trim(f.get('unit'));
      const year = Number(f.get('year'));
      const m1 = trim(f.get('m1')), m2 = trim(f.get('m2'));
      const lines = trim(f.get('rows')).split(/\r?\n/).filter(l => l.trim());
      if (lines.length < 2) throw Error('至少填写 2 个实体。');
      const entities = lines.map((line, i) => {
        const [name, v1, v2] = line.split('|').map(s => s.trim());
        if (!name || !Number.isFinite(Number(v1)) || !Number.isFinite(Number(v2))) throw Error(`第 ${i + 1} 行格式须为 名称|数值|数值`);
        return { id: 'e' + (i + 1), name, role: '', values: { m1: [Number(v1)], m2: [Number(v2)] } };
      });
      const payload = {
        type: 'boundary-model', title, unit, years: [year],
        metrics: [{ id: 'm1', label: m1, compareSign: true }, { id: 'm2', label: m2, compareSign: true }],
        entities, base: [entities[0].id], scope: [entities[0].id, entities[1].id], year, metric: 'm1'
      };
      M().checkBoundaryModel(payload);
      const spaceId = trim(f.get('spaceId')) || undefined;
      const res = await persistNewRecord(ctx, { kind: 'tool', title, body: `自定义自由边界模型（${unit}）。`, payload, ...(spaceId ? { spaceId } : {}) }, '已创建自由边界模型。');
      ui.inspectRecord=true; ui.objectId = res.id;
      ui.objectVersionId = res.versionId;
      ui.objectLens = 'boundary';
      ctx.closeModal();
      ctx.navigate('all', 'objects');
    });
  }

  function openStateModelEditor(ctx, itemId = null, versionId = null) {
    const existingItem = itemId ? ctx.state.items.find(i => i.id === itemId) : null;
    const existingVer = existingItem ? (existingItem.versions.find(v => v.id === versionId) || existingItem.versions.at(-1)) : null;
    const init = existingVer?.payload?.type === 'state-model'
      ? structuredClone(existingVer.payload)
      : { type: 'state-model', caption: '自定义状态实验', actions: ['操作 1'], enabled: [true], pair: [0, 1], rows: [['甲', '0', 0], ['乙', '1', 1]] };
    let draft = structuredClone(init);

    function draw() {
      const stateOpts = sel => draft.rows.map((r, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${h(r[0])}</option>`).join('');
      ctx.modal(existingVer ? '编辑状态模型规则（创建新版本）' : '新建状态反例模型', `
        <p class="desc">修改观察值、操作和状态转移；应用后将保存为工作区新版本，依赖旧版本的运行快照会自动标为待复核。</p>
        ${ctx.field('模型名称', 'caption', draft.caption || '', 'input', 'required maxlength="140"')}
        <div class="two-col">
          <div class="field"><label for="sm-pair-0">比较状态 1</label><select id="sm-pair-0" data-sm-pair="0">${stateOpts(draft.pair[0])}</select></div>
          <div class="field"><label for="sm-pair-1">比较状态 2</label><select id="sm-pair-1" data-sm-pair="1">${stateOpts(draft.pair[1])}</select></div>
        </div>
        <div class="ax-scroll"><table class="native-table">
          <thead><tr><th>状态</th><th>观察值</th>${draft.actions.map((a, ai) => `<th><input aria-label="操作 ${ai + 1} 名称" data-sm-act="${ai}" value="${h(a)}" style="min-width:90px"></th>`).join('')}</tr></thead>
          <tbody>${draft.rows.map((r, ri) => `<tr>
            <td><input aria-label="第 ${ri + 1} 行状态名" data-sm-cell="${ri},0" value="${h(r[0])}" style="min-width:70px"></td>
            <td><input aria-label="第 ${ri + 1} 行观察值" data-sm-cell="${ri},1" value="${h(r[1])}" style="min-width:70px"></td>
            ${draft.actions.map((_, ai) => `<td><select aria-label="状态 ${ri + 1} 执行操作 ${ai + 1} 后的目标状态" data-sm-cell="${ri},${ai + 2}">${stateOpts(r[ai + 2])}</select></td>`).join('')}
          </tr>`).join('')}</tbody>
        </table></div>
        <div class="actions" style="margin-top:8px">
          <button type="button" class="small" id="sm-add-row">＋ 状态</button>
          <button type="button" class="small" id="sm-add-act">＋ 操作</button>
        </div>
      `, ctx.submitFoot(existingVer ? '保存为新版本' : '创建状态模型'), async f => {
        draft.caption = trim(f.get('caption')) || '状态模型';
        M().checkStateModel(draft);
        if (existingItem) {
          const res = await persistRevision(ctx, existingItem.id, existingVer.id, draft.caption, existingVer.body, draft, '编辑状态模型规则', '已创建模型新版本，旧运行已待复核。');
          ui.modelId = res.itemId;
          ui.modelVersionId = res.versionId;
        } else {
          const res = await persistNewRecord(ctx, { kind: 'tool', title: draft.caption, body: '确定性有限状态反例模型。', payload: draft }, '已创建状态模型。');
          ui.modelId = res.id;
          ui.modelVersionId = res.versionId;
        }
        ui.modelFilter = 'state-model';
        ctx.closeModal();
        ctx.render();
      });
      const dlg = document.getElementById('dialog');
      dlg.querySelectorAll('[data-sm-pair]').forEach(el => el.onchange = () => { draft.pair[Number(el.dataset.smPair)] = Number(el.value); });
      dlg.querySelectorAll('[data-sm-act]').forEach(el => el.oninput = () => { draft.actions[Number(el.dataset.smAct)] = el.value; });
      dlg.querySelectorAll('[data-sm-cell]').forEach(el => el.onchange = el.oninput = () => {
        const [ri, ci] = el.dataset.smCell.split(',').map(Number);
        draft.rows[ri][ci] = ci < 2 ? el.value : Number(el.value);
      });
      const addRow = document.getElementById('sm-add-row');
      if (addRow) addRow.onclick = () => {
        if (draft.rows.length >= 64) return;
        draft.rows.push(['状态 ' + (draft.rows.length + 1), '0', ...draft.actions.map(() => draft.rows.length)]);
        draw();
      };
      const addAct = document.getElementById('sm-add-act');
      if (addAct) addAct.onclick = () => {
        if (draft.actions.length >= 12) return;
        draft.actions.push('操作 ' + (draft.actions.length + 1));
        draft.enabled.push(true);
        draft.rows.forEach((r, i) => r.push(i));
        draw();
      };
    }
    draw();
  }

  function openFormulaEditor(ctx, itemId = null, versionId = null) {
    const existingItem = itemId ? ctx.state.items.find(i => i.id === itemId) : null;
    const existingVer = existingItem ? (existingItem.versions.find(v => v.id === versionId) || existingItem.versions.at(-1)) : null;
    const cur = existingVer?.payload?.type === 'formula-model' ? existingVer.payload : null;
    const inputText = cur
      ? cur.inputs.map(i => [i.id, i.label, i.value, i.min, i.max, i.step, i.unit || ''].join('|')).join('\n')
      : 'dG|额外支出|10|0|100|1|单位\nc|边际消费倾向|0.65|0|0.95|0.05|';
    const formulaText = cur
      ? cur.formulas.map(f => [f.id, f.label, f.expr, f.unit || ''].join('|')).join('\n')
      : 'k|支出乘数|1 / (1 - c)|倍\ndY|产出变化|dG * k|单位';
    const optionsFor=type=>[['','不连接'],...ctx.state.items.flatMap(i=>i.versions.flatMap((v,n)=>
      v.payload?.type===type&&!v.payload.chain&&i.id!==itemId ? [[JSON.stringify([i.id,v.id]),v.title+' · v'+(n+1)]]:[]))];
    const selected=r=>r?JSON.stringify([r.itemId,r.versionId]):'';
    const c=cur?.chain;
    ctx.modal(existingVer ? '编辑公式模型（创建新版本）' : '新建公式模型', `
      <p class="desc">使用受控安全表达式（支持 + - * / % ^ 比较 逻辑 三目 及 min/max/abs/round/floor/ceil/sqrt/clamp/if）。</p>
      ${ctx.field('模型名称', 'title', cur?.title || '自定义公式模型', 'input', 'required maxlength="160"')}
      ${ctx.field('说明', 'description', cur?.description || '', 'input', 'maxlength="2000"')}
      ${ctx.field('输入参数（每行：id|名称|默认值|最小值|最大值|步长|单位）', 'inputs', inputText, 'textarea', 'required style="min-height:95px"')}
      ${ctx.field('计算公式（每行：id|名称|表达式|单位，可引用前序公式）', 'formulas', formulaText, 'textarea', 'required style="min-height:95px"')}
      <details class="relay-edit" ${c?'open':''}><summary>连接上游模型与传导系数表</summary>
      <p>将上游输出相对初始值的变化量接到本模型的一个输入，初值填 0，单位要相同。用公式把它换算成传入量。取消连接时清空两个选择框。</p>
      ${ctx.selectField('上游公式版本','sourceRef',optionsFor('formula-model'),selected(c?.source))}
      ${ctx.field('上游输出变量','sourceKey',c?.output||'')}
      ${ctx.field('接收变化的输入变量','targetKey',c?.target||'')}
      ${ctx.field('传入量的公式变量（需有单位）','driverKey',c?.driver||'')}
      ${ctx.selectField('系数表版本','matrixRef',optionsFor('table'),selected(c?.table))}
      <p>表格顺序为名称、1 至 6 列测量系数、与行名同序的各对象列。每列记录该对象每增加一个单位给各行带来的需求，列绝对值之和需小于 1。</p>
      ${ctx.field('从哪一行开始（完整行名）','entryKey',c?.entry||'')}
      ${ctx.field('优先显示的上游变量（逗号分隔）','controls',(c?.controls||[]).join(','))}
      ${ctx.field('快捷情景（可选 JSON 数组，每项含 label、source 和 values）','scenarios',JSON.stringify(c?.presets||[],null,2),'textarea')}
      </details>
      ${ctx.field('假设与局限', 'assumptions', cur?.assumptions || '', 'textarea', 'maxlength="4000"')}
      ${!existingItem ? ctx.selectField('所属空间', 'spaceId', [['', '独立模型'], ...ctx.state.spaces.map(s => [s.id, s.name])], ctx.space(ctx.current)?.id || '') : ''}
    `, ctx.submitFoot(existingVer ? '保存为新版本' : '创建公式模型'), async f => {
      const title = trim(f.get('title'));
      const description = trim(f.get('description'));
      const assumptions = trim(f.get('assumptions'));
      const inputs = trim(f.get('inputs')).split(/\r?\n/).filter(l => l.trim()).map((line, i) => {
        const [id, label, val, min, max, step, unit] = line.split('|').map(s => (s || '').trim());
        if (!id || !label) throw Error(`输入第 ${i + 1} 行格式无效。`);
        return { id, label, value: Number(val), min: Number(min), max: Number(max), step: Number(step) || 1, ...(unit ? { unit } : {}) };
      });
      const formulas = trim(f.get('formulas')).split(/\r?\n/).filter(l => l.trim()).map((line, i) => {
        const [id, label, expr, unit] = line.split('|').map(s => (s || '').trim());
        if (!id || !label || !expr) throw Error(`公式第 ${i + 1} 行格式无效。`);
        return { id, label, expr, ...(unit ? { unit } : {}) };
      });
      const payload = { type: 'formula-model', title, ...(description ? { description } : {}), ...(assumptions ? { assumptions } : {}), inputs, formulas };
      if(f.get('sourceRef')||f.get('matrixRef')){
        if(!f.get('sourceRef')||!f.get('matrixRef'))throw Error('请同时选择上游模型和系数表。');
        const ref=name=>{const [itemId,versionId]=JSON.parse(f.get(name));return {itemId,versionId};};
        payload.chain={source:ref('sourceRef'),table:ref('matrixRef'),output:trim(f.get('sourceKey')),target:trim(f.get('targetKey')),
          driver:trim(f.get('driverKey')),entry:trim(f.get('entryKey')),controls:trim(f.get('controls')).split(/[,，]/).map(x=>x.trim()).filter(Boolean),
          presets:JSON.parse(f.get('scenarios')||'[]')};
        M().transmit(payload,{},ctx.state);
      }
      M().checkFormulaModel(payload);
      if (existingItem) {
        const res = await persistRevision(ctx, existingItem.id, existingVer.id, title, existingVer.body, payload, '编辑公式模型规则', '已创建公式模型新版本，旧运行已待复核。');
        ui.modelId = res.itemId; ui.modelVersionId = res.versionId;
      } else {
        const spaceId = trim(f.get('spaceId')) || undefined;
        const res = await persistNewRecord(ctx, { kind: 'tool', title, body: description || '受控表达式公式模型。', payload, ...(spaceId ? { spaceId } : {}) }, '已创建公式模型。');
        ui.modelId = res.id; ui.modelVersionId = res.versionId;
      }
      ui.modelFilter = 'formula-model';
      ctx.closeModal();
      ctx.navigate('all', 'models');
    });
  }

  function openEditBoundaryDialog(ctx, itemId, versionId) {
    const it = ctx.state.items.find(i => i.id === itemId);
    const ver = it?.versions.find(v => v.id === versionId) || it?.versions.at(-1);
    const cur = ver?.payload;
    if (!cur || cur.type !== 'boundary-model') return;
    ctx.modal('编辑边界模型（创建新版本）', `
      <p class="desc">修改标题、默认条件谓词、说明或直接编辑结构化模型 JSON；保存后生成新版本，旧运行自动标待复核。</p>
      ${ctx.field('模型名称', 'title', cur.title, 'input', 'required maxlength="160"')}
      ${ctx.field('默认条件谓词（可选）', 'predicate', cur.predicate || '', 'input', 'maxlength="200"')}
      ${ctx.field('说明', 'note', cur.note || '', 'textarea', 'maxlength="5000"')}
      ${ctx.field('完整结构（JSON，可编辑实体/口径/年份）', 'json', JSON.stringify(cur, null, 2), 'textarea', 'style="min-height:180px;font-family:Consolas,monospace;font-size:12px"')}
    `, ctx.submitFoot('保存为新版本'), async f => {
      const next = JSON.parse(String(f.get('json')));
      next.title = trim(f.get('title')) || next.title;
      const pred = trim(f.get('predicate'));
      if (pred) next.predicate = pred; else delete next.predicate;
      next.note = trim(f.get('note'));
      M().checkBoundaryModel(next);
      const res = await persistRevision(ctx, itemId, ver.id, next.title, ver.body, next, '编辑边界模型', '已创建边界模型新版本，旧运行已待复核。');
      ui.objectId = res.itemId; ui.objectVersionId = res.versionId;
      ui.modelId = res.itemId; ui.modelVersionId = res.versionId;
      ctx.closeModal();
      ctx.render();
    });
  }

  function openEditFlowDialog(ctx, itemId, versionId) {
    const it = ctx.state.items.find(i => i.id === itemId);
    const ver = it?.versions.find(v => v.id === versionId) || it?.versions.at(-1);
    const cur = ver?.payload;
    if (!cur || cur.type !== 'constraint-flow') return;
    const periodsText = cur.periods.map((pr, i) => [pr.label, pr.outflow, pr.inflow, pr.total, pr.knownExtra || 0, cur.assumptions[i]].join('|')).join('\n');
    ctx.modal('编辑约束流数据（创建新版本）', `
      <p class="desc">每行一个时期：标签|流出D|流入R|总量T|已知约束Z|假设x。保存后生成新版本，旧运行自动标待复核。</p>
      ${ctx.field('模型名称', 'title', cur.title, 'input', 'required maxlength="160"')}
      ${ctx.field('单位', 'unit', cur.unit, 'input', 'required maxlength="40"')}
      ${ctx.field('时期数据', 'periods', periodsText, 'textarea', 'required style="min-height:110px"')}
      ${ctx.field('说明', 'note', cur.note || '', 'textarea', 'maxlength="5000"')}
    `, ctx.submitFoot('保存为新版本'), async f => {
      const lines = trim(f.get('periods')).split(/\r?\n/).filter(l => l.trim());
      const periods = [];
      const assumptions = [];
      lines.forEach((line, i) => {
        const [label, d, r, t, z, x] = line.split('|').map(s => (s || '').trim());
        if (!label) throw Error(`第 ${i + 1} 行缺少时期标签。`);
        periods.push({ label, outflow: Number(d), inflow: Number(r), total: Number(t), ...(Number(z) > 0 ? { knownExtra: Number(z) } : {}) });
        assumptions.push(Number.isFinite(Number(x)) ? Number(x) : Math.max(0, Number(d) + Number(r) - Number(t)));
      });
      const next = { ...structuredClone(cur), title: trim(f.get('title')), unit: trim(f.get('unit')), note: trim(f.get('note')), periods, assumptions };
      M().checkConstraintFlow(next);
      const res = await persistRevision(ctx, itemId, ver.id, next.title, ver.body, next, '编辑约束流数据', '已创建约束流新版本，旧运行已待复核。');
      ui.modelId = res.itemId; ui.modelVersionId = res.versionId;
      ctx.closeModal();
      ctx.render();
    });
  }

  function openNewMappingDialog(ctx, itemId = null, versionId = null) {
    const { state } = ctx;
    const existingItem = itemId ? state.items.find(i => i.id === itemId) : null;
    const existingVer = existingItem ? (existingItem.versions.find(v => v.id === versionId) || existingItem.versions.at(-1)) : null;
    const cur = existingVer?.payload?.type === 'mapping' ? existingVer.payload : null;
    const modelOpts = [['', '不绑定'], ...state.items.filter(i => ['state-model', 'boundary-model', 'constraint-flow', 'formula-model', 'query-tool'].includes(i.versions.at(-1)?.payload?.type)).map(i => [i.id, i.versions.at(-1).title])];
    const rowsText = cur
      ? cur.correspondences.map(c => [c.from, c.to, c.status, c.note || ''].join('|')).join('\n')
      : '源概念 A|目标概念 B|aligned|结构同构\n守恒前提|目标约束|challenged|待检验差异';
    ctx.modal(existingVer ? '编辑跨世界映射（创建新版本）' : '新建跨世界映射', `
      <p class="desc">将源世界的对象或方法显式对应到目标世界，并记录前提与失效边界。每行格式：源概念|目标概念|状态(aligned/approximate/challenged)|备注</p>
      ${ctx.field('标题', 'title', existingVer?.title || '跨世界映射 · 源 → 目标', 'input', 'required maxlength="160"')}
      <div class="two-col">
        ${ctx.field('源世界', 'sourceWorld', cur?.sourceWorld || '', 'input', 'required maxlength="120"')}
        ${ctx.field('目标世界', 'targetWorld', cur?.targetWorld || '', 'input', 'required maxlength="120"')}
      </div>
      ${ctx.selectField('借用的模型（可选）', 'modelId', modelOpts, cur?.modelRef?.itemId || '')}
      ${ctx.field('对应关系表', 'rows', rowsText, 'textarea', 'required style="min-height:110px"')}
      ${ctx.field('成立前提', 'assumptions', cur?.assumptions || '', 'textarea', 'maxlength="4000"')}
      ${ctx.field('失效边界与差异', 'limits', cur?.limits || '', 'textarea', 'maxlength="4000"')}
    `, ctx.submitFoot(existingVer ? '保存为新版本' : '保存跨世界映射'), async f => {
      const title = trim(f.get('title'));
      const sourceWorld = trim(f.get('sourceWorld'));
      const targetWorld = trim(f.get('targetWorld'));
      const modelId = trim(f.get('modelId'));
      const lines = trim(f.get('rows')).split(/\r?\n/).filter(l => l.trim());
      const correspondences = lines.map((line, i) => {
        const [from, to, statusRaw, note] = line.split('|').map(s => (s || '').trim());
        if (!from || !to) throw Error(`第 ${i + 1} 行须填写源概念与目标概念。`);
        const status = ['aligned', 'approximate', 'challenged'].includes(statusRaw) ? statusRaw : 'approximate';
        return { from, to, status, ...(note ? { note } : {}) };
      });
      const payload = {
        type: 'mapping', sourceWorld, targetWorld,
        ...(modelId ? { modelRef: { itemId: modelId, versionId: state.items.find(i => i.id === modelId).versions.at(-1).id } } : {}),
        ...(cur?.targetRef ? { targetRef: cur.targetRef } : {}),
        correspondences,
        assumptions: trim(f.get('assumptions')),
        limits: trim(f.get('limits'))
      };
      M().checkMapping(payload);
      if (existingItem) {
        const res = await persistRevision(ctx, existingItem.id, existingVer.id, title, existingVer.body, payload, '修订跨世界映射', '已保存跨世界映射新版本。');
        ui.bridgeId = res.itemId;
      } else {
        const res = await persistNewRecord(ctx, { kind: 'design', title, body: `${sourceWorld} → ${targetWorld}`, payload }, '跨世界映射已保存。');
        ui.bridgeId = res.id;
      }
      ctx.closeModal();
      ctx.navigate('all', 'bridges');
    });
  }

  async function instantiateFromMapping(ctx, mapItemId, mapVersionId) {
    const mapItem = ctx.state.items.find(i => i.id === mapItemId);
    const mv = mapItem?.versions.find(v => v.id === mapVersionId) || mapItem?.versions.at(-1);
    const mp = mv?.payload;
    if (!mp || mp.type !== 'mapping' || !mp.modelRef) return;
    const srcItem = ctx.state.items.find(i => i.id === mp.modelRef.itemId);
    const srcVer = srcItem?.versions.find(v => v.id === mp.modelRef.versionId) || srcItem?.versions.at(-1);
    if (!srcVer?.payload) { ctx.toast('源模型不存在或无原生表示。'); return; }
    const cloned = structuredClone(srcVer.payload);
    if (cloned.title) cloned.title = `${mp.targetWorld} · ${cloned.title}`;
    if (cloned.caption) cloned.caption = `${mp.targetWorld} · ${cloned.caption}`;
    const title = `借用自「${mp.sourceWorld}」→ ${mp.targetWorld}`;
    const res = await persistNewRecord(ctx, {
      kind: 'tool', title,
      body: `依据跨世界映射「${mv.title}」从源模型「${srcVer.title}」借用生成。前提：${mp.assumptions || '见映射'}。局限：${mp.limits || '见映射'}。`,
      payload: cloned
    }, '已按映射借用生成新模型。');
    if (ctx.workspace.enabled) {
      const rel = { id: globalThis.crypto.randomUUID(), from: res.id, to: srcItem.id, type: '借用模型' };
      ctx.state.relations.push(rel);
      try {
        await ctx.save('已记录借用关系。');
      } catch (err) {
        ctx.state.relations = ctx.state.relations.filter(r => r.id !== rel.id);
        ctx.toast('模型已生成，但关系记录失败：' + (err?.message || '请稍后重试。'));
      }
    } else {
      ctx.state.relations.push({ id: globalThis.crypto.randomUUID(), from: res.id, to: srcItem.id, type: '借用模型' });
      ctx.persistRender();
    }
    ui.modelId = res.id; ui.modelVersionId = res.versionId;
    ui.modelFilter = cloned.type;
    ctx.navigate('all', 'models');
  }

  async function restoreLegacyAction(ctx, itemId, versionId) {
    const it = ctx.state.items.find(i => i.id === itemId);
    const ver = it?.versions.find(v => v.id === versionId) || it?.versions.at(-1);
    const leg = M().parseLegacyMarker(ver?.body);
    if (!leg) return;
    if (leg.kind === 'legacy-atlas') {
      if (!ctx.state.items.some(i => i.id === 'us-econ-sectors')) {
        const loaded = await loadPack(ctx, 'us-economy');
        if (!loaded) return;
      }
      const p = leg.params || {};
      if (p.lens === 'flow' || p.object === 'trade-credit') {
        const mv = ctx.state.items.find(i => i.id === 'us-econ-trade-flow')?.versions.at(-1);
        if (mv) {
          const k = keyOf('us-econ-trade-flow', mv.id);
          ui.modelOverride[k] = {
            assumptions: [Number(p.x24) || 4000, Number(p.x25) || 4100],
            useKnown: p.known !== '0',
            selectedEdge: Number.isFinite(Number(p.edge)) ? Number(p.edge) : 0
          };
          ui.modelId = 'us-econ-trade-flow';
          ui.modelVersionId = mv.id;
          ui.modelFilter = 'constraint-flow';
          ctx.toast('已从旧记录恢复商业信用推演现场。');
          ctx.navigate('all', 'models');
          return;
        }
      }
      const sv = ctx.state.items.find(i => i.id === 'us-econ-sectors')?.versions.at(-1);
      if (sv) {
        const k = keyOf('us-econ-sectors', sv.id);
        ui.boundaryOverride[k] = {
          ...(p.base ? { base: p.base.split(',').filter(Boolean) } : {}),
          ...(p.scope ? { scope: p.scope.split(',').filter(Boolean) } : {}),
          ...(p.year ? { year: Number(p.year) } : {}),
          ...(p.metric ? { metric: p.metric } : {}),
          ...(p.focus ? { selectedEntity: p.focus } : {})
        };
        ui.inspectRecord = true;
        ui.objectId = 'us-econ-sectors';
        ui.objectVersionId = sv.id;
        ui.objectLens = 'boundary';
        ctx.toast('已从旧记录恢复自由边界现场。');
        ctx.navigate('all', 'objects');
        return;
      }
    }
    if (leg.kind === 'legacy-state-model') {
      const res = await persistNewRecord(ctx, {
        kind: 'tool', title: leg.caption || '恢复的状态模型', body: '从旧版研究台记录转换而来的结构化状态模型。',
        payload: { type: 'state-model', caption: leg.caption || '状态模型', ...leg.model }
      }, '已转换为结构化状态模型。');
      ui.modelId = res.id; ui.modelVersionId = res.versionId; ui.modelFilter = 'state-model';
      ctx.navigate('all', 'models');
    }
  }

  async function saveRunAction(ctx, itemId, versionId, engine) {
    const k = keyOf(itemId, versionId);
    const params = engine === 'boundary-model'
      ? (() => {
        const ov = ui.boundaryOverride[k] || {};
        return {
          ...(ov.base ? { base: ov.base } : {}),
          ...(ov.scope ? { scope: ov.scope } : {}),
          ...(ov.year ? { year: ov.year } : {}),
          ...(ov.metric ? { metric: ov.metric } : {}),
          ...(ov.predicate ? { predicate: ov.predicate } : {})
        };
      })()
      : engine === 'constraint-flow' || engine === 'state-model' || engine === 'formula-model'
        ? { ...(ui.modelOverride[k] || {}) }
        : { steps: ui.querySteps.slice() };
    const startItemId = engine === 'query-tool' ? ui.queryStartId : undefined;
    const mi = ctx.state.items.find(i => i.id === itemId);
    const mv = mi?.versions.find(v => v.id === versionId);
    if(mv?.payload?.chain)Object.assign(params,scenarioParams(mv.payload,k));
    const modelTitle = mv?.title || itemId;
    if (ctx.workspace.enabled) {
      if (ctx.workspace.busy || ctx.workspace.dirty) throw Error('请先完成当前保存。');
      ctx.workspace.busy = true;
      try {
        const res = await ctx.workspace.saveRun({
          modelItemId: itemId, modelVersionId: versionId,
          params, ...(startItemId ? { startItemId } : {}),
          spaceId: ctx.space(ctx.current)?.id || undefined
        });
        ctx.setWorkspaceState(await ctx.workspace.read());
        ctx.toast('运行快照已保存：' + modelTitle);
        return res;
      } finally {
        ctx.workspace.busy = false;
      }
    }
    const evaluated = M().evaluateModelPayload(ctx.state, mv, { params, startItemId });
    const runPayload = {
      type: 'run', engine: evaluated.engine, inputRefs:M().chainRefs(mv.payload),
      modelRef: { itemId, versionId }, params: { ...params, ...(startItemId ? { startItemId } : {}) },
      summary: evaluated.summary, result: evaluated.result, at: new Date().toISOString()
    };
    const r = ctx.createItem({ kind: 'research', title: '运行快照 · ' + mv.title, body: evaluated.summary, payload: runPayload, spaceId: ctx.space(ctx.current)?.id || undefined, author: ctx.state.author });
    ctx.state.relations.push({ id: globalThis.crypto.randomUUID(), from: r.id, to: itemId, type: '运行依赖' });
    ctx.persistRender('运行快照已保存：' + modelTitle);
    return r;
  }

  function openRunCompareModal(ctx, runItemId, runVersionId) {
    const it = ctx.state.items.find(i => i.id === runItemId);
    const ver = it?.versions.find(v => v.id === runVersionId) || it?.versions.at(-1);
    const rp = ver?.payload;
    if (rp?.type !== 'run') return;
    const modelItem = ctx.state.items.find(i => i.id === rp.modelRef.itemId);
    const latestModelVer = modelItem?.versions.at(-1);
    let nowSummary = '原模型已不可用。';
    if (latestModelVer) {
      try {
        nowSummary = M().evaluateModelPayload(ctx.state, latestModelVer, { params: rp.params, startItemId: rp.params?.startItemId }).summary;
      } catch (e) { nowSummary = '当前模型无法用旧参数重算：' + e.message; }
    }
    const fresh = M().checkRunFreshness(ctx.state, rp);
    ctx.modal('运行快照 · 古今对照', `
      <div class="two-col">
        <div class="panel"><h3>运行当时</h3><p class="subtitle">${h(rp.at)}</p><p>${h(rp.summary)}</p></div>
        <div class="panel"><h3>当前模型重算</h3><span class="tag ${fresh.stale ? 'warn' : 'adopted'}">${fresh.stale ? '条件已变化 · 待复核' : '一致'}</span><p style="margin-top:8px">${h(nowSummary)}</p></div>
      </div>
    `);
  }

  function openForkFromSelection(ctx, itemId, versionId) {
    const it = ctx.state.items.find(i => i.id === itemId);
    const ver = it?.versions.find(v => v.id === versionId) || it?.versions.at(-1);
    const sel = window.getSelection?.();
    const rawBody = String(ver?.body || '').replace(/\r\n?/g, '\n');
    let quote = '';
    let start = 0;
    const bodyEl = document.getElementById('vx-inq-body');
    if (sel && sel.rangeCount && bodyEl && bodyEl.contains(sel.anchorNode)) {
      const candidate = sel.toString().replace(/\r\n?/g, '\n').trim();
      if (candidate && rawBody.includes(candidate)) {
        quote = candidate;
        start = rawBody.indexOf(candidate);
      }
    }
    ctx.modal('从选文展开新问题', `
      ${quote ? `<div class="notice"><strong>已固定引文</strong><blockquote>${h(quote)}</blockquote></div>` : '<p class="desc">未选中原文片段，将回应整版内容。也可先在正文拖选文字再点击。</p>'}
      ${ctx.field('新问题 / 研究标题', 'title', quote ? '展开 · ' + short(quote, 26) : '延伸 · ' + short(ver.title, 26), 'input', 'required maxlength="160"')}
      ${ctx.selectField('性质', 'kind', [['question', '问题'], ['research', '研究'], ['observation', '观察']], 'question')}
      ${ctx.selectField('立场', 'stance', [['延伸', '延伸'], ['质疑', '质疑'], ['反例', '反例'], ['补充', '补充']], '延伸')}
      ${ctx.field('内容', 'body', '', 'textarea', 'required maxlength="50000" style="min-height:110px"')}
    `, ctx.submitFoot('保存为独立记录'), async f => {
      const title = trim(f.get('title'));
      const body = trim(f.get('body'));
      const kind = String(f.get('kind'));
      const stance = String(f.get('stance'));
      const replyTo = { itemId, versionId, stance, ...(quote ? { quote, start } : {}) };
      const res = await persistNewRecord(ctx, { kind, title, body, replyTo }, '已从选文展开并保存为独立记录。');
      ui.inquiryPinnedId = res.id;
      ui.inquiryPinnedVersionId = res.versionId;
      ctx.closeModal();
      ctx.render();
    });
  }

  function handleAction(ctx, act, id, ver, el) {
    if (!act.startsWith('vx-')) return false;
    const { state } = ctx;
    const objVer = () => state.items.find(i => i.id === ui.objectId)?.versions.find(v => v.id === ui.objectVersionId)
      || state.items.find(i => i.id === ui.objectId)?.versions.at(-1);
    const modVer = () => state.items.find(i => i.id === ui.modelId)?.versions.find(v => v.id === ui.modelVersionId)
      || state.items.find(i => i.id === ui.modelId)?.versions.at(-1);
    const getBoundModel = () => (ctx.tab === 'objects' ? { id: ui.objectId, v: objVer() } : ctx.tab === 'inquiry' ? (() => {
      const iv = state.items.find(i => i.id === ui.inquiryId)?.versions.find(v => v.id === ui.inquiryVersionId);
      if (iv?.payload?.type === 'boundary-model') return { id: ui.inquiryId, v: iv };
      return { id: ui.modelId, v: modVer() };
    })() : { id: ui.modelId, v: modVer() });

    switch (act) {
      case 'vx-inspect': ui.inspectRecord=true;ctx.renderMain();return true;
      case 'vx-go': ui.inspectRecord=false;ctx.navigate('all', id); return true;
      case 'vx-go-bridges': ctx.navigate('all', 'bridges'); return true;
      case 'vx-load-pack': void loadPack(ctx, id); return true;
      case 'vx-pick-object':
        ui.objectId = id;
        ui.objectVersionId = ver || state.items.find(i => i.id === id)?.versions.at(-1)?.id || '';
        ctx.renderMain();
        return true;
      case 'vx-open-object':
        ui.inspectRecord=true;
        ui.objectId = id;
        ui.objectVersionId = ver || state.items.find(i => i.id === id)?.versions.at(-1)?.id || '';
        if (el.dataset.value) ui.objectLens = el.dataset.value;
        ctx.navigate('all', 'objects');
        return true;
      case 'vx-obj-lens': ui.objectLens = id; ctx.renderMain(); return true;
      case 'vx-open-inquiry':
        ui.inquiryMode = 'page';
        ui.inquirySpaceId = ctx.current === 'all' ? '' : ctx.current;
        ui.inquiryId = id;
        ui.inquiryVersionId = ver || state.items.find(i => i.id === id)?.versions.at(-1)?.id || '';
        ctx.navigate('all', 'inquiry');
        return true;
      case 'vx-inq-ver': ui.inquiryVersionId = id; ctx.renderMain(); return true;
      case 'vx-inq-mode': ui.inquiryMode = id; ctx.renderMain(); return true;
      case 'vx-inq-unpin': ui.inquiryPinnedId = ''; ui.inquiryPinnedVersionId = ''; ctx.renderMain(); return true;
      case 'vx-restore-legacy': void restoreLegacyAction(ctx, id, ver).catch(e => ctx.toast(e.message)); return true;
      case 'vx-open-model': {
        const targetItem = state.items.find(i => i.id === id);
        const targetVer = (ver && targetItem?.versions.find(v => v.id === ver)) || targetItem?.versions.at(-1);
        if(ctx.readYear && targetVer?.payload?.type==='boundary-model'){
          const year=Number(ctx.readYear);
          if(targetVer.payload.years.includes(year)){
            const key=keyOf(id,targetVer.id);
            ui.boundaryOverride[key]={...ui.boundaryOverride[key],year};
          }
        }
        ui.modelId = id;
        ui.modelVersionId = targetVer?.id || '';
        ui.modelFilter = targetVer?.payload?.type || 'all';
        ctx.navigate('all', 'models');
        return true;
      }
      case 'vx-pick-model':
        ui.modelId = id;
        ui.modelVersionId = ver || state.items.find(i => i.id === id)?.versions.at(-1)?.id || '';
        ctx.renderMain();
        return true;
      case 'vx-model-filter': ui.modelFilter = id; ctx.renderMain(); return true;
      case 'vx-open-bridge': ui.bridgeId = id; ctx.navigate('all', 'bridges'); return true;
      case 'vx-new-boundary': openNewBoundaryDialog(ctx); return true;
      case 'vx-b-edit': openEditBoundaryDialog(ctx, id, ver); return true;
      case 'vx-new-flow': openNewFlowDialog(ctx); return true;
      case 'vx-f-edit': openEditFlowDialog(ctx, id, ver); return true;
      case 'vx-new-formula': openFormulaEditor(ctx); return true;
      case 'vx-preset': {
        const p=state.items.find(i=>i.id===id)?.versions.find(v=>v.id===ver)?.payload;
        const c=p?.chain, preset=c?.presets?.[Number(el.dataset.index)];
        if(!c||!preset)return true;
        ui.modelOverride[keyOf(id,ver)]={values:{...preset.values}};
        ui.modelOverride[keyOf(c.source.itemId,c.source.versionId)]={values:{...preset.source}};
        ctx.renderMain();return true;
      }
      case 'vx-fm-reset':
        delete ui.modelOverride[keyOf(id, ver)];
        ctx.renderMain();
        return true;
      case 'vx-fm-edit': openFormulaEditor(ctx, id, ver); return true;
      case 'vx-new-state': openStateModelEditor(ctx); return true;
      case 'vx-sm-edit': openStateModelEditor(ctx, id, ver); return true;
      case 'vx-new-mapping': openNewMappingDialog(ctx); return true;
      case 'vx-map-edit': openNewMappingDialog(ctx, id, ver); return true;
      case 'vx-map-instantiate': void instantiateFromMapping(ctx, id, ver).catch(e => ctx.toast(e.message)); return true;
      case 'vx-save-run': void saveRunAction(ctx, id, ver, el.dataset.engine).catch(e => ctx.toast(e.message)); return true;
      case 'vx-run-compare': openRunCompareModal(ctx, id, ver); return true;
      case 'vx-restore-chain': {
        const run=state.items.find(i=>i.id===id)?.versions.find(v=>v.id===ver)?.payload;
        const m=run?.modelRef;
        const p=m&&state.items.find(i=>i.id===m.itemId)?.versions.find(v=>v.id===m.versionId)?.payload;
        if(!p?.chain){ctx.toast('找不到原传导模型');return true;}
        const src=p.chain.source;
        ui.modelOverride[keyOf(src.itemId,src.versionId)]={values:{...run.params?.source}};
        ui.modelOverride[keyOf(m.itemId,m.versionId)]={values:{...run.params?.values}};
        return handleAction(ctx,'vx-run-reopen',m.itemId,m.versionId,el);
      }
      case 'vx-run-reopen':
        ui.modelId = id; ui.modelVersionId = ver;
        ui.modelFilter = state.items.find(i => i.id === id)?.versions.find(v => v.id === ver)?.payload?.type || 'all';
        ctx.navigate('all', 'models');
        return true;
      case 'vx-borrow-model':
        ctx.choose(id, ver);
        ctx.toast('在右侧详情栏点击「引用到空间」即可借用该模型。');
        return true;
      case 'vx-fork-selection': openForkFromSelection(ctx, id, ver); return true;
      case 'vx-draft-to-reply': {
        const text = trim(readDraft(id, ver));
        if (!text) { ctx.toast('请先在研究草稿里写下内容。'); return true; }
        void persistNewRecord(ctx, { kind: 'research', title: '研究回应 · ' + short(text, 24), body: text, replyTo: { itemId: id, versionId: ver, stance: '延伸' } }, '已存为独立回应记录。').then(() => { saveDraft(id, ver, ''); ctx.render(); }).catch(e => ctx.toast(e.message));
        return true;
      }
      case 'vx-draft-to-branch': {
        const text = trim(readDraft(id, ver));
        if (!text) { ctx.toast('请先在研究草稿里写下内容。'); return true; }
        const it = state.items.find(i => i.id === id);
        const v = it?.versions.find(x => x.id === ver);
        if (!v) { ctx.toast('找不到目标版本。'); return true; }
        void persistRevision(ctx, id, ver, v.title, (v.body ? v.body + '\n\n---\n\n' : '') + text, v.payload, '从研究草稿存为分支', '已存为新分支版本。').then(() => { saveDraft(id, ver, ''); ctx.render(); }).catch(e => ctx.toast(e.message));
        return true;
      }
      case 'vx-extract-model': {
        const it = state.items.find(i => i.id === id);
        const v = it?.versions.find(x => x.id === ver);
        if (!v?.payload) return true;
        void persistNewRecord(ctx, { kind: 'tool', title: '独立模型 · ' + v.title, body: '从研究页提取的独立可共用模型。', payload: structuredClone(v.payload) }, '已提取为独立共用模型。').then(async res => {
          const rel = { id: globalThis.crypto.randomUUID(), from: id, to: res.id, type: '依赖' };
          ctx.state.relations.push(rel);
          ui.modelId = res.id; ui.modelVersionId = res.versionId;
          if (ctx.workspace.enabled) {
            try { await ctx.save('已建立模型依赖关系。'); }
            catch (err) { ctx.state.relations = ctx.state.relations.filter(r => r.id !== rel.id); ctx.toast('模型已提取，但关系记录失败：' + (err?.message || '请重试。')); }
          } else {
            ctx.persistRender('已建立依赖关系，可在「世界之间」复用。');
          }
        }).catch(e => ctx.toast(e.message));
        return true;
      }
      case 'vx-sm-toggle': {
        const k = keyOf(id, ver);
        const v = state.items.find(i => i.id === id)?.versions.find(x => x.id === ver);
        if (!v?.payload) return true;
        const ov = (ui.modelOverride[k] ||= { enabled: v.payload.enabled.slice() });
        if (!Array.isArray(ov.enabled)) ov.enabled = v.payload.enabled.slice();
        const idx = Number(el.dataset.value);
        ov.enabled[idx] = !ov.enabled[idx];
        ctx.renderMain();
        return true;
      }
      case 'vx-f-edge': {
        const targetId = el.dataset.item || ui.modelId;
        const targetItem = state.items.find(i => i.id === targetId);
        const mv = (ver && targetItem?.versions.find(v => v.id === ver)) || modVer();
        if (!mv?.payload) return true;
        const k = keyOf(targetId, mv.id);
        (ui.modelOverride[k] ||= {}).selectedEdge = Number(id);
        ctx.renderMain();
        return true;
      }
      case 'vx-f-preset': {
        const targetId = el.dataset.item || ui.modelId;
        const targetItem = state.items.find(i => i.id === targetId);
        const mv = (ver && targetItem?.versions.find(v => v.id === ver)) || modVer();
        if (!mv?.payload) return true;
        const k = keyOf(targetId, mv.id);
        const res = M().evaluateConstraintFlow(mv.payload, ui.modelOverride[k] || {});
        const pr = res.presets[Number(id)];
        if (pr) (ui.modelOverride[k] ||= {}).assumptions = pr.assumptions.slice();
        ctx.renderMain();
        return true;
      }
      case 'vx-qt-add-step':
        if (ui.querySteps.length < 12) ui.querySteps.push('正依据');
        ctx.renderMain();
        return true;
      case 'vx-qt-drop-step':
        if (ui.querySteps.length > 1) ui.querySteps.splice(Number(id), 1);
        ctx.renderMain();
        return true;
      case 'vx-qt-save':
        ctx.modal('另存为关系查询工具', ctx.field('工具名称', 'title', '自定义查询 · ' + ui.querySteps.join(' → '), 'input', 'required maxlength="140"'), ctx.submitFoot('保存到工作区'), async f => {
          const title = trim(f.get('title'));
          const payload = { type: 'query-tool', title, steps: ui.querySteps.slice() };
          const res = await persistNewRecord(ctx, { kind: 'tool', title, body: '可复用组合关系查询工具。', payload }, '查询工具已保存。');
          ui.modelId = res.id; ui.modelVersionId = res.versionId; ui.modelFilter = 'query-tool';
          ctx.closeModal();
          ctx.renderMain();
        });
        return true;
      case 'vx-b-entity':
      case 'vx-b-year':
      case 'vx-b-metric':
      case 'vx-b-toggle-scope':
      case 'vx-b-pin-base':
      case 'vx-b-reset-scope':
      case 'vx-b-swap':
      case 'vx-b-apply-flip':
      case 'vx-b-apply-pred':
      case 'vx-b-clear-pred':
      case 'vx-b-quick-pred': {
        const bound = getBoundModel();
        if (!bound?.v?.payload || bound.v.payload.type !== 'boundary-model') return true;
        const p = bound.v.payload;
        const k = keyOf(bound.id, bound.v.id);
        const ov = (ui.boundaryOverride[k] ||= {});
        const curEval = M().evaluateBoundary(p, ov);
        if (act === 'vx-b-entity') ov.selectedEntity = id;
        if (act === 'vx-b-year') ov.year = Number(id);
        if (act === 'vx-b-metric') ov.metric = id;
        if (act === 'vx-b-pin-base') { ov.base = curEval.scope.slice(); delete ov.predicate; }
        if (act === 'vx-b-reset-scope') { ov.scope = curEval.base.slice(); delete ov.predicate; }
        if (act === 'vx-b-swap') { ov.base = curEval.scope.slice(); ov.scope = curEval.base.slice(); delete ov.predicate; }
        if (act === 'vx-b-toggle-scope') {
          delete ov.predicate;
          const has = curEval.scope.includes(id);
          if (has && curEval.scope.length === 1) return true;
          ov.scope = has ? curEval.scope.filter(x => x !== id) : p.entities.map(e => e.id).filter(x => curEval.scope.includes(x) || x === id);
        }
        if (act === 'vx-b-apply-flip') {
          delete ov.predicate;
          const flip = curEval.flips.find(f => f.entityId === id);
          if (flip) { ov.base = curEval.scope.slice(); ov.scope = flip.nextScope.slice(); }
        }
        if (act === 'vx-b-apply-pred') {
          const val = trim(document.getElementById('vx-b-pred-input')?.value || '');
          if (val) ov.predicate = val; else delete ov.predicate;
        }
        if (act === 'vx-b-clear-pred') { delete ov.predicate; }
        if (act === 'vx-b-quick-pred') { ov.predicate = id; }
        ctx.renderMain();
        return true;
      }
      default: return false;
    }
  }

  function handleInput(ctx, e) {
    if (e.target.matches('[data-vx-flow-idx]')) {
      const idx = Number(e.target.dataset.vxFlowIdx);
      const id = e.target.dataset.id, ver = e.target.dataset.ver;
      const mv = ctx.state.items.find(i => i.id === id)?.versions.find(v => v.id === ver);
      if (!mv?.payload) return;
      const k = keyOf(id, ver);
      const ov = (ui.modelOverride[k] ||= {});
      if (!ov.assumptions) ov.assumptions = mv.payload.assumptions.slice();
      ov.assumptions[idx] = Number(e.target.value);
      const evalRes = M().evaluateConstraintFlow(mv.payload, ov);
      const scale = mv.payload.displayScale || 1;
      const outEl = document.querySelector(`[data-vx-flow-out="${idx}"]`);
      if (outEl) outEl.textContent = fmtScaled(evalRes.assumptions[idx], scale);
      const rib = document.getElementById('vx-flow-ribbons');
      if (rib) rib.innerHTML = renderConstraintFlowSvg(mv.payload, evalRes, id, ver);
      const det = document.getElementById('vx-flow-detail');
      if (det) det.innerHTML = renderConstraintFlowDetail(id, ver, mv.payload, evalRes);
      return;
    }
    if(e.target.matches('[data-chain-var]')){
      const {id,ver,up,chainVar}=e.target.dataset;
      const p=ctx.state.items.find(i=>i.id===id)?.versions.find(v=>v.id===ver)?.payload;
      if(!p?.chain)return;
      const src=p.chain.source,k=keyOf(id,ver);
      const ov=(ui.modelOverride[up==='1'?keyOf(src.itemId,src.versionId):k]||={});
      (ov.values||={})[chainVar]=Number(e.target.value);
      const box=e.target.closest('.relay'), output=box?.querySelector('.relay-live');
      const unit=(up==='1'?M().chainSpec(p,ctx.state).src:p).inputs.find(i=>i.id===chainVar)?.unit;
      const outEl=e.target.closest('label')?.querySelector('output');
      if(outEl)outEl.textContent=flowNum(Number(e.target.value))+' '+(unit||'');
      if(output){
        if(!box._chainRaf){
          box._chainRaf=requestAnimationFrame(()=>{
            box._chainRaf=0;
            try{output.innerHTML=flowReport(M().transmit(p,scenarioParams(p,k),ctx.state),p,ctx.state);}
            catch(error){output.textContent=error.message;}
          });
        }
      }
      return;
    }
    if (e.target.matches('[data-vx-fm-input]')) {
      const varId = e.target.dataset.vxFmInput;
      const id = e.target.dataset.id, ver = e.target.dataset.ver;
      const mv = ctx.state.items.find(i => i.id === id)?.versions.find(v => v.id === ver);
      if (!mv?.payload || mv.payload.type !== 'formula-model') return;
      const k = keyOf(id, ver);
      const ov = (ui.modelOverride[k] ||= { values: {} });
      ov.values ||= {};
      ov.values[varId] = Number(e.target.value);
      const inpDef = mv.payload.inputs.find(x => x.id === varId);
      const outSpan = e.target.closest('.fm-card')?.querySelector(`[data-vx-fm-in-out="${CSS.escape(varId)}"]`) || document.querySelector(`[data-vx-fm-in-out="${CSS.escape(varId)}"]`);
      if (outSpan) outSpan.textContent = `${ov.values[varId]}${inpDef?.unit ? ' ' + inpDef.unit : ''}`;
      const outBox = document.getElementById('vx-fm-outputs');
      if (outBox) outBox.innerHTML = renderFormulaOutputs(M().evaluateFormulaModel(mv.payload, ov), mv.payload);
      return;
    }
    if (e.target.id === 'vx-inq-draft') {
      saveDraft(e.target.dataset.id, e.target.dataset.ver, e.target.value);
    }
  }

  function handleChange(ctx, e) {
    if (e.target.id === 'vx-obj-select') {
      ui.objectId = e.target.value;
      ui.objectVersionId = ctx.state.items.find(i => i.id === e.target.value)?.versions.at(-1)?.id || '';
      ctx.renderMain();
      return;
    }
    if (e.target.id === 'vx-inq-select') {
      ui.inquiryId = e.target.value;
      ui.inquiryVersionId = ctx.state.items.find(i => i.id === e.target.value)?.versions.at(-1)?.id || '';
      ctx.renderMain();
      return;
    }
    if (e.target.id === 'vx-inq-pin') {
      ui.inquiryPinnedId = e.target.value;
      ui.inquiryPinnedVersionId = ctx.state.items.find(i => i.id === e.target.value)?.versions.at(-1)?.id || '';
      ctx.renderMain();
      return;
    }
    if (e.target.id === 'vx-flow-known') {
      const id = e.target.dataset.id, ver = e.target.dataset.ver;
      const k = keyOf(id, ver);
      (ui.modelOverride[k] ||= {}).useKnown = e.target.checked;
      ctx.renderMain();
      return;
    }
    if (e.target.dataset?.actChange === 'vx-b-year') {
      handleAction(ctx, 'vx-b-year', e.target.value, '', e.target);
      return;
    }
    if (e.target.id === 'vx-qt-start') {
      ui.queryStartId = e.target.value;
      ctx.renderMain();
      return;
    }
    if (e.target.matches('.tb-strip-col')) {
      const k = keyOf(e.target.dataset.id, e.target.dataset.ver);
      ui.tableChartCol[k] = Number(e.target.value);
      ctx.renderMain();
      return;
    }
    if (e.target.matches('[data-vx-qt-step]')) {
      ui.querySteps[Number(e.target.dataset.vxQtStep)] = e.target.value;
      ctx.renderMain();
    }
  }

  function renderDetailPayloadSummary(ctx, item, ver) {
    const p = ver.payload;
    if (!p) return renderLegacyBanner(item.id,ver);
    if (p.type === 'table') return '';
    if (p.type === 'run') return `<section class="detail-section"><h3>运行快照</h3>${renderRunSnapshotCard(ctx, item, ver)}</section>`;
    const actionBtn = p.type === 'boundary-model'
      ? `<button type="button" class="small primary" data-act="vx-open-object" data-id="${h(item.id)}" data-ver="${h(ver.id)}" data-value="boundary">打开自由边界视图 ↗</button>`
      : p.type === 'mapping'
        ? `<button type="button" class="small primary" data-act="vx-open-bridge" data-id="${h(item.id)}">在世界之间查看 ↗</button>`
        : `<button type="button" class="small primary" data-act="vx-open-model" data-id="${h(item.id)}" data-ver="${h(ver.id)}">在模型台运行 ↗</button>`;
    return `<section class="detail-section"><h3>原生表示 · ${h(engineLabels[p.type] || p.type)}</h3><div class="actions">${actionBtn}</div></section>`;
  }

  globalThis.ConcrescoViews = Object.freeze({
    ui,
    homeBanner,
    renderFormulaWorkspace, renderRunSnapshotCard,
    renderObjects,
    renderInquiry,
    renderModels,
    renderBridges,
    renderDetailPayloadSummary,
    handleAction,
    handleInput,
    handleChange
  });
})();
