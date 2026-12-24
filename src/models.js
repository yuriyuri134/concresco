(function () {
  'use strict';

  const round = x => Math.round(x * 1e6) / 1e6;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isStr = (v, min = 1, max = 200) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
  const isOptStr = (v, max = 2000) => v === undefined || (typeof v === 'string' && v.length <= max);
  const isHttpUrl = v => typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v);
  const assert = (ok, msg) => { if (!ok) throw Error(msg); };
  const isRef = r => isObj(r) && isStr(r.itemId, 1, 200) && isStr(r.versionId, 1, 200);
  const PAYLOAD_TYPES = ['table', 'state-model', 'boundary-model', 'constraint-flow', 'formula-model', 'query-tool', 'mapping', 'run'];

  // Pure recursive-descent expression parser/evaluator (no eval, no Function).
  function tokenizeExpr(expr) {
    assert(typeof expr === 'string' && expr.trim().length > 0 && expr.length <= 500, '表达式不能为空且须 ≤ 500 字符。');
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
        tokens.push({ t: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', v: ch }); i++; continue;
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
        assert(Number.isFinite(num), '表达式包含无效数值：' + s);
        tokens.push({ t: 'num', v: num }); continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        let id = '';
        while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
        if (id === 'true' || id === 'false') tokens.push({ t: 'bool', v: id === 'true' });
        else tokens.push({ t: 'id', v: id });
        continue;
      }
      throw Error('表达式包含不支持的字符：' + ch);
    }
    return tokens;
  }

  function parseExpression(expr) {
    const tokens = tokenizeExpr(expr);
    let pos = 0;
    let nodes = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const bump = () => { if (++nodes > 256) throw Error('表达式过于复杂。'); };
    const expect = (t, v) => {
      const tok = next();
      assert(tok && tok.t === t && (v === undefined || tok.v === v), '表达式语法错误。');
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
      assert(tok, '表达式不完整。');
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
      throw Error('表达式语法错误：' + tok.v);
    }

    const ast = ternary();
    assert(pos === tokens.length, '表达式存在多余内容。');
    return ast;
  }

  const EXPR_FUNCS = {
    min: { min: 1, max: 16, fn: (...xs) => Math.min(...xs) },
    max: { min: 1, max: 16, fn: (...xs) => Math.max(...xs) },
    abs: { min: 1, max: 1, fn: x => Math.abs(x) },
    round: { min: 1, max: 2, fn: (x, d = 0) => { const f = Math.pow(10, Math.max(0, Math.min(8, Math.trunc(d)))); return Math.round(x * f) / f; } },
    floor: { min: 1, max: 1, fn: x => Math.floor(x) },
    ceil: { min: 1, max: 1, fn: x => Math.ceil(x) },
    sqrt: { min: 1, max: 1, fn: x => { assert(x >= 0, 'sqrt 参数不能为负。'); return Math.sqrt(x); } },
    clamp: { min: 3, max: 3, fn: (x, lo, hi) => Math.max(lo, Math.min(hi, x)) }
  };

  function evaluateAst(ast, env = {}) {
    let steps = 0;
    const ensureFinite = v => {
      if (typeof v === 'boolean') return v;
      assert(typeof v === 'number' && Number.isFinite(v), '表达式计算结果无效或溢出。');
      return v;
    };
    const asNum = v => {
      assert(typeof v === 'number' && Number.isFinite(v), '算术运算需要有限数值。');
      return v;
    };
    function ev(n) {
      if (++steps > 256) throw Error('表达式求值超出步数限制。');
      switch (n.k) {
        case 'lit': return n.v;
        case 'var': {
          if (!Object.hasOwn(env, n.name)) {
            const err = Error('未知变量：' + n.name);
            err.code = 'missing_var';
            throw err;
          }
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
          const l = ev(n.l), r = ev(n.r);
          if (n.op === '==') return l === r;
          if (n.op === '!=') return l !== r;
          const a = asNum(l), b = asNum(r);
          if (n.op === '<') return a < b;
          if (n.op === '<=') return a <= b;
          if (n.op === '>') return a > b;
          if (n.op === '>=') return a >= b;
          if (n.op === '+') return ensureFinite(a + b);
          if (n.op === '-') return ensureFinite(a - b);
          if (n.op === '*') return ensureFinite(a * b);
          if (n.op === '/') { assert(b !== 0, '不能除以 0。'); return ensureFinite(a / b); }
          if (n.op === '%') { assert(b !== 0, '取模除数不能为 0。'); return ensureFinite(a % b); }
          if (n.op === '^') return ensureFinite(Math.pow(a, b));
          throw Error('不支持的运算符：' + n.op);
        }
        case 'call': {
          if (n.name === 'if') {
            assert(n.args.length === 3, 'if 函数需要 3 个参数：if(条件, 真值, 假值)。');
            return ev(n.args[0]) ? ev(n.args[1]) : ev(n.args[2]);
          }
          const spec = Object.hasOwn(EXPR_FUNCS, n.name) ? EXPR_FUNCS[n.name] : null;
          assert(spec, '不支持的函数：' + n.name);
          assert(n.args.length >= spec.min && n.args.length <= spec.max, `函数 ${n.name} 参数个数错误。`);
          const vals = n.args.map(a => asNum(ev(a)));
          return ensureFinite(spec.fn(...vals));
        }
        default: throw Error('无效表达式节点。');
      }
    }
    return ev(ast);
  }

  function evaluateExpression(expr, env = {}) {
    return evaluateAst(parseExpression(expr), env);
  }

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

  function describeStateModel(m, explored = null) {
    const { different, path, checked } = explored || exploreStateModel(m);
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
    const summary = describeStateModel(merged, res);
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
    assert(p.predicate === undefined || (typeof p.predicate === 'string' && p.predicate.length <= 200), '条件谓词须为 ≤ 200 字符。');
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
    let scope = normGroup(override.scope, p.scope);
    const year = p.years.includes(Number(override.year)) ? Number(override.year) : p.year;
    const metric = p.metrics.some(m => m.id === override.metric) ? override.metric : p.metric;
    const yIdx = p.years.indexOf(year);

    const predicate = override.predicate !== undefined
      ? String(override.predicate || '').trim()
      : String(p.predicate || '').trim();
    let matchedIds = null;
    let predicateEmpty = false;
    let predicateError = null;
    if (predicate) {
      if (predicate.length > 200) {
        predicateError = '条件谓词不能超过 200 字符。';
      } else {
        try {
          const ast = parseExpression(predicate);
          const hits = [];
          for (const e of p.entities) {
            const env = { year };
            for (const m of p.metrics) {
              const v = e.values?.[m.id]?.[yIdx];
              if (typeof v === 'number' && Number.isFinite(v)) env[m.id] = v;
            }
            try {
              if (Boolean(evaluateAst(ast, env))) hits.push(e.id);
            } catch (err) {
              if (err.code === 'missing_var') continue;
              throw err;
            }
          }
          matchedIds = hits;
          if (hits.length > 0) scope = hits;
          else predicateEmpty = true;
        } catch (err) {
          predicateError = err.message;
        }
      }
    }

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

    const beforeStats = compareMetrics.map(m => {
      let count = 0;
      let total = 0;
      for (const id of scope) {
        const val = entityMap.get(id)?.values?.[m.id]?.[yIdx];
        if (val !== null && val !== undefined && Number.isFinite(val)) { total += val; count++; }
      }
      return { count, total, rounded: count ? round(total) : null };
    });
    const flips = p.entities.flatMap(e => {
      const has = scopeSet.has(e.id);
      if (has && scope.length === 1) return [];
      const delta = has ? -1 : 1;
      const flipCount = compareMetrics.reduce((acc, m, i) => {
        const b = beforeStats[i];
        if (b.rounded === null) return acc;
        const val = e.values?.[m.id]?.[yIdx];
        const hasVal = val !== null && val !== undefined && Number.isFinite(val);
        const nextCount = b.count + (hasVal ? delta : 0);
        if (!nextCount) return acc;
        const nextRounded = round(b.total + (hasVal ? delta * val : 0));
        return acc + (b.rounded * nextRounded < 0 ? 1 : 0);
      }, 0);
      if (!flipCount) return [];
      const nextScope = has ? scope.filter(id => id !== e.id) : p.entities.map(x => x.id).filter(id => scopeSet.has(id) || id === e.id);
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
    const predicateNote = predicate && matchedIds?.length ? `（条件：${predicate}，命中 ${matchedIds.length} 项）` : '';
    const summary = `${year} 年边界对照${predicateNote}：A「${nameOf(base)}」[${currentYearRow.a.map(v => v ?? '—').join(' / ')}] vs B「${nameOf(scope)}」[${currentYearRow.b.map(v => v ?? '—').join(' / ')}]，${flipLabel}。单位：${p.unit}。`;

    return {
      base, scope, year, metric, predicate, matchedIds, predicateEmpty, predicateError,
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
        for (const ref of chainRefs(pl)) out.push({from:item.id,to:ref.itemId,type:'传导输入'});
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
    let truncated = false;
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
      const vals = [...next.values()];
      if (vals.length > 200) truncated = true;
      rows = vals.slice(0, 200);
    }
    const itemTitle = id => state.items.find(i => i.id === id)?.versions.at(-1)?.title || id;
    return {
      startItemId,
      steps: steps.slice(),
      paths: rows,
      count: rows.length,
      ...(truncated ? { truncated: true } : {}),
      summary: `从「${itemTitle(startItemId)}」出发，经「${steps.join(' → ')}」找到 ${rows.length} 个对象${truncated ? '（已截断至前 200 条）' : ''}。`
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

  const VAR_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/;
  function checkFormulaModel(p) {
    assert(isObj(p) && p.type === 'formula-model', '公式模型格式无效。');
    assert(isStr(p.title, 1, 160), '公式模型标题不能为空。');
    assert(isOptStr(p.description, 2000) && isOptStr(p.unit, 40) && isOptStr(p.assumptions, 4000), '公式模型说明过长。');
    assert(Array.isArray(p.inputs) && p.inputs.length >= 1 && p.inputs.length <= 16, '输入参数须为 1–16 项。');
    assert(Array.isArray(p.formulas) && p.formulas.length >= 1 && p.formulas.length <= 16, '公式须为 1–16 条。');
    const usedIds = new Set();
    const env = {};
    for (const inp of p.inputs) {
      assert(isObj(inp) && typeof inp.id === 'string' && VAR_ID_RE.test(inp.id) && !usedIds.has(inp.id),
        `输入变量 ID 无效或重复：${inp?.id}`);
      assert(isStr(inp.label, 1, 80) && isOptStr(inp.unit, 40), '输入变量名称无效。');
      assert(Number.isFinite(inp.min) && Number.isFinite(inp.max) && inp.min <= inp.max &&
        Number.isFinite(inp.step) && inp.step > 0 && Number.isFinite(inp.value),
        `输入变量「${inp.label}」数值范围无效。`);
      usedIds.add(inp.id);
      env[inp.id] = Math.max(inp.min, Math.min(inp.max, inp.value));
    }
    for (const f of p.formulas) {
      assert(isObj(f) && typeof f.id === 'string' && VAR_ID_RE.test(f.id) && !usedIds.has(f.id),
        `公式 ID 无效或与已有变量冲突：${f?.id}`);
      assert(isStr(f.label, 1, 80) && isStr(f.expr, 1, 500) && isOptStr(f.unit, 40), '公式名称或表达式无效。');
      const val = evaluateExpression(f.expr, env);
      usedIds.add(f.id);
      env[f.id] = val;
    }
    return p;
  }

  // A linked formula converts a change in an upstream output to a net impulse.
  // A[i,j] is the amount required from i per unit of j. Repeated purchases
  // circulate, so stop only when a bound on all remaining rounds is small.
  function chainRefs(p) {
    return p?.type === 'formula-model' && p.chain ? [p.chain.source, p.chain.table] : [];
  }
  function chainSpec(p, state) {
    const c=p.chain;
    assert(isObj(c) && isRef(c.source) && isRef(c.table), '传导需要固定源模型和系数表的版本。');
    const target=p.inputs.find(x=>x.id===c.target), driver=p.formulas.find(x=>x.id===c.driver);
    assert(target?.value===0 && driver && driver.unit && isStr(c.entry,1,100), '传导输入的初值须为 0，输出需标明单位和起点。');
    assert(Array.isArray(c.presets||[]) && (c.presets||[]).length<=12,'情景过多。');
    const resolve=r=>state.items.find(i=>i.id===r.itemId)?.versions.find(v=>v.id===r.versionId);
    const origin=resolve(c.source), matrix=resolve(c.table);
    const src=origin?.payload,t=matrix?.payload;
    assert(src?.type==='formula-model' && !src.chain && t?.type==='table', '请连接独立公式模型和原生系数表的确切版本。');
    const out=src.formulas.find(f=>f.id===c.output);
    assert(out && out.unit && out.unit===target.unit,'上下游变量不存在或单位不符。');
    const n=t.rows.length,offset=t.columns.length-n;
    assert(n>0&&n<=90&&offset>=2&&offset<=7&&t.columns[0].type==='text'&&t.columns.slice(1).every(x=>x.type==='number'),
      '系数表需包含名称、1 至 6 列测量系数，以及按行名排列的方阵。');
    assert(t.rows.every(r => r.slice(1).every(v => typeof v === 'number' && Number.isFinite(v))), '投入产出系数表不能包含缺失值。');
    assert(t.rows.every((r,i)=>r[0]===t.columns[offset+i].name), '方阵列名及顺序必须与首列各行一致。');
    const seed=t.rows.findIndex(r=>r[0]===c.entry);
    assert(seed>=0,'起点未出现在系数表中。');
    const norm=Math.max(...t.rows.map((_,j)=>t.rows.reduce((a,row)=>a+Math.abs(row[offset+j]),0)));
    assert(norm<1,'每列传导系数绝对值之和必须小于 1，无法保证收敛。');
    assert(!c.controls||(Array.isArray(c.controls)&&c.controls.length<=16&&c.controls.every(id=>src.inputs.some(i=>i.id===id))),'请核对上游控件变量名。');
    for(const preset of c.presets||[]){
      assert(isObj(preset)&&isStr(preset.label,1,60),'请填写情景名称。');
      for(const [group,inputs] of [[preset.source,src.inputs],[preset.values,p.inputs.filter(i=>i!==target)]]){
        assert(isObj(group)&&Object.entries(group).every(([id,v])=>inputs.some(x=>x.id===id&&Number.isFinite(v)&&v>=x.min&&v<=x.max)), '情景参数不存在或超界。');
      }
    }
    return {origin,matrix,src,t,n,offset,seed,target,driver,out,norm};
  }
  function transmit(p,params,state) {
    const c=p.chain;
    const {src,t,n,offset,seed,target,driver,out,norm}=chainSpec(p,state);
    const before=evaluateFormulaModel(src),after=evaluateFormulaModel(src,{values:params.source});
    const read=r=>r.outputs.find(o=>o.id===c.output).value;
    const delta=round(read(after)-read(before));
    assert(!Object.hasOwn(params.values||{},target.id),'传导输入由源模型决定。');
    assert(delta>=target.min&&delta<=target.max,'上游变化超出目标输入范围，请先扩展范围。');
    const result=evaluateFormulaModel(p,{values:{...params.values,[target.id]:delta}},true);
    assert(result.outputs.every(o=>Number.isFinite(o.value)), '传导各项须为有限数值。');
    const shock=result.outputs.find(o=>o.id===driver.id).value;
    assert(Number.isFinite(shock),'传导量必须为有限数值。');
    const initial=t.rows.map((_,i)=>i===seed?shock:0);
    const l1=x=>x.reduce((a,b)=>a+Math.abs(b),0);
    const sum=x=>x.reduce((a,b)=>a+b,0);
    const x=initial.slice(), rounds=[shock];
    let term=initial, first=x.map(()=>0),tail=0;
    for(let k=1;k<=512;k++){
      term=t.rows.map(row=>term.reduce((v,z,j)=>v+row[offset+j]*z,0));
      if(k===1)first=term;
      for(let i=0;i<n;i++)x[i]+=term[i];
      rounds.push(round(sum(term)));
      tail=l1(term)*norm/(1-norm);
      if(tail<=Math.max(1,Math.abs(shock))*1e-10)break;
      assert(k<512,'传导在 512 轮内未收敛，拒绝给出合计。');
    }
    const metrics=t.columns.slice(1,offset).map((col,j)=>({
      name:col.name, direct:round(shock*t.rows[seed][j+1]),
      total:round(sum(t.rows.map((r,i)=>r[j+1]*x[i])))
    }));
    const rows=t.rows.map((r,i)=>({name:r[0],direct:initial[i],first:round(first[i]),total:round(x[i]),
      measures:metrics.map((_,j)=>round(r[j+1]*x[i]))}));
    assert(metrics.every(m=>Number.isFinite(m.total)&&Number.isFinite(m.direct))&&rows.every(r=>Number.isFinite(r.total)&&r.measures.every(Number.isFinite)), '传导计算超出数值范围。');
    const unit=driver.unit;
    result.chain={sourceValues:after.values,before:read(before),after:read(after),delta,unit,shock,rounds,tail,
      gross:round(sum(x)),metrics,rows};
    result.summary=`${out.label} ${read(before)} → ${read(after)} ${out.unit}，${driver.label} ${shock} ${unit}。累计流量 ${result.chain.gross} ${unit}。`+
      metrics.map(m=>`${m.name} ${m.total} ${unit}`).join('，')+'。';
    return result;
  }


  function evaluateFormulaModel(p, override = {}, linked = false) {
    assert(!p.chain||linked,'请在工作区中求值，传导需要读取固定版本。');
    checkFormulaModel(p);
    const values = {};
    const env = {};
    const src = isObj(override.values) ? override.values : {};
    for (const inp of p.inputs) {
      const raw = Object.hasOwn(src, inp.id) ? Number(src[inp.id]) : inp.value;
      const clamped = round(Math.max(inp.min, Math.min(inp.max, Number.isFinite(raw) ? raw : inp.value)));
      values[inp.id] = clamped;
      env[inp.id] = clamped;
    }
    const outputs = p.formulas.map(f => {
      const raw = evaluateExpression(f.expr, env);
      const val = typeof raw === 'number' ? round(raw) : raw;
      env[f.id] = raw;
      return { id: f.id, label: f.label, expr: f.expr, value: val, unit: f.unit || '' };
    });
    const outSummary = outputs.map(o => `${o.label} = ${typeof o.value === 'number' ? o.value.toLocaleString('en-US', { maximumFractionDigits: 4 }) : o.value}${o.unit ? ' ' + o.unit : ''}`).join('，');
    const inSummary = p.inputs.map(inp => `${inp.label}=${values[inp.id]}`).join('、');
    return {
      values,
      outputs,
      summary: `${p.title}（${inSummary}）：${outSummary}。`
    };
  }

  function formatPayloadForDiff(p) {
    if (!isObj(p)) return '';
    switch (p.type) {
      case 'state-model':
        return `[状态模型] ${p.caption || ''}\n比较: ${p.pair.map(i => p.rows[i]?.[0]).join(' vs ')}\n操作: ${p.actions.map((a, i) => (p.enabled[i] ? '[开] ' : '[关] ') + a).join('、')}\n` +
          p.rows.map(r => `  ${r[0]} (${r[1]}) -> ${r.slice(2).map(j => p.rows[j]?.[0]).join(', ')}`).join('\n');
      case 'boundary-model':
        return `[自由边界模型] ${p.title} (${p.unit})\n默认参照 A: ${p.base.join(', ')}\n默认观察 B: ${p.scope.join(', ')}\n年份: ${p.year}  口径: ${p.metric}` +
          (p.predicate ? `\n条件谓词: ${p.predicate}` : '') +
          `\n实体(${p.entities.length}): ` + p.entities.map(e => e.name).join('、');
      case 'constraint-flow':
        return `[约束流模型] ${p.title} (${p.unit})\n分组: ${p.groupLabels.join(' / ')}\n已知约束: ${p.useKnown ? '开启' : '关闭'}\n` +
          p.periods.map((pr, i) => `  ${pr.label}: D=${pr.outflow}, R=${pr.inflow}, T=${pr.total}, Z=${pr.knownExtra || 0}, 假设=${p.assumptions[i]}`).join('\n');
      case 'formula-model':
        return `[公式模型] ${p.title}\n输入:\n` +
          p.inputs.map(inp => `  ${inp.id} (${inp.label}) = ${inp.value} [${inp.min}..${inp.max}]`).join('\n') +
          `\n公式:\n` + p.formulas.map(f => `  ${f.id} (${f.label}) = ${f.expr}`).join('\n')+(p.chain?'\n传导设置\n'+JSON.stringify(p.chain,null,2):'');
      case 'query-tool':
        return `[关系查询工具] ${p.title}\n步骤: ${p.steps.join(' → ')}`;
      case 'mapping':
        return `[跨世界映射] ${p.sourceWorld} → ${p.targetWorld}\n` +
          p.correspondences.map(c => `  ${c.from} ↔ ${c.to} [${c.status}]${c.note ? ' · ' + c.note : ''}`).join('\n') +
          `\n前提: ${p.assumptions}\n失效边界: ${p.limits}`;
      case 'run':
        return `[运行快照] ${p.engine} @ ${p.at}\n模型: ${p.modelRef.itemId} (${p.modelRef.versionId})\n摘要: ${p.summary}`;
      default:
        return JSON.stringify(p, null, 2);
    }
  }

  function checkRun(p) {
    assert(isObj(p) && p.type === 'run', '运行快照格式无效。');
    assert(['state-model', 'boundary-model', 'constraint-flow', 'formula-model', 'query-tool'].includes(p.engine), '不支持的运行引擎。');
    assert(isRef(p.modelRef), '运行快照必须绑定 modelRef。');
    if (p.inputRefs !== undefined) {
      assert(Array.isArray(p.inputRefs) && p.inputRefs.length <= 12 && p.inputRefs.every(isRef), 'inputRefs 格式无效。');
    }
    assert(isObj(p.params), '运行参数必须为对象。');
    const checkDepth = (val, depth) => {
      if (depth > 6) return false;
      if (!val || typeof val !== 'object') return true;
      const keys = Object.keys(val);
      if (depth === 0 && keys.length > 64) return false;
      for (let i = 0; i < keys.length; i++) if (!checkDepth(val[keys[i]], depth + 1)) return false;
      return true;
    };
    assert(checkDepth(p.params, 0) && JSON.stringify(p.params).length <= 32_768, '运行参数超出大小或深度限制。');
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
      case 'formula-model': return checkFormulaModel(p);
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
      case 'formula-model': {
        const result = p.chain ? transmit(p,params,state) : evaluateFormulaModel(p, params);
        return { engine: 'formula-model', result, summary: result.summary };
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

  function checkRunFreshness(state, runPayload, spaceId = null, lookups = null) {
    const reasons = [];
    const getItem = id => lookups?.itemsById ? lookups.itemsById.get(id) : state.items.find(i => i.id === id);
    const getSpace = id => lookups?.spacesById ? lookups.spacesById.get(id) : state.spaces.find(s => s.id === id);
    const modelItem = getItem(runPayload?.modelRef?.itemId);
    const currentModelVersionId = modelItem?.versions?.at(-1)?.id || null;
    const space = spaceId ? getSpace(spaceId) : null;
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
      if (!reasons.includes('模型已有新版本')) {
        const savedModel = modelItem.versions.find(v => v.id === runPayload.modelRef.versionId)?.payload;
        const latestModel = modelItem.versions.at(-1)?.payload;
        if (savedModel && latestModel && JSON.stringify(savedModel) !== JSON.stringify(latestModel)) {
          reasons.push('模型规则已变化');
        }
      }
    }

    for (const ir of runPayload?.inputRefs || []) {
      const inp = getItem(ir.itemId);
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
    const queue = [{ id: rootItemId, depth: 0 }];
    const affected = [];
    const staleRuns = [];
    const selfLoops = (state.relations || [])
      .filter(r => r.from === rootItemId && r.to === rootItemId)
      .map(r => ({
        id: r.id,
        type: r.type,
        ...(r.framework !== undefined ? { framework: r.framework } : {}),
        ...(r.conditions !== undefined ? { conditions: r.conditions } : {}),
        ...(r.basis !== undefined ? { basis: r.basis } : {}),
        ...(r.dependency !== undefined ? { dependency: r.dependency } : {})
      }));

    const itemsById = new Map((state.items || []).map(i => [i.id, i]));
    const incoming = new Map();
    const push = (target, itemId, via, dependency = false) => {
      if (!target || !itemId || target === itemId) return;
      if (!incoming.has(target)) incoming.set(target, []);
      incoming.get(target).push({ itemId, via, dependency });
    };

    for (const r of state.relations || []) {
      if (r.dependency === undefined &&
          ['依据', '依赖', '计算依赖（确切版本见结果）', '模型计算结果', '运行依赖', '借用模型', '输入依赖'].includes(r.type)) {
        // Legacy whitelist: the relation direction itself is the dependency
        // direction, i.e. `from` depends on `to`. An explicit dependency
        // mark (true or false) overrides this type-based inference.
        push(r.to, r.from, r.type);
      } else if (r.dependency === true) {
        // Dependency is a property of the relation, not its type: a
        // framework-typed relation (e.g. nipa:consumption) joins impact
        // analysis only when explicitly marked. Default direction matches
        // the whitelist (`from` depends on `to`); flow-typed relations whose
        // arrow points from the depended-upon record to the dependent one
        // (household --consumption--> firm, where the firm depends on the
        // household) declare dependencyDirection 'to-depends-on-from'.
        if (r.dependencyDirection === 'to-depends-on-from') push(r.from, r.to, r.type, true);
        else push(r.to, r.from, r.type, true);
      }
    }
    for (const item of state.items || []) {
      const v0 = item.versions?.[0];
      if (v0?.replyTo?.itemId) push(v0.replyTo.itemId, item.id, '回应');
      for (const v of item.versions || []) {
        const pl = v.payload;
        if (!pl) continue;
        for (const ref of chainRefs(pl)) push(ref.itemId,item.id,'传导输入');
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

    for (let qi = 0; qi < queue.length; qi++) {
      const { id: src, depth } = queue[qi];
      for (const edge of incoming.get(src) || []) {
        if (visited.has(edge.itemId)) continue;
        visited.add(edge.itemId);
        const target = itemsById.get(edge.itemId);
        if (!target) continue;
        const latest = target.versions.at(-1);
        const entry = {
          itemId: target.id,
          versionId: latest.id,
          title: latest.title,
          kind: target.kind,
          via: edge.via,
          ...(edge.dependency ? { dependency: true } : {}),
          fromItemId: src,
          depth: depth + 1,
          payloadType: latest.payload?.type || null
        };
        if (latest.payload?.type === 'run') {
          const fresh = checkRunFreshness(state, latest.payload, null, { itemsById });
          entry.stale = fresh.stale;
          entry.reasons = fresh.reasons;
          if (fresh.stale) staleRuns.push(entry);
        }
        affected.push(entry);
        queue.push({ id: edge.itemId, depth: depth + 1 });
      }
    }

    return { affected, staleRuns, ...(selfLoops.length ? { selfLoops } : {}) };
  }

  function placements(state) {
    const rows = [];
    const itemsById = new Map((state.items || []).map(i => [i.id, i]));
    const openByKey = new Map();
    for (const p of state.proposals || []) {
      if (p.status !== 'open' || p.kind === 'bundle') continue;
      const k = `${p.spaceId}\0${p.itemId}\0${p.base}`;
      if (!openByKey.has(k)) openByKey.set(k, []);
      openByKey.get(k).push(p.id);
    }
    for (const s of state.spaces || []) {
      const head = s.structure?.revisions?.find(r => r.id === s.structure.head);
      const partsByMember = new Map();
      for (const p of head?.parts || []) {
        for (const m of p.members || []) {
          if (!partsByMember.has(m)) partsByMember.set(m, []);
          partsByMember.get(m).push(p.name);
        }
      }
      for (const ref of s.refs || []) {
        const item = itemsById.get(ref.itemId);
        if (!item) continue;
        const ver = item.versions.find(v => v.id === ref.versionId) || item.versions[0];
        const openProposals = openByKey.get(`${s.id}\0${ref.itemId}\0${ref.versionId}`) || [];
        rows.push({
          space: s.name,
          spaceId: s.id,
          itemId: item.id,
          title: ver.title,
          version: ref.versionId,
          versionNumber: item.versions.indexOf(ver) + 1,
          parts: partsByMember.get(ref.itemId) || [],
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
    const modelTypes = new Set(['state-model', 'boundary-model', 'constraint-flow', 'formula-model', 'query-tool']);
    const models = [];
    const queries = [];
    const mappings = [];
    const staleRuns = [];
    const spacesByItem = new Map();
    for (const s of state.spaces || []) {
      const entry = { id: s.id, name: s.name };
      for (const ref of s.refs || []) {
        if (!spacesByItem.has(ref.itemId)) spacesByItem.set(ref.itemId, []);
        spacesByItem.get(ref.itemId).push(entry);
      }
    }
    const relToCount = new Map();
    for (const r of state.relations || []) {
      relToCount.set(r.to, (relToCount.get(r.to) || 0) + 1);
    }
    const modelRefCount = new Map();
    for (const x of state.items || []) {
      const mId = x.versions.at(-1)?.payload?.modelRef?.itemId;
      if (mId) modelRefCount.set(mId, (modelRefCount.get(mId) || 0) + 1);
    }

    const itemsById = new Map((state.items || []).map(i => [i.id, i]));
    for (const item of state.items || []) {
      const latest = item.versions.at(-1);
      const pl = latest?.payload;
      if (!pl) continue;
      const spaces = spacesByItem.get(item.id) || [];
      if (modelTypes.has(pl.type)) {
        const refCount = (relToCount.get(item.id) || 0) + (modelRefCount.get(item.id) || 0);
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
        const fresh = checkRunFreshness(state, pl, null, { itemsById });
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
    evaluateExpression,
    checkFormulaModel,
    evaluateFormulaModel, chainRefs, chainSpec, transmit,
    formatPayloadForDiff,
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
