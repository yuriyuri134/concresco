/**
 * Concresco v4 Universal Safe Model Runner & 5-Layer Epistemic Classifier (M2)
 *
 * Pure recursive-descent AST expression evaluator — ZERO eval(), ZERO new Function().
 * Executes ALL real workspace formula-models (including GPT's 4-month auto inventory,
 * 3-round public works circulation, 11-year electricity bill, landlord/tenant AC split,
 * data center stranded cost, clinic queue, housing & household labor) AND ALL real
 * boundary-models (51-state electricity flip, Z.1 financial sector boundary).
 *
 * Zero domain hardcoding: multi-step/multi-round series are auto-detected from output IDs/labels.
 */

const round6 = x => Math.round(x * 1e6) / 1e6;

function tokenizeExpr(expr) {
  if (typeof expr !== 'string' || !expr.trim() || expr.length > 600) {
    throw new Error('表达式不能为空且须 ≤ 600 字符');
  }
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    const two = expr.slice(i, i + 2);
    if (['&&', '||', '==', '!=', '<=', '>='].includes(two)) {
      tokens.push({ t: 'op', v: two }); i += 2; continue;
    }
    if ('+-*/%^!<>?:(),'.includes(ch)) {
      tokens.push({ t: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', v: ch });
      i++; continue;
    }
    if (/[0-9.]/.test(ch)) {
      let s = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) s += expr[i++];
      if (i < expr.length && (expr[i] === 'e' || expr[i] === 'E')) {
        s += expr[i++];
        if (i < expr.length && (expr[i] === '+' || expr[i] === '-')) s += expr[i++];
        while (i < expr.length && /[0-9]/.test(expr[i])) s += expr[i++];
      }
      const num = Number(s);
      if (!Number.isFinite(num)) throw new Error(`无效数值: ${s}`);
      tokens.push({ t: 'num', v: num }); continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
      if (id === 'true' || id === 'false') tokens.push({ t: 'bool', v: id === 'true' });
      else tokens.push({ t: 'id', v: id });
      continue;
    }
    throw new Error(`表达式包含不支持的字符: ${ch}`);
  }
  return tokens;
}

function parseExpression(expr) {
  const tokens = tokenizeExpr(expr);
  let pos = 0;
  let nodes = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const bump = () => { if (++nodes > 300) throw new Error('表达式过于复杂'); };
  const expect = (t, v) => {
    const tok = next();
    if (!tok || tok.t !== t || (v !== undefined && tok.v !== v)) throw new Error('表达式语法错误');
    return tok;
  };
  const matchOp = (...ops) => {
    const tok = peek();
    if (tok && tok.t === 'op' && ops.includes(tok.v)) { pos++; return tok.v; }
    return null;
  };

  function ternary() {
    const cond = orExpr();
    if (matchOp('?')) {
      bump();
      const yes = ternary();
      expect('op', ':');
      const no = ternary();
      return { k: 'tern', c: cond, a: yes, b: no };
    }
    return cond;
  }
  function orExpr() {
    let left = andExpr();
    while (matchOp('||')) { bump(); left = { k: 'bin', op: '||', l: left, r: andExpr() }; }
    return left;
  }
  function andExpr() {
    let left = eqExpr();
    while (matchOp('&&')) { bump(); left = { k: 'bin', op: '&&', l: left, r: eqExpr() }; }
    return left;
  }
  function eqExpr() {
    let left = cmpExpr();
    let op;
    while ((op = matchOp('==', '!='))) { bump(); left = { k: 'bin', op, l: left, r: cmpExpr() }; }
    return left;
  }
  function cmpExpr() {
    let left = addExpr();
    let op;
    while ((op = matchOp('<', '<=', '>', '>='))) { bump(); left = { k: 'bin', op, l: left, r: addExpr() }; }
    return left;
  }
  function addExpr() {
    let left = mulExpr();
    let op;
    while ((op = matchOp('+', '-'))) { bump(); left = { k: 'bin', op, l: left, r: mulExpr() }; }
    return left;
  }
  function mulExpr() {
    let left = unary();
    let op;
    while ((op = matchOp('*', '/', '%'))) { bump(); left = { k: 'bin', op, l: left, r: unary() }; }
    return left;
  }
  function unary() {
    const op = matchOp('-', '!');
    if (op) { bump(); return { k: 'un', op, x: unary() }; }
    return power();
  }
  function power() {
    let left = primary();
    if (matchOp('^')) { bump(); left = { k: 'bin', op: '^', l: left, r: unary() }; }
    return left;
  }
  function primary() {
    const tok = peek();
    if (!tok) throw new Error('表达式不完整');
    if (tok.t === 'num' || tok.t === 'bool') { pos++; bump(); return { k: 'lit', v: tok.v }; }
    if (tok.t === 'id') {
      pos++; bump();
      if (peek()?.t === '(') {
        pos++;
        const args = [];
        if (peek()?.t !== ')') {
          args.push(ternary());
          while (peek()?.t === ',') { pos++; args.push(ternary()); }
        }
        expect(')');
        return { k: 'call', name: tok.v, args };
      }
      return { k: 'var', name: tok.v };
    }
    if (tok.t === '(') {
      pos++;
      const inner = ternary();
      expect(')');
      return inner;
    }
    throw new Error(`表达式语法错误: ${tok.v}`);
  }

  const ast = ternary();
  if (pos !== tokens.length) throw new Error('表达式存在多余内容');
  return ast;
}

const SAFE_FUNCS = {
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  abs: x => Math.abs(x),
  round: (x, d = 0) => { const f = Math.pow(10, Math.max(0, Math.min(8, Math.trunc(d)))); return Math.round(x * f) / f; },
  floor: x => Math.floor(x),
  ceil: x => Math.ceil(x),
  sqrt: x => { if (x < 0) throw new Error('sqrt 参数不能为负'); return Math.sqrt(x); },
  clamp: (x, lo, hi) => Math.max(lo, Math.min(hi, x))
};

export function safeEvalExpression(expr, env = {}) {
  const ast = parseExpression(expr);
  let steps = 0;
  const ensureFinite = v => {
    if (typeof v === 'boolean') return v;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('计算结果溢出或无效');
    return v;
  };
  const asNum = v => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('算术运算需要有限数值');
    return v;
  };

  function ev(n) {
    if (++steps > 400) throw new Error('表达式求值步数超限');
    switch (n.k) {
      case 'lit': return n.v;
      case 'var': {
        if (!Object.hasOwn(env, n.name)) throw new Error(`未知变量: ${n.name}`);
        return ensureFinite(env[n.name]);
      }
      case 'un': {
        const x = ev(n.x);
        return n.op === '!' ? !x : ensureFinite(-asNum(x));
      }
      case 'tern': return ev(n.c) ? ev(n.a) : ev(n.b);
      case 'bin': {
        if (n.op === '&&') return Boolean(ev(n.l)) && Boolean(ev(n.r));
        if (n.op === '||') return Boolean(ev(n.l)) || Boolean(ev(n.r));
        const l = ev(n.l);
        const r = ev(n.r);
        if (n.op === '==') return l === r;
        if (n.op === '!=') return l !== r;
        const a = asNum(l);
        const b = asNum(r);
        switch (n.op) {
          case '<': return a < b;
          case '<=': return a <= b;
          case '>': return a > b;
          case '>=': return a >= b;
          case '+': return ensureFinite(a + b);
          case '-': return ensureFinite(a - b);
          case '*': return ensureFinite(a * b);
          case '/': if (b === 0) throw new Error('不能除以 0'); return ensureFinite(a / b);
          case '%': if (b === 0) throw new Error('取模除数不能为 0'); return ensureFinite(a % b);
          case '^': return ensureFinite(Math.pow(a, b));
          default: throw new Error(`不支持的运算符: ${n.op}`);
        }
      }
      case 'call': {
        // Lazy if(cond, a, b)
        if (n.name === 'if') {
          if (n.args.length !== 3) throw new Error('if() 需要 3 个参数');
          return ev(n.args[0]) ? ev(n.args[1]) : ev(n.args[2]);
        }
        if (!Object.hasOwn(SAFE_FUNCS, n.name)) throw new Error(`不支持的函数: ${n.name}`);
        const vals = n.args.map(arg => asNum(ev(arg)));
        return ensureFinite(SAFE_FUNCS[n.name](...vals));
      }
      default:
        throw new Error('未知表达式节点');
    }
  }
  return ev(ast);
}

/**
 * Auto-detect multi-step / multi-round chart series from formula outputs
 * WITHOUT hardcoding any specific domain/model!
 * Examples detected automatically:
 *   - p1..p4 / s1..s4 / i1..i4 ("第1月生产".."第4月生产")
 *   - one/two/three ("首轮净增", "第二轮国内净增", "第三轮国内净增")
 */
function detectSeries(outputs) {
  const stepGroups = new Map(); // seriesLabel -> [{ step, label, baseline, current }]
  const stepNumRe = /^第\s*(\d+)\s*([月天年周轮期])\s*(.+)$/;
  for (const o of outputs) {
    const m = String(o.label || '').match(stepNumRe);
    if (!m) continue;
    const stepIdx = Number(m[1]);
    const unit = m[2];
    const name = m[3].trim();
    if (!stepGroups.has(name)) stepGroups.set(name, { name, unit: o.unit || '', stepUnit: unit, points: [] });
    stepGroups.get(name).points.push({
      step: stepIdx,
      stepLabel: `第${stepIdx}${unit}`,
      id: o.id,
      baseline: typeof o.baseline === 'number' ? o.baseline : null,
      current: typeof o.current === 'number' ? o.current : null
    });
  }
  const multi = [...stepGroups.values()]
    .filter(g => g.points.length >= 2)
    .map(g => ({ ...g, points: g.points.sort((a, b) => a.step - b.step) }));
  if (multi.length > 0) return multi;

  // Detect round-based sequences (首轮/第二轮/第三轮)
  const roundOrder = [
    ['首轮', 1], ['第一轮', 1], ['第1轮', 1],
    ['第二轮', 2], ['第2轮', 2],
    ['第三轮', 3], ['第3轮', 3],
    ['第四轮', 4], ['第4轮', 4]
  ];
  const roundPoints = [];
  for (const o of outputs) {
    const hit = roundOrder.find(([prefix]) => String(o.label || '').includes(prefix));
    if (hit && typeof o.current === 'number') {
      roundPoints.push({
        step: hit[1],
        stepLabel: hit[0],
        id: o.id,
        label: o.label,
        baseline: typeof o.baseline === 'number' ? o.baseline : null,
        current: o.current
      });
    }
  }
  if (roundPoints.length >= 2) {
    return [{
      name: '分轮传递',
      unit: outputs.find(o => o.unit)?.unit || '',
      stepUnit: '轮',
      points: roundPoints.sort((a, b) => a.step - b.step)
    }];
  }
  return [];
}

function runFormulaPass(spec, paramValues) {
  const env = {};
  for (const inp of spec.inputs || []) {
    const raw = Object.hasOwn(paramValues, inp.id) ? paramValues[inp.id] : inp.value;
    let num = Number(raw);
    if (!Number.isFinite(num)) num = Number(inp.value) || 0;
    env[inp.id] = num;
  }
  const results = {};
  const errors = {};
  for (const f of spec.formulas || []) {
    try {
      const val = safeEvalExpression(f.expr, env);
      const rounded = typeof val === 'number' ? round6(val) : val;
      env[f.id] = typeof val === 'number' ? val : (val ? 1 : 0);
      results[f.id] = rounded;
    } catch (err) {
      errors[f.id] = err.message;
      results[f.id] = null;
    }
  }
  return { env, results, errors };
}

export function evaluateFormulaModel(spec, overrides = {}) {
  const basePass = runFormulaPass(spec, {});
  const curPass = runFormulaPass(spec, overrides || {});

  const inputs = (spec.inputs || []).map(inp => {
    const baseVal = Number(inp.value);
    const curVal = Object.hasOwn(overrides || {}, inp.id) ? Number(overrides[inp.id]) : baseVal;
    return {
      ...inp,
      baseline: baseVal,
      current: Number.isFinite(curVal) ? curVal : baseVal,
      changed: Number.isFinite(curVal) && curVal !== baseVal
    };
  });

  const outputs = (spec.formulas || []).map(f => {
    const b = basePass.results[f.id];
    const c = curPass.results[f.id];
    const delta = (typeof b === 'number' && typeof c === 'number') ? round6(c - b) : null;
    return {
      id: f.id,
      label: f.label,
      unit: f.unit || spec.unit || '',
      expr: f.expr,
      baseline: b,
      current: c,
      delta,
      error: curPass.errors[f.id] || null
    };
  });

  return {
    modelKind: 'formula-model',
    title: spec.title || '',
    description: spec.description || '',
    assumptions: spec.assumptions || '',
    unit: spec.unit || '',
    hasChanges: inputs.some(i => i.changed),
    inputs,
    outputs,
    series: detectSeries(outputs),
    errors: curPass.errors
  };
}

export function evaluateBoundaryModel(spec, options = {}) {
  const years = spec.years || [];
  const metrics = spec.metrics || [];
  const entities = spec.entities || [];
  const baseIds = new Set(Array.isArray(options.base) ? options.base : (spec.base || []));
  const scopeIds = new Set(Array.isArray(options.scope) ? options.scope : (spec.scope || []));
  const selectedYear = options.year !== undefined ? Number(options.year) : (spec.year ?? years[years.length - 1]);
  const selectedMetric = options.metric || spec.metric || metrics[0]?.id;

  const yearIdx = Math.max(0, years.indexOf(selectedYear));

  function sumSet(idSet, metricId, yIdx) {
    let total = 0;
    for (const ent of entities) {
      if (!idSet.has(ent.id)) continue;
      const arr = ent.values?.[metricId];
      const v = Array.isArray(arr) ? arr[yIdx] : null;
      if (typeof v === 'number' && Number.isFinite(v)) total += v;
    }
    return round6(total);
  }

  const hasFlip = (a, b) => (a < 0 && b > 0) || (a > 0 && b < 0);

  const currentYearMetrics = metrics.map(m => {
    const a = sumSet(baseIds, m.id, yearIdx);
    const b = sumSet(scopeIds, m.id, yearIdx);
    return {
      id: m.id,
      label: m.label,
      compareSign: Boolean(m.compareSign),
      sourceRef: m.sourceRef || '',
      baseTotal: a,
      scopeTotal: b,
      delta: round6(b - a),
      flipped: Boolean(m.compareSign) && hasFlip(a, b)
    };
  });

  const byYear = years.map((yr, idx) => {
    const perMetric = metrics.map(m => {
      const a = sumSet(baseIds, m.id, idx);
      const b = sumSet(scopeIds, m.id, idx);
      return {
        id: m.id,
        label: m.label,
        baseTotal: a,
        scopeTotal: b,
        delta: round6(b - a),
        flipped: Boolean(m.compareSign) && hasFlip(a, b)
      };
    });
    return {
      year: yr,
      metrics: perMetric,
      flippedMetrics: perMetric.filter(pm => pm.flipped).map(pm => pm.label),
      flipped: perMetric.some(pm => pm.flipped)
    };
  });

  const entityRows = entities.map(ent => ({
    id: ent.id,
    name: ent.name,
    role: ent.role || '',
    inBase: baseIds.has(ent.id),
    inScope: scopeIds.has(ent.id),
    value: ent.values?.[selectedMetric]?.[yearIdx] ?? null,
    valuesByMetric: Object.fromEntries(metrics.map(m => [m.id, ent.values?.[m.id]?.[yearIdx] ?? null]))
  }));

  return {
    modelKind: 'boundary-model',
    title: spec.title || '',
    unit: spec.unit || '',
    edition: spec.edition || '',
    source: spec.source || '',
    note: spec.note || '',
    years,
    metrics,
    selectedYear: years[yearIdx] ?? selectedYear,
    selectedMetric,
    baseIds: [...baseIds],
    scopeIds: [...scopeIds],
    currentYearMetrics,
    anyFlip: currentYearMetrics.some(m => m.flipped),
    byYear,
    entities: entityRows
  };
}

/**
 * GPT's 5-Layer Human Epistemic Clarity Classifier
 * Replaces developer jargon ("document", "live-claim", "formula-model") on primary surfaces.
 */
export function classifyEpistemicLayer(version, surfacing = []) {
  const hasBlockingCorrection = (surfacing || []).some(s => s.kind === 'correction' || s.kind === 'counterexample');
  const repType = version?.representationType || 'document';
  const modelKind = version?.representation?.modelKind;
  const legacyKind = version?.legacyMeta?.itemKind;
  const title = String(version?.title || '');

  if (hasBlockingCorrection || /纠正|反例|推翻|翻案/.test(title)) {
    return {
      layer: 'correction',
      label: '存在生效纠正或反例',
      shortLabel: '纠正与反例',
      tone: 'crimson',
      guidance: '请先阅读顶部的纠正或反例说明，再判断是否采纳下面的原结论。'
    };
  }
  if (repType === 'dataset') {
    return {
      layer: 'empirical',
      label: '一手实测数据',
      shortLabel: '一手实测',
      tone: 'forest',
      guidance: version?.releaseVintage ? `发布批次：${version.releaseVintage}；引申计算前请留意单位与可加性。` : '统计与实测记录；点击任意一行可单独追问或升格为独立对象。'
    };
  }
  if (modelKind === 'formula-model') {
    return {
      layer: 'simulation',
      label: '假设试算模型 · 未采纳',
      shortLabel: '假设试算',
      tone: 'ochre',
      guidance: version?.representation?.spec?.assumptions || '受控假设推演，用于理解变化机制，不直接等同于现实统计。'
    };
  }
  if (modelKind === 'boundary-model') {
    return {
      layer: 'boundary',
      label: '口径与边界对照',
      shortLabel: '口径与边界',
      tone: 'slate',
      guidance: '改变观察或统计范围时，同一组数据可能会翻转正负方向。'
    };
  }
  if (modelKind === 'run') {
    return {
      layer: 'simulation',
      label: '运行快照 · 条件留档',
      shortLabel: '运行快照',
      tone: 'ochre',
      guidance: '记录了特定参数与边界条件下的试算结果，原模型改动后需重新核对。'
    };
  }
  if (repType === 'method-template' || repType === 'mechanism' || legacyKind === 'design' || legacyKind === 'research') {
    return {
      layer: 'explanation',
      label: '机制解释与研究',
      shortLabel: '机制解释',
      tone: 'plum',
      guidance: '结构化解释、比较或跨对象方法；随时可提出反例或切换其他视角审视。'
    };
  }
  if (legacyKind === 'observation' || version?.changeKind === 'promotion' || !version?.title) {
    return {
      layer: 'boundary',
      label: '观察与随手念头',
      shortLabel: '观察留痕',
      tone: 'slate',
      guidance: '从具体情境里留下的原始信号，可继续补充材料与实验逐步长成独立对象。'
    };
  }
  return {
    layer: 'explanation',
    label: '对象导读与解释',
    shortLabel: '对象导读',
    tone: 'plum',
    guidance: '点击任意段落可原地批注、留下疑问，或将其升格为独立研究对象。'
  };
}
