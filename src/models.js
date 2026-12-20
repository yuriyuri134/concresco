(function () {
  'use strict';

  const round = x => Math.round(x * 1e6) / 1e6;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isStr = (v, min = 1, max = 200) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
  const isOptStr = (v, max = 2000) => v === undefined || (typeof v === 'string' && v.length <= max);
  const isHttpUrl = v => typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v);
  const assert = (ok, msg) => { if (!ok) throw Error(msg); };
  const isRef = r => isObj(r) && isStr(r.itemId, 1, 200) && isStr(r.versionId, 1, 200);
  const PAYLOAD_TYPES = ['table', 'state-model', 'boundary-model', 'constraint-flow', 'query-tool', 'mapping', 'run'];

  function checkStateModel(m) {
    assert(isObj(m), '状态模型格式无效。');
    assert(Array.isArray(m.rows) && m.rows.length >= 2 && m.rows.length <= 64 &&
      Array.isArray(m.actions) && m.actions.length >= 1 && m.actions.length <= 12,
      '需要 2–64 个状态和 1–12 个操作。');
    const valid = i => Number.isInteger(i) && i >= 0 && i < m.rows.length;
    assert(Array.isArray(m.pair) && m.pair.length === 2 && m.pair.every(valid) && m.pair[0] !== m.pair[1],
      '请选择两个不同的状态。');
    const names = a => a.every(s => isStr(s, 1, 100)) && new Set(a).size === a.length;
    assert(names(m.actions) && names(m.rows.map(r => r?.[0])), '状态名与操作名须分别唯一，且不能为空。');
    assert(Array.isArray(m.enabled) && m.enabled.length === m.actions.length && m.enabled.every(x => typeof x === 'boolean'),
      '操作开关无效。');
    for (const r of m.rows) {
      assert(Array.isArray(r) && isStr(r[1], 1, 200) && r.length === m.actions.length + 2 && r.slice(2).every(valid),
        '每个状态都需要观察值和完整的转移。');
    }
    if (m.caption !== undefined) assert(isStr(m.caption, 1, 160), '状态模型名称无效。');
    if (m.note !== undefined) assert(isOptStr(m.note, 5000), '状态模型说明过长。');
    return m;
  }

  function exploreStateModel(model) {
    const m = checkStateModel(model);
    const queue = [{ pair: m.pair.slice(), via: null, parent: -1 }];
    const seen = new Set([m.pair.join(',')]);
    for (let i = 0; i < queue.length; i++) {
      const v = queue[i];
      const [a, b] = v.pair.map(j => m.rows[j]);
      if (a[1] !== b[1]) {
        const path = [];
        for (let j = i; j >= 0; j = queue[j].parent) path.push(queue[j]);
        return { different: true, path: path.reverse(), checked: i + 1 };
      }
      m.enabled.forEach((on, k) => {
        if (!on) return;
        const pair = [a[k + 2], b[k + 2]];
        const key = pair.join(',');
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({ pair, parent: i, via: k });
        }
      });
    }
    return { different: false, path: [queue[0]], checked: queue.length };
  }

  function describeStateModel(m) {
    const { different, path, checked } = exploreStateModel(m);
    const [a, b] = path.at(-1).pair.map(j => m.rows[j][1]);
    const steps = path.slice(1).map(p => m.actions[p.via]).join('、');
    const title = m.pair.map(i => m.rows[i][0]).join(' 和 ');
    return different
      ? title + ' 可以区分。' + (steps ? '依次执行「' + steps + '」后' : '初始时') + '，观察值分别为「' + a + '」和「' + b + '」。'
      : title + ' 在当前模型和启用的操作下不可区分。已检查全部 ' + checked + ' 个可达状态对。';
  }

  function evaluateStateModel(model, override = {}) {
    const merged = {
      ...structuredClone(model),
      ...(Array.isArray(override.enabled) ? { enabled: override.enabled.slice() } : {}),
      ...(Array.isArray(override.pair) ? { pair: override.pair.slice() } : {})
    };
    const res = exploreStateModel(merged);
    const summary = describeStateModel(merged);
    return {
      ...res,
      pair: merged.pair,
      enabled: merged.enabled,
      actions: merged.actions,
      description: summary,
      summary
    };
  }

  function lampsTemplate() {
    return {
      type: 'state-model',
      caption: '两盏灯的状态',
      actions: ['交换位置', '关掉 A'],
      enabled: [true, true],
      pair: [1, 2],
      rows: [
        ['00', '0 盏', 0, 0],
        ['01', '1 盏', 2, 1],
        ['10', '1 盏', 1, 0],
        ['11', '2 盏', 3, 1]
      ]
    };
  }

  function spacesTemplate() {
    return {
      type: 'state-model',
      caption: '两个空间的书签',
      actions: ['甲采用新版', '查看所处空间'],
      enabled: [true, true],
      pair: [0, 1],
      rows: [
        ['从甲进入', '原文 v1', 2, 0],
        ['从乙进入', '原文 v1', 3, 1],
        ['甲内旧引文', '原文 v1', 2, 4],
        ['乙内旧引文', '原文 v1', 3, 3],
        ['甲内新版', '原文 v2', 4, 4]
      ]
    };
  }

  function checkBoundaryModel(p) {
    assert(isObj(p) && p.type === 'boundary-model', '边界模型格式无效。');
    assert(isStr(p.title, 1, 160), '边界模型标题不能为空。');
    assert(isStr(p.unit, 1, 60), '边界模型单位不能为空。');
    assert(p.source === undefined || p.source === '' || isHttpUrl(p.source), '来源链接必须为 http/https。');
    assert(isOptStr(p.edition, 80) && isOptStr(p.note, 5000), '版本或说明过长。');
    assert(Array.isArray(p.years) && p.years.length >= 1 && p.years.length <= 50 &&
      p.years.every(y => Number.isFinite(y)) && new Set(p.years).size === p.years.length,
      '年份列表须为 1–50 个不重复数值。');
    assert(Array.isArray(p.metrics) && p.metrics.length >= 1 && p.metrics.length <= 12,
      '测量口径须为 1–12 项。');
    const metricIds = new Set();
    for (const m of p.metrics) {
      assert(isObj(m) && isStr(m.id, 1, 80) && isStr(m.label, 1, 80) && !metricIds.has(m.id),
        '口径 ID 须唯一且名称非空。');
      assert(m.compareSign === undefined || typeof m.compareSign === 'boolean', 'compareSign 须为布尔值。');
      assert(isOptStr(m.sourceRef, 200), '口径来源引用过长。');
      metricIds.add(m.id);
    }
    assert(Array.isArray(p.entities) && p.entities.length >= 1 && p.entities.length <= 64,
      '实体列表须为 1–64 项。');
    const entityIds = new Set();
    for (const e of p.entities) {
      assert(isObj(e) && isStr(e.id, 1, 80) && isStr(e.name, 1, 100) && !entityIds.has(e.id),
        '实体 ID 须唯一且名称非空。');
      assert(isOptStr(e.role, 1000), '实体说明过长。');
      assert(e.x === undefined || Number.isFinite(e.x), '实体坐标 x 须为数值。');
      assert(e.y === undefined || Number.isFinite(e.y), '实体坐标 y 须为数值。');
      assert(isObj(e.values), '实体缺少 values 数据。');
      for (const mid of metricIds) {
        if (e.values[mid] === undefined) continue;
        const arr = e.values[mid];
        assert(Array.isArray(arr) && arr.length === p.years.length &&
          arr.every(v => v === null || Number.isFinite(v)),
          `实体「${e.name}」的口径 ${mid} 长度须与年份一致且为数值或 null。`);
      }
      if (e.seriesCodes !== undefined) {
        assert(isObj(e.seriesCodes) && Object.values(e.seriesCodes).every(v => typeof v === 'string' && v.length <= 100),
          'seriesCodes 格式无效。');
      }
      entityIds.add(e.id);
    }
    if (p.links !== undefined) {
      assert(Array.isArray(p.links) && p.links.length <= 200, '示意关系最多 200 条。');
      for (const l of p.links) {
        assert(isObj(l) && entityIds.has(l.from) && entityIds.has(l.to) && isStr(l.label, 1, 80),
          '示意关系引用无效。');
      }
    }
    const validGroup = g => Array.isArray(g) && g.length >= 1 && new Set(g).size === g.length && g.every(id => entityIds.has(id));
    assert(validGroup(p.base) && validGroup(p.scope), '参照边界 A 与观察边界 B 须为非空且无重复的实体 ID 列表。');
    assert(p.years.includes(p.year), '当前年份必须在 years 列表中。');
    assert(metricIds.has(p.metric), '当前口径必须在 metrics 列表中。');
    return p;
  }

  function evaluateBoundary(p, override = {}) {
    checkBoundaryModel(p);
    const entityMap = new Map(p.entities.map(e => [e.id, e]));
    const normGroup = (raw, fallback) => {
      const src = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',').filter(Boolean) : fallback);
      const valid = p.entities.map(e => e.id).filter(id => src.includes(id));
      return valid.length ? valid : fallback.slice();
    };
    const base = normGroup(override.base, p.base);
    const scope = normGroup(override.scope, p.scope);
    const year = p.years.includes(Number(override.year)) ? Number(override.year) : p.year;
    const metric = p.metrics.some(m => m.id === override.metric) ? override.metric : p.metric;
    const yIdx = p.years.indexOf(year);

    const compareMetrics = (() => {
      const marked = p.metrics.filter(m => m.compareSign);
      if (marked.length >= 2) return marked.slice(0, 2);
      if (p.metrics.length >= 2) return p.metrics.slice(0, 2);
      return [p.metrics[0]];
    })();

    const sumFor = (ids, mid, yi) => {
      let hasAny = false;
      let total = 0;
      for (const id of ids) {
        const val = entityMap.get(id)?.values?.[mid]?.[yi];
        if (val !== null && val !== undefined && Number.isFinite(val)) {
          total += val;
          hasAny = true;
        }
      }
      return hasAny ? round(total) : null;
    };

    const byYear = p.years.map((yr, yi) => {
      const a = compareMetrics.map(m => sumFor(base, m.id, yi));
      const b = compareMetrics.map(m => sumFor(scope, m.id, yi));
      const delta = a.map((v, i) => (v !== null && b[i] !== null) ? round(b[i] - v) : null);
      const flippedMetrics = compareMetrics
        .filter((_, i) => a[i] !== null && b[i] !== null && a[i] * b[i] < 0)
        .map(m => m.label);
      return { year: yr, a, b, delta, flippedMetrics, flipped: flippedMetrics.length > 0 };
    });

    const currentYearRow = byYear[yIdx];
    const baseSet = new Set(base);
    const scopeSet = new Set(scope);
    const diff = p.entities.flatMap(e => {
      const sign = Number(scopeSet.has(e.id)) - Number(baseSet.has(e.id));
      if (!sign) return [];
      const vals = compareMetrics.map(m => {
        const v = e.values?.[m.id]?.[yIdx];
        return v === null || v === undefined ? null : round(sign * v);
      });
      return [{ entityId: e.id, entityName: e.name, action: sign > 0 ? 'add' : 'remove', values: vals }];
    });

    const flips = p.entities.flatMap(e => {
      const has = scopeSet.has(e.id);
      if (has && scope.length === 1) return [];
      const nextScope = has ? scope.filter(id => id !== e.id) : p.entities.map(x => x.id).filter(id => scopeSet.has(id) || id === e.id);
      const before = compareMetrics.map(m => sumFor(scope, m.id, yIdx));
      const after = compareMetrics.map(m => sumFor(nextScope, m.id, yIdx));
      const flipCount = before.filter((v, i) => v !== null && after[i] !== null && v * after[i] < 0).length;
      if (!flipCount) return [];
      return [{ entityId: e.id, entityName: e.name, action: has ? 'remove' : 'add', nextScope, flipCount }];
    });

    const disagreements = compareMetrics.length >= 2 ? p.entities.flatMap(e => {
      const v0 = e.values?.[compareMetrics[0].id]?.[yIdx];
      const v1 = e.values?.[compareMetrics[1].id]?.[yIdx];
      if (v0 === null || v0 === undefined || v1 === null || v1 === undefined) return [];
      if (v0 * v1 < 0) return [{ entityId: e.id, entityName: e.name, values: [v0, v1], diff: round(v0 - v1) }];
      return [];
    }) : [];

    const nameOf = ids => ids.map(id => entityMap.get(id)?.name || id).join(' + ');
    const flipLabel = currentYearRow.flippedMetrics.length
      ? '发生方向翻转（' + currentYearRow.flippedMetrics.join('、') + '）'
      : '未发生方向翻转';
    const summary = `${year} 年边界对照：A「${nameOf(base)}」[${currentYearRow.a.map(v => v ?? '—').join(' / ')}] vs B「${nameOf(scope)}」[${currentYearRow.b.map(v => v ?? '—').join(' / ')}]，${flipLabel}。单位：${p.unit}。`;

    return {
      base, scope, year, metric,
      compareMetrics: compareMetrics.map(m => ({ id: m.id, label: m.label })),
      byYear, current: currentYearRow, diff, flips, disagreements,
      baseLabel: nameOf(base), scopeLabel: nameOf(scope),
      summary
    };
  }

  function checkConstraintFlow(p) {
    assert(isObj(p) && p.type === 'constraint-flow', '约束流模型格式无效。');
    assert(isStr(p.title, 1, 160) && isStr(p.unit, 1, 60), '约束流标题与单位不能为空。');
    assert(p.source === undefined || p.source === '' || isHttpUrl(p.source), '来源链接必须为 http/https。');
    assert(isOptStr(p.edition, 80) && isOptStr(p.note, 5000) && isOptStr(p.knownLabel, 300), '说明字段过长。');
    assert(p.displayScale === undefined || (Number.isFinite(p.displayScale) && p.displayScale > 0), '显示比例须为正数。');
    assert(isOptStr(p.displayUnit, 40), '显示单位过长。');
    assert(Array.isArray(p.sideLabels) && p.sideLabels.length === 2 && p.sideLabels.every(s => isStr(s, 1, 40)), 'sideLabels 须为 2 个短文本。');
    assert(Array.isArray(p.groupLabels) && p.groupLabels.length === 3 && p.groupLabels.every(s => isStr(s, 1, 40)), 'groupLabels 须为 3 个短文本。');
    assert(Array.isArray(p.edgeLabels) && p.edgeLabels.length === 4 && p.edgeLabels.every(s => isStr(s, 1, 60)), 'edgeLabels 须为 4 个短文本。');
    assert(Array.isArray(p.periods) && p.periods.length >= 1 && p.periods.length <= 12, 'periods 须为 1–12 期。');
    for (const pr of p.periods) {
      assert(isObj(pr) && isStr(pr.label, 1, 40), '时期标签不能为空。');
      for (const k of ['outflow', 'inflow', 'total']) {
        assert(Number.isFinite(pr[k]) && pr[k] >= 0, `时期 ${pr.label} 的 ${k} 须为非负数。`);
      }
      assert(pr.total + 1e-9 >= Math.max(pr.outflow, pr.inflow), `时期 ${pr.label} 的总量须大于等于流出与流入。`);
      assert(pr.knownExtra === undefined || (Number.isFinite(pr.knownExtra) && pr.knownExtra >= 0), 'knownExtra 须为非负数。');
    }
    assert(Array.isArray(p.assumptions) && p.assumptions.length === p.periods.length &&
      p.assumptions.every(v => Number.isFinite(v) && v >= 0), 'assumptions 长度须与 periods 一致且为非负数。');
    assert(typeof p.useKnown === 'boolean', 'useKnown 须为布尔值。');
    if (p.selectedEdge !== undefined) {
      assert(Number.isInteger(p.selectedEdge) && p.selectedEdge >= 0 && p.selectedEdge <= 3, 'selectedEdge 须为 0–3。');
    }
    return p;
  }

  function evaluateConstraintFlow(p, override = {}) {
    checkConstraintFlow(p);
    const useKnown = typeof override.useKnown === 'boolean' ? override.useKnown : p.useKnown;
    const rawAssumptions = Array.isArray(override.assumptions) && override.assumptions.length === p.periods.length
      ? override.assumptions.map(Number)
      : p.assumptions.slice();
    const selectedEdge = Number.isInteger(override.selectedEdge) && override.selectedEdge >= 0 && override.selectedEdge <= 3
      ? override.selectedEdge
      : (p.selectedEdge ?? 0);

    const bounds = p.periods.map(pr => {
      const z = useKnown ? (pr.knownExtra || 0) : 0;
      const low = Math.max(0, round(pr.outflow + pr.inflow - pr.total + z));
      const high = Math.max(low, round(Math.min(pr.outflow, pr.inflow)));
      return { label: pr.label, outflow: pr.outflow, inflow: pr.inflow, total: pr.total, knownExtra: z, low, high };
    });

    const clamped = bounds.map((b, i) => {
      const val = Number.isFinite(rawAssumptions[i]) ? rawAssumptions[i] : b.low;
      return round(Math.max(b.low, Math.min(b.high, val)));
    });
    const clampedAny = clamped.some((v, i) => Math.abs(v - rawAssumptions[i]) > 1e-6);

    const lastIdx = p.periods.length - 1;
    const lb = bounds[lastIdx];
    const x = clamped[lastIdx];
    const amounts = [x, lb.outflow - x, lb.inflow - x, lb.total - lb.outflow - lb.inflow + x].map(v => Math.max(0, round(v)));

    let delta = null;
    let outflowDelta = null;
    let crossDelta = null;
    let presets = [];
    if (p.periods.length >= 2) {
      const prevIdx = lastIdx - 1;
      const pb = bounds[prevIdx];
      delta = round(clamped[lastIdx] - clamped[prevIdx]);
      outflowDelta = round(lb.outflow - pb.outflow);
      crossDelta = round((lb.outflow - clamped[lastIdx]) - (pb.outflow - clamped[prevIdx]));

      const anchorPrev = round(Math.max(pb.low, Math.min(pb.high, clamped[prevIdx])));
      const step = Math.max(0.01, round(Math.min(lb.high - lb.low, (lb.high - lb.low) * 0.1 || 1)));
      const makePreset = (name, target) => {
        const nextArr = clamped.slice();
        nextArr[prevIdx] = anchorPrev;
        nextArr[lastIdx] = round(Math.max(lb.low, Math.min(lb.high, target)));
        return { name, assumptions: nextArr, delta: round(nextArr[lastIdx] - anchorPrev) };
      };
      const upTarget = anchorPrev + step <= lb.high ? anchorPrev + step : lb.high;
      const downTarget = anchorPrev - step >= lb.low ? anchorPrev - step : lb.low;
      const flatTarget = Math.max(lb.low, Math.min(lb.high, anchorPrev));
      presets = [
        makePreset('扩展世界 A', upTarget),
        makePreset('收缩世界 B', downTarget),
        makePreset('持平', flatTarget)
      ];
    }

    const scale = p.displayScale || 1;
    const dUnit = p.displayUnit || p.unit;
    const fmt = v => (v / scale).toLocaleString('en-US', { maximumFractionDigits: scale > 1 ? 4 : 2 });
    const summary = p.periods.length >= 2
      ? `${p.periods[lastIdx - 1].label}→${lb.label}「${p.edgeLabels[0]}」假设从 ${fmt(clamped[lastIdx - 1])} 到 ${fmt(x)} ${dUnit}（变化 ${delta >= 0 ? '+' : ''}${fmt(delta)}），可行域 ${fmt(lb.low)}–${fmt(lb.high)} ${dUnit}。选中「${p.edgeLabels[selectedEdge]}」= ${fmt(amounts[selectedEdge])} ${dUnit}。`
      : `${lb.label}「${p.edgeLabels[0]}」假设 ${fmt(x)} ${dUnit}，可行域 ${fmt(lb.low)}–${fmt(lb.high)} ${dUnit}。`;

    return {
      bounds, assumptions: clamped, clampedAny, useKnown, selectedEdge,
      amounts, delta, outflowDelta, crossDelta, presets, summary
    };
  }

  function checkQueryTool(p) {
    assert(isObj(p) && p.type === 'query-tool', '查询工具格式无效。');
    assert(isStr(p.title, 1, 160), '查询工具标题不能为空。');
    assert(isOptStr(p.description, 2000), '查询工具说明过长。');
    assert(Array.isArray(p.steps) && p.steps.length >= 1 && p.steps.length <= 12, '查询步骤须为 1–12 步。');
    for (const s of p.steps) {
      assert(typeof s === 'string' && (s.startsWith('正') || s.startsWith('反')) && s.length >= 2 && s.length <= 60,
        '每步须以“正”或“反”开头并指定关系类型。');
    }
    return p;
  }

  function allQueryEdges(state) {
    const out = (state.relations || []).map(r => ({ from: r.from, to: r.to, type: r.type }));
    for (const item of state.items || []) {
      const v0 = item.versions?.[0];
      if (v0?.replyTo?.itemId) {
        out.push({ from: item.id, to: v0.replyTo.itemId, type: '回应' });
      }
      for (const v of item.versions || []) {
        const pl = v.payload;
        if (!pl) continue;
        if (pl.type === 'run') {
          if (pl.modelRef?.itemId && pl.modelRef.itemId !== item.id) {
            out.push({ from: item.id, to: pl.modelRef.itemId, type: '运行依赖' });
          }
          for (const ir of pl.inputRefs || []) {
            if (ir.itemId !== item.id) out.push({ from: item.id, to: ir.itemId, type: '输入依赖' });
          }
        }
        if (pl.type === 'mapping') {
          if (pl.modelRef?.itemId && pl.modelRef.itemId !== item.id) {
            out.push({ from: item.id, to: pl.modelRef.itemId, type: '借用模型' });
          }
          if (pl.targetRef?.itemId && pl.targetRef.itemId !== item.id) {
            out.push({ from: item.id, to: pl.targetRef.itemId, type: '映射目标' });
          }
        }
        if (pl.type === 'table' && pl.run?.input?.itemId && pl.run.input.itemId !== item.id) {
          out.push({ from: item.id, to: pl.run.input.itemId, type: '计算输入' });
        }
      }
    }
    return out;
  }

  function evaluateQuery(state, startItemId, steps) {
    assert(Array.isArray(steps) && steps.length >= 1 && steps.length <= 12, '查询步骤须为 1–12 步。');
    assert(state.items.some(i => i.id === startItemId), '起点记录不存在。');
    const edges = allQueryEdges(state);
    let rows = [[startItemId]];
    for (const step of steps) {
      assert(typeof step === 'string' && (step.startsWith('正') || step.startsWith('反')), '无效查询步骤。');
      const inverse = step.startsWith('反');
      const kind = step.slice(1);
      const index = new Map();
      for (const e of edges) {
        if (e.type !== kind) continue;
        const [from, to] = inverse ? [e.to, e.from] : [e.from, e.to];
        if (!index.has(from)) index.set(from, []);
        index.get(from).push(to);
      }
      const next = new Map();
      for (const row of rows) {
        for (const to of index.get(row.at(-1)) || []) {
          if (!next.has(to)) next.set(to, [...row, to]);
        }
      }
      rows = [...next.values()].slice(0, 200);
    }
    const itemTitle = id => state.items.find(i => i.id === id)?.versions.at(-1)?.title || id;
    return {
      startItemId,
      steps: steps.slice(),
      paths: rows,
      count: rows.length,
      summary: `从「${itemTitle(startItemId)}」出发，经「${steps.join(' → ')}」找到 ${rows.length} 个对象。`
    };
  }

  function checkMapping(p) {
    assert(isObj(p) && p.type === 'mapping', '跨世界映射格式无效。');
    assert(isStr(p.sourceWorld, 1, 120) && isStr(p.targetWorld, 1, 120), '源世界与目标世界名称不能为空。');
    if (p.modelRef !== undefined) assert(isRef(p.modelRef), 'modelRef 引用格式无效。');
    if (p.targetRef !== undefined) assert(isRef(p.targetRef), 'targetRef 引用格式无效。');
    assert(Array.isArray(p.correspondences) && p.correspondences.length >= 1 && p.correspondences.length <= 40,
      '映射对应关系须为 1–40 行。');
    for (const row of p.correspondences) {
      assert(isObj(row) && isStr(row.from, 1, 160) && isStr(row.to, 1, 160), '每行映射都须填写双方概念。');
      assert(isOptStr(row.note, 500), '映射行备注过长。');
      assert(['aligned', 'approximate', 'challenged'].includes(row.status), '映射状态无效。');
    }
    assert(typeof p.assumptions === 'string' && p.assumptions.length <= 4000, '成立前提过长。');
    assert(typeof p.limits === 'string' && p.limits.length <= 4000, '失效条件过长。');
    return p;
  }

  function checkRun(p) {
    assert(isObj(p) && p.type === 'run', '运行快照格式无效。');
    assert(['state-model', 'boundary-model', 'constraint-flow', 'query-tool'].includes(p.engine), '不支持的运行引擎。');
    assert(isRef(p.modelRef), '运行快照必须绑定 modelRef。');
    if (p.inputRefs !== undefined) {
      assert(Array.isArray(p.inputRefs) && p.inputRefs.length <= 12 && p.inputRefs.every(isRef), 'inputRefs 格式无效。');
    }
    assert(isObj(p.params), '运行参数必须为对象。');
    assert(isStr(p.summary, 1, 2000), '运行摘要不能为空。');
    assert(isObj(p.result), '运行结果必须为对象。');
    assert(isStr(p.at, 1, 80), '运行时间缺失。');
    return p;
  }

  function validateAnyPayload(p) {
    assert(isObj(p) && typeof p.type === 'string', '原生表示缺少 type。');
    switch (p.type) {
      case 'table': return globalThis.ConcrescoTables.validatePayload(p);
      case 'state-model': return checkStateModel(p);
      case 'boundary-model': return checkBoundaryModel(p);
      case 'constraint-flow': return checkConstraintFlow(p);
      case 'query-tool': return checkQueryTool(p);
      case 'mapping': return checkMapping(p);
      case 'run': return checkRun(p);
      default: throw Error('不支持的原生表示类型：' + p.type);
    }
  }

  function evaluateModelPayload(state, version, { params = {}, startItemId } = {}) {
    const p = version?.payload;
    assert(isObj(p), '该版本不包含可运行模型。');
    switch (p.type) {
      case 'state-model': {
        const result = evaluateStateModel(p, params);
        return { engine: 'state-model', result, summary: result.summary };
      }
      case 'boundary-model': {
        const result = evaluateBoundary(p, params);
        return { engine: 'boundary-model', result, summary: result.summary };
      }
      case 'constraint-flow': {
        const result = evaluateConstraintFlow(p, params);
        return { engine: 'constraint-flow', result, summary: result.summary };
      }
      case 'query-tool': {
        const start = startItemId || params.startItemId;
        assert(isStr(start), '运行关系查询须指定起点记录。');
        const steps = Array.isArray(params.steps) && params.steps.length ? params.steps : p.steps;
        const result = evaluateQuery(state, start, steps);
        return { engine: 'query-tool', result, summary: result.summary };
      }
      default:
        throw Error('该表示类型不支持直接运行：' + p.type);
    }
  }

  function checkRunFreshness(state, runPayload, spaceId = null) {
    const reasons = [];
    const modelItem = state.items.find(i => i.id === runPayload?.modelRef?.itemId);
    const currentModelVersionId = modelItem?.versions?.at(-1)?.id || null;
    const space = spaceId ? state.spaces.find(s => s.id === spaceId) : null;
    const adoptedModelVersionId = space?.refs?.find(r => r.itemId === runPayload?.modelRef?.itemId)?.versionId || null;

    if (!modelItem) {
      reasons.push('模型记录已不存在');
    } else {
      if (currentModelVersionId && currentModelVersionId !== runPayload.modelRef.versionId) {
        reasons.push('模型已有新版本');
      }
      if (adoptedModelVersionId && adoptedModelVersionId !== runPayload.modelRef.versionId) {
        reasons.push('所在空间采用了其他模型版本');
      }
      const savedModel = modelItem.versions.find(v => v.id === runPayload.modelRef.versionId)?.payload;
      const latestModel = modelItem.versions.at(-1)?.payload;
      if (savedModel && latestModel && JSON.stringify(savedModel) !== JSON.stringify(latestModel)) {
        if (!reasons.includes('模型已有新版本')) reasons.push('模型规则已变化');
      }
    }

    for (const ir of runPayload?.inputRefs || []) {
      const inp = state.items.find(i => i.id === ir.itemId);
      if (!inp) {
        reasons.push(`输入记录 ${ir.itemId} 不存在`);
        continue;
      }
      if (inp.versions.at(-1)?.id !== ir.versionId) {
        reasons.push(`输入「${inp.versions.at(-1)?.title || ir.itemId}」已有新版本`);
      }
    }

    return {
      stale: reasons.length > 0,
      reasons,
      currentModelVersionId,
      adoptedModelVersionId
    };
  }

  function impactAnalysis(state, rootItemId) {
    const visited = new Set([rootItemId]);
    const queue = [rootItemId];
    const affected = [];
    const staleRuns = [];

    const incoming = new Map();
    const push = (target, itemId, via) => {
      if (!target || !itemId || target === itemId) return;
      if (!incoming.has(target)) incoming.set(target, []);
      incoming.get(target).push({ itemId, via });
    };

    for (const r of state.relations || []) {
      if (['依据', '依赖', '计算依赖（确切版本见结果）', '模型计算结果', '运行依赖', '借用模型', '输入依赖'].includes(r.type)) {
        push(r.to, r.from, r.type);
      }
    }
    for (const item of state.items || []) {
      const v0 = item.versions?.[0];
      if (v0?.replyTo?.itemId) push(v0.replyTo.itemId, item.id, '回应');
      for (const v of item.versions || []) {
        const pl = v.payload;
        if (!pl) continue;
        if (pl.type === 'table' && pl.run?.input?.itemId) push(pl.run.input.itemId, item.id, '表格计算');
        if (pl.type === 'run') {
          push(pl.modelRef?.itemId, item.id, '运行快照');
          for (const ir of pl.inputRefs || []) push(ir.itemId, item.id, '运行输入');
        }
        if (pl.type === 'mapping') {
          push(pl.modelRef?.itemId, item.id, '跨世界借用');
          push(pl.targetRef?.itemId, item.id, '跨世界映射');
        }
      }
    }

    while (queue.length) {
      const src = queue.shift();
      for (const edge of incoming.get(src) || []) {
        if (visited.has(edge.itemId)) continue;
        visited.add(edge.itemId);
        const target = state.items.find(i => i.id === edge.itemId);
        if (!target) continue;
        const latest = target.versions.at(-1);
        const entry = {
          itemId: target.id,
          versionId: latest.id,
          title: latest.title,
          kind: target.kind,
          via: edge.via,
          fromItemId: src,
          payloadType: latest.payload?.type || null
        };
        if (latest.payload?.type === 'run') {
          const fresh = checkRunFreshness(state, latest.payload);
          entry.stale = fresh.stale;
          entry.reasons = fresh.reasons;
          if (fresh.stale) staleRuns.push(entry);
        }
        affected.push(entry);
        queue.push(edge.itemId);
      }
    }

    return { affected, staleRuns };
  }

  function placements(state) {
    const rows = [];
    for (const s of state.spaces || []) {
      const head = s.structure?.revisions?.find(r => r.id === s.structure.head);
      for (const ref of s.refs || []) {
        const item = state.items.find(i => i.id === ref.itemId);
        if (!item) continue;
        const parts = (head?.parts || []).filter(p => p.members.includes(ref.itemId));
        const ver = item.versions.find(v => v.id === ref.versionId) || item.versions[0];
        const openProposals = (state.proposals || [])
          .filter(p => p.spaceId === s.id && p.itemId === ref.itemId && p.base === ref.versionId && p.status === 'open')
          .map(p => p.id);
        rows.push({
          space: s.name,
          spaceId: s.id,
          itemId: item.id,
          title: ver.title,
          version: ref.versionId,
          versionNumber: item.versions.indexOf(ver) + 1,
          parts: parts.map(p => p.name),
          pending: openProposals
        });
      }
    }
    const grouped = new Map();
    for (const r of rows) {
      if (!grouped.has(r.itemId)) grouped.set(r.itemId, []);
      grouped.get(r.itemId).push(r);
    }
    return rows.filter(r => {
      const peers = grouped.get(r.itemId) || [];
      return r.parts.length > 1 || peers.length > 1;
    }).map(r => {
      const peers = grouped.get(r.itemId) || [];
      const adoptedDiffers = new Set(peers.map(p => p.version)).size > 1;
      return { ...r, adoptedDiffers };
    });
  }

  function collectBridges(state) {
    const modelTypes = new Set(['state-model', 'boundary-model', 'constraint-flow', 'query-tool']);
    const models = [];
    const queries = [];
    const mappings = [];
    const staleRuns = [];

    for (const item of state.items || []) {
      const latest = item.versions.at(-1);
      const pl = latest?.payload;
      if (!pl) continue;
      const spaces = state.spaces.filter(s => s.refs.some(r => r.itemId === item.id)).map(s => ({ id: s.id, name: s.name }));
      if (modelTypes.has(pl.type)) {
        const refCount = state.relations.filter(r => r.to === item.id).length +
          state.items.filter(x => x.versions.at(-1)?.payload?.modelRef?.itemId === item.id).length;
        const entry = {
          itemId: item.id, versionId: latest.id, title: latest.title, kind: item.kind,
          type: pl.type, spaces, refCount, versionCount: item.versions.length
        };
        models.push(entry);
        if (pl.type === 'query-tool') queries.push(entry);
      } else if (pl.type === 'mapping') {
        mappings.push({
          itemId: item.id, versionId: latest.id, title: latest.title,
          sourceWorld: pl.sourceWorld, targetWorld: pl.targetWorld,
          modelRef: pl.modelRef || null, targetRef: pl.targetRef || null,
          correspondenceCount: pl.correspondences.length,
          challengedCount: pl.correspondences.filter(c => c.status === 'challenged').length,
          spaces
        });
      } else if (pl.type === 'run') {
        const fresh = checkRunFreshness(state, pl);
        if (fresh.stale) {
          staleRuns.push({
            itemId: item.id, versionId: latest.id, title: latest.title,
            engine: pl.engine, modelRef: pl.modelRef, reasons: fresh.reasons, summary: pl.summary
          });
        }
      }
    }

    return {
      models,
      queries,
      mappings,
      placements: placements(state),
      staleRuns
    };
  }

  function parseLegacyMarker(body) {
    if (typeof body !== 'string') return null;
    const atlasLine = body.split('\n').find(l => l.startsWith('Concresco · #object='));
    if (atlasLine) {
      const hash = atlasLine.slice('Concresco · '.length).trim();
      const params = Object.fromEntries(new URLSearchParams(hash.slice(1)).entries());
      return { kind: 'legacy-atlas', hash, params };
    }
    const mark = '\n\n[Concresco · 状态实验 v1]\n';
    const idx = body.lastIndexOf(mark);
    if (idx >= 0) {
      try {
        const data = JSON.parse(body.slice(idx + mark.length));
        checkStateModel(data.model);
        return { kind: 'legacy-state-model', caption: String(data.caption || '状态实验'), model: data.model, runs: data.runs || [] };
      } catch {
        return null;
      }
    }
    return null;
  }

  globalThis.Inquiry = Object.freeze({
    check: checkStateModel,
    explore: exploreStateModel,
    describe: describeStateModel,
    lamps: lampsTemplate,
    spaces: spacesTemplate
  });

  globalThis.ConcrescoModels = Object.freeze({
    PAYLOAD_TYPES,
    validateAnyPayload,
    checkStateModel,
    exploreStateModel,
    describeStateModel,
    evaluateStateModel,
    lampsTemplate,
    spacesTemplate,
    checkBoundaryModel,
    evaluateBoundary,
    checkConstraintFlow,
    evaluateConstraintFlow,
    checkQueryTool,
    allQueryEdges,
    evaluateQuery,
    checkMapping,
    checkRun,
    evaluateModelPayload,
    checkRunFreshness,
    impactAnalysis,
    placements,
    collectBridges,
    parseLegacyMarker
  });
})();
