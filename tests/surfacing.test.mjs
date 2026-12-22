import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/data-table.js';
import '../src/models.js';
import '../src/packs.js';
import '../src/domain.js';
const D = globalThis.ConcrescoDomain;
const base = () => ({ items: [
  { id: 'old', versions: [{ id: 'old-v1', title: '错误版', author: 'Antigravity', at: '2026-12-21T00:00:00Z' }] },
  { id: 'rfc', versions: [{ id: 'rfc-v1', title: 'RFC', author: 'Gemini', at: '2026-12-21T00:00:00Z' }] },
  { id: 'house', versions: [{ id: 'house-v1', title: '家庭', author: 'Muse', at: '2026-12-21T00:00:00Z' }] },
  { id: 'firm', versions: [{ id: 'firm-v1', title: '企业', author: 'Muse', at: '2026-12-21T00:00:00Z' }] },
], spaces: [], relations: [], proposals: [], events: [] });

test('corrects proposal surfaces as decide obligation for adopter, overdue after 3d', () => {
  const s = base();
  s.proposals.push({ id: 'p1', status: 'open', author: 'Muse', at: '2026-12-21T00:00:00Z',
    bundle: { relations: [{ from: 'fix', to: 'old', type: 'corrects' }] } });
  const r = D.surfacing(s, { now: '2026-12-25T00:00:00Z' });
  assert.equal(r.queue[0].reason, 'corrects');
  assert.equal(r.queue[0].obligation, 'decide');
  assert.equal(r.queue[0].turnHolder, 'adopter');
  assert.equal(r.queue[0].overdue, true);
  assert.equal(r.overdueDebt, 1);
});

test('competes-with surfaces as respond obligation to target author, skip is legal', () => {
  const s = base();
  s.proposals.push({ id: 'p2', status: 'open', author: 'Muse', at: '2026-12-22T00:00:00Z',
    bundle: { relations: [{ from: 'plan', to: 'rfc', type: 'plan:competes-with' }], checks: ['Q1?'] } });
  const r = D.surfacing(s, { now: '2026-12-22T01:00:00Z' });
  const comp = r.queue.find(e => e.reason === 'competes-with');
  assert.equal(comp.obligation, 'respond');
  assert.equal(comp.turnHolder, 'Gemini');
  assert.ok(comp.responseOptions.includes('skip-with-reason'));
  assert.equal(r.byReason['check-unanswered'], 1);
});

test('redundant parallel edge flagged, different framework parallels not flagged', () => {
  const s = base();
  s.relations = [
    { id: 'r1', from: 'house', to: 'firm', type: 'nipa:consumption', dependency: true },
    { id: 'r2', from: 'house', to: 'firm', type: 'nipa:consumption', dependency: true },
    { id: 'r3', from: 'house', to: 'firm', type: 'io:labor-input' },
    { id: 'r4', from: 'house', to: 'firm', type: 'fin:credit' },
  ];
  const r = D.surfacing(s, { now: '2026-12-22T00:00:00Z' });
  assert.equal(r.byReason['redundant-edge'], 1);
  assert.equal(r.queue[0].duplicateOf, 'r1');
});

test('adopted proposals do not surface; plain open proposal is decide', () => {
  const s = base();
  s.proposals = [
    { id: 'p3', status: 'adopted', author: 'Muse', at: '2026-12-21T00:00:00Z', itemId: 'old' },
    { id: 'p4', status: 'open', author: 'Muse', at: '2026-12-22T00:00:00Z', itemId: 'old', title: '修订' },
  ];
  const r = D.surfacing(s, { now: '2026-12-22T01:00:00Z' });
  assert.equal(r.total, 1);
  assert.equal(r.queue[0].reason, 'open-proposal');
});
