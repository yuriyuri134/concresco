import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { openStore } from '../../../runtime/store.js';
import {
  safeEvalExpression,
  evaluateFormulaModel,
  evaluateBoundaryModel,
  classifyEpistemicLayer
} from '../model-runner.mjs';

const BACKUP_V3_DIR = 'C:\\Users\\lnp\\.concresco\\backups\\pre-v4-m0-20261225';

test('M2 safeEvalExpression supports arithmetic, ternary, if/min/max/abs/pow and blocks code injection', () => {
  assert.equal(safeEvalExpression('a + b * 2', { a: 3, b: 4 }), 11);
  assert.equal(safeEvalExpression('if(period >= 1, low, 100)', { period: 0, low: 60 }), 100);
  assert.equal(safeEvalExpression('if(period >= 1, low, 100)', { period: 2, low: 60 }), 60);
  assert.equal(safeEvalExpression('period >= 2 ? max(x, 10) : min(x, 5)', { period: 2, x: 4 }), 10);
  assert.equal(safeEvalExpression('period >= 2 ? max(x, 10) : min(x, 5)', { period: 1, x: 9 }), 5);
  assert.equal(safeEvalExpression('abs(-7) + round(2.6) + 2 ^ 3', {}), 18);
  assert.equal(Boolean(safeEvalExpression('!(a > 5) && b == 2', { a: 3, b: 2 })), true);

  assert.throws(() => safeEvalExpression('process.exit(1)', {}));
  assert.throws(() => safeEvalExpression('constructor', {}));
  assert.throws(() => safeEvalExpression('__proto__', {}));
  assert.throws(() => safeEvalExpression('(() => 1)()', {}));
});

test('M2 classifyEpistemicLayer separates all 5 GPT human epistemic layers', () => {
  assert.equal(classifyEpistemicLayer({ representationType: 'document' }, [{ kind: 'correction' }]).layer, 'correction');
  assert.equal(classifyEpistemicLayer({ representationType: 'model', representation: { modelKind: 'formula-model' } }, []).layer, 'simulation');
  assert.equal(classifyEpistemicLayer({ representationType: 'model', representation: { modelKind: 'boundary-model' } }, []).layer, 'boundary');
  assert.equal(classifyEpistemicLayer({ representationType: 'dataset', representation: { type: 'dataset' } }, []).layer, 'empirical');
  assert.equal(classifyEpistemicLayer({ representationType: 'mechanism', title: '为什么会出现库存周期' }, []).layer, 'explanation');
});

test('M2 executes ALL 10 real formula-models and BOTH real boundary-models from backup', { skip: !existsSync(BACKUP_V3_DIR) }, async () => {
  const v3Store = await openStore(BACKUP_V3_DIR);
  const rev = await v3Store.currentRevision();
  const { state } = await v3Store.readRevisionFrozen(rev);

  const formulaModels = [];
  const boundaryModels = [];
  for (const item of state.items || []) {
    const latest = item.versions?.[item.versions.length - 1];
    const pl = latest?.payload;
    if (pl?.type === 'formula-model') formulaModels.push({ id: item.id, title: latest.title, spec: pl });
    if (pl?.type === 'boundary-model') boundaryModels.push({ id: item.id, title: latest.title, spec: pl });
  }

  assert.ok(formulaModels.length >= 10, `Expected >= 10 real formula-models, got ${formulaModels.length}`);
  assert.ok(boundaryModels.length >= 2, `Expected >= 2 real boundary-models, got ${boundaryModels.length}`);

  for (const fm of formulaModels) {
    const ev = evaluateFormulaModel(fm.spec, {});
    assert.ok(ev.outputs.length > 0, `Formula model ${fm.id} (${fm.title}) produced no outputs`);
    for (const o of ev.outputs) {
      assert.equal(o.error, null, `Formula model ${fm.id} (${fm.title}) output ${o.id} errored: ${o.error}`);
      assert.equal(typeof o.baseline, 'number', `Formula model ${fm.id} output ${o.id} baseline not numeric`);
      assert.ok(Number.isFinite(o.baseline), `Formula model ${fm.id} output ${o.id} baseline not finite`);
    }
  }

  // Explicitly test GPT's 4-month auto inventory model (1f93300e) with parameter change
  const autoInv = formulaModels.find(m => m.id.startsWith('1f93300e'));
  assert.ok(autoInv, 'Auto inventory model 1f93300e should exist in backup');
  const firstInput = autoInv.spec.inputs[0];
  const autoBase = evaluateFormulaModel(autoInv.spec, {});
  const autoMod = evaluateFormulaModel(autoInv.spec, { [firstInput.id]: firstInput.max ?? Number(firstInput.default ?? 0) + 20 });
  assert.ok(autoMod.outputs.some((o, idx) => o.current !== autoBase.outputs[idx].current), 'Changing auto inventory input should change outputs');
  assert.ok(autoMod.series.length > 0, 'Auto inventory model should auto-detect multi-period series[] for charting');

  // Execute all boundary models
  for (const bm of boundaryModels) {
    const ev = evaluateBoundaryModel(bm.spec, {});
    assert.ok(ev.currentYearMetrics.length > 0, `Boundary model ${bm.id} (${bm.title}) produced no metrics`);
    assert.ok(ev.entities.length > 0, `Boundary model ${bm.id} (${bm.title}) produced no entities`);
  }

  // Explicitly test 51-state electricity boundary model (a331b4ee) toggling California flips/changes totals
  const elecBorder = boundaryModels.find(m => m.id.startsWith('a331b4ee'));
  assert.ok(elecBorder, '51-state electricity boundary model a331b4ee should exist in backup');
  const caEntity = elecBorder.spec.entities.find(e => /加利福尼亚|california|加州/i.test(`${e.id} ${e.name}`));
  assert.ok(caEntity, 'California entity should exist in 51-state model');
  const elecBase = evaluateBoundaryModel(elecBorder.spec, {});
  const nextScope = elecBase.scopeIds.includes(caEntity.id)
    ? elecBase.scopeIds.filter(id => id !== caEntity.id)
    : [...elecBase.scopeIds, caEntity.id];
  const elecToggled = evaluateBoundaryModel(elecBorder.spec, { scope: nextScope });
  assert.ok(
    elecToggled.currentYearMetrics.some((m, idx) => m.scopeTotal !== elecBase.currentYearMetrics[idx].scopeTotal),
    'Toggling California should change scope totals in 51-state boundary model'
  );
});
