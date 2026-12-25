import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openV4Store } from '../store.mjs';
import { INITIAL_V4_REVISION } from '../cas.mjs';

test('CAS + SQLite FTS5 dual-layer store: CJK search, chunked dataset, and deterministic rebuild', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-v4-store-test-'));
  try {
    const store = await openV4Store(dir, { autoRebuild: false });

    // Create a large dataset (>1000 rows) to verify chunked CAS sharding
    const bigRows = Array.from({ length: 1250 }, (_, i) => [`R${i}`, i % 2 === 0 ? '制造业' : '电力热力', i * 10]);
    const state = {
      format: 'concresco-v4.0',
      settings: { test: true },
      scopes: [{
        id: 'sc-1',
        name: '测试空间',
        description: '',
        defaultView: 'flow',
        createdAt: '2026-12-25T00:00:00.000Z',
        pointers: [
          { presenceId: 'doc-1', versionId: 'doc-1-v2' },
          { presenceId: 'tbl-big', versionId: 'tbl-big-v1' }
        ],
        structure: { head: null, revisions: [] }
      }],
      presences: [
        {
          id: 'doc-1',
          maturity: 'grounded',
          versions: [
            { id: 'doc-1-v1', parent: null, title: '非金融企业旧版说明', body: '旧版 6 月发布内容', author: 'a', at: '2026-06-11T00:00:00.000Z', representationType: 'document' },
            { id: 'doc-1-v2', parent: 'doc-1-v1', title: '非金融企业净借入新版', body: '工厂扩建与电费变化分析', author: 'a', at: '2026-12-10T00:00:00.000Z', representationType: 'document' }
          ]
        },
        {
          id: 'tbl-big',
          maturity: 'structured',
          versions: [{
            id: 'tbl-big-v1',
            parent: null,
            title: '分片大表测试',
            body: '',
            author: 'a',
            at: '2026-12-25T00:00:00.000Z',
            representationType: 'dataset',
            representation: {
              type: 'dataset',
              keyColumn: 'id',
              columns: [{ name: 'id', type: 'text' }, { name: 'sector', type: 'text' }, { name: 'val', type: 'number' }],
              rows: bigRows,
              stockFlow: 'flow',
              nonAdditive: false
            }
          }]
        }
      ],
      participations: [],
      identityAssertions: [],
      proposals: [],
      workingContexts: [],
      events: [],
      surfacingItems: []
    };

    const { revision } = await store.cas.commit(INITIAL_V4_REVISION, state, { type: 'seed' });
    await store.rebuildIndex(revision, { forceRecreate: true });

    // 1. Trigram CJK >=3 char search distinguishes adopted v2 vs historical v1
    const r3 = store.index.search({ q: '非金融', scopeId: 'sc-1' });
    assert.equal(r3.mode, 'fts5-trigram');
    assert.equal(r3.results.length, 2);
    assert.equal(r3.results[0].versionId, 'doc-1-v2');
    assert.equal(r3.results[0].adoptionState, 'adopted-here');
    assert.equal(r3.results[1].versionId, 'doc-1-v1');
    assert.equal(r3.results[1].adoptionState, 'historical');

    // 2. Short 2-char CJK fallback search works ("工厂", "电费")
    const r2 = store.index.search({ q: '工厂', scopeId: 'sc-1' });
    assert.equal(r2.mode, 'short-query-like');
    assert.ok(r2.results.some(x => x.presenceId === 'doc-1' && x.versionId === 'doc-1-v2'));

    // 3. Large dataset was automatically sharded into CAS rowChunks
    const bigMeta = store.index.getPresence('tbl-big', { scopeId: 'sc-1' });
    assert.equal(bigMeta.activeVersion.representation.rowCount, 1250);
    assert.ok(Array.isArray(bigMeta.activeVersion.representation.rowChunks));
    assert.equal(bigMeta.activeVersion.representation.rows, undefined);

    // 4. Paginated slice & exact rowKey lookup from chunked table
    const slice = await store.queryDatasetRows('tbl-big', 'tbl-big-v1', { offset: 1200, limit: 20 });
    assert.equal(slice.rows.length, 20);
    assert.equal(slice.rows[0].rowKey, 'R1200');
    const one = await store.queryDatasetRows('tbl-big', 'tbl-big-v1', { rowKey: 'R999' });
    assert.equal(one.rows.length, 1);
    assert.equal(one.rows[0].data.val, 9990);

    // 5. Conflict detection on stale CAS base
    await assert.rejects(
      () => store.cas.commit(INITIAL_V4_REVISION, state, { type: 'stale' }),
      err => err.code === 'REVISION_CONFLICT'
    );

    // 6. Delete index.sqlite and deterministically rebuild from CAS
    const beforeCounts = store.index.getCounts();
    store.close();
    unlinkSync(store.index.dbPath);

    const reopened = await openV4Store(dir, { autoRebuild: true });
    assert.deepEqual(reopened.index.getCounts(), beforeCounts);
    assert.equal(reopened.index.search({ q: '非金融', scopeId: 'sc-1' }).results[0].versionId, 'doc-1-v2');
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
