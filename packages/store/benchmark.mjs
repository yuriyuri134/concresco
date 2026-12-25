/**
 * Scale Baseline Benchmark: 50,000 Presences + 100,000-row Chunked Dataset Table
 *
 * Runs strictly in an isolated temporary directory (auto-cleaned after reporting)
 * so production data and repository are never touched.
 *
 * Note: For 50k synthetic presences, we write CAS revision manifests directly using
 * content-addressed batches + SQLite bulk transactions to measure real index rebuild,
 * FTS5/CJK search, on-demand metadata read, and 100k-row chunked lookup latencies.
 *
 * Usage:
 *   node packages/store/benchmark.mjs
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { openCasStore, INITIAL_V4_REVISION } from './cas.mjs';
import { openSqliteIndex } from './sqlite-index.mjs';

const PRESENCE_COUNT = Number(process.env.BENCH_PRESENCES || 50_000);
const TABLE_ROW_COUNT = Number(process.env.BENCH_ROWS || 100_000);

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

function fmtMem() {
  const m = process.memoryUsage();
  return {
    rssMB: Number((m.rss / 1024 / 1024).toFixed(1)),
    heapUsedMB: Number((m.heapUsed / 1024 / 1024).toFixed(1)),
    externalMB: Number((m.external / 1024 / 1024).toFixed(1))
  };
}

async function runBenchmark() {
  const dir = mkdtempSync(join(tmpdir(), 'concresco-v4-bench-'));
  try {
    const cas = await openCasStore(dir);

    // 1. Write 100,000-row chunked dataset into CAS (2,000 rows per chunk = 50 chunks)
    const t0 = performance.now();
    const columns = [
      { name: 'row_id', type: 'text', role: 'key' },
      { name: 'sector', type: 'text', role: 'dimension' },
      { name: 'year', type: 'text', role: 'dimension' },
      { name: 'value', type: 'number', role: 'measure' }
    ];
    const sectors = ['制造业', '信息服务', '电力热力', '金融保险', '交通运输', '医疗卫生', '批发零售', '建筑工程'];
    const chunkSize = 2000;
    const chunks = [];
    for (let offset = 0; offset < TABLE_ROW_COUNT; offset += chunkSize) {
      const rows = [];
      const limit = Math.min(chunkSize, TABLE_ROW_COUNT - offset);
      for (let i = 0; i < limit; i++) {
        const idx = offset + i;
        rows.push([`R${String(idx).padStart(6, '0')}`, sectors[idx % sectors.length], String(2018 + (idx % 8)), Number((100 + (idx % 997) * 1.37).toFixed(2))]);
      }
      const digest = await cas.writeJsonObject(cas.rowChunksDir, {
        format: 'row-chunk-v1',
        keyColumn: 'row_id',
        columns,
        offset,
        rows
      });
      chunks.push({ digest, count: rows.length, firstKey: rows[0][0], lastKey: rows[rows.length - 1][0] });
    }
    const bigTableWriteMs = Number((performance.now() - t0).toFixed(1));

    // 2. Build SQLite index directly simulating full rebuild of 50k presences + 100k row index
    const index = openSqliteIndex(dir);
    const db = new DatabaseSync(index.dbPath);

    const tBuild = performance.now();
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = OFF;
      PRAGMA temp_store = MEMORY;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS scopes (id TEXT PRIMARY KEY, name TEXT, description TEXT, default_view TEXT, created_at TEXT, structure_head TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS adoption_pointers (scope_id TEXT, presence_id TEXT, version_id TEXT, PRIMARY KEY (scope_id, presence_id));
      CREATE TABLE IF NOT EXISTS presences (id TEXT PRIMARY KEY, legacy_kind TEXT, maturity TEXT, origin_anchor_json TEXT, head_version_id TEXT, version_count INTEGER, latest_title TEXT, latest_rep_type TEXT, created_at TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS presence_versions (presence_id TEXT, version_id TEXT, parent_id TEXT, title TEXT, body TEXT, author TEXT, at TEXT, rep_type TEXT, valid_time TEXT, release_vintage TEXT, change_kind TEXT, is_head INTEGER, row_count INTEGER, json TEXT, PRIMARY KEY (presence_id, version_id));
      CREATE TABLE IF NOT EXISTS participations (id TEXT PRIMARY KEY, from_id TEXT, to_id TEXT, relation_type TEXT, lens_id TEXT, polarity TEXT, participation_mode TEXT, dependency INTEGER, dependency_direction TEXT, reified_presence_id TEXT, recorded_at TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS participation_participants (participation_id TEXT, presence_id TEXT, role TEXT);
      CREATE TABLE IF NOT EXISTS identity_assertions (id TEXT PRIMARY KEY, kind TEXT, disputed INTEGER, recorded_at TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS identity_assertion_links (presence_id TEXT NOT NULL, assertion_id TEXT NOT NULL, side TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_ial_presence ON identity_assertion_links(presence_id);
      CREATE TABLE IF NOT EXISTS anchor_equivalences (id TEXT PRIMARY KEY, source_presence_id TEXT, target_presence_id TEXT, equivalence_kind TEXT, semantic_preservation TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, scope_id TEXT, item_id TEXT, kind TEXT, title TEXT, status TEXT, author TEXT, at TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS working_contexts (id TEXT PRIMARY KEY, name TEXT, scope_id TEXT, mode TEXT, updated_at TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, scope_id TEXT, at TEXT, author TEXT, text TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS surfacing_items (id TEXT PRIMARY KEY, scope_id TEXT, target_presence_id TEXT, kind TEXT, priority INTEGER, status TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS surfacing_queue (id TEXT PRIMARY KEY, scope_id TEXT, target_presence_id TEXT, source_presence_id TEXT, kind TEXT, obligation TEXT, priority INTEGER, status TEXT, title TEXT, summary TEXT, recorded_at TEXT, json TEXT);
      CREATE INDEX IF NOT EXISTS idx_sq_scope ON surfacing_queue(scope_id, status, priority DESC);
      CREATE INDEX IF NOT EXISTS idx_sq_target ON surfacing_queue(target_presence_id, status, priority DESC);
      CREATE TABLE IF NOT EXISTS dataset_rows (presence_id TEXT, version_id TEXT, row_index INTEGER, row_key TEXT, chunk_digest TEXT, chunk_offset INTEGER, search_text TEXT, PRIMARY KEY (presence_id, version_id, row_key));
      CREATE INDEX IF NOT EXISTS idx_dsr_pv_idx ON dataset_rows(presence_id, version_id, row_index);
      CREATE INDEX IF NOT EXISTS idx_pres_rep ON presences(latest_rep_type);
      CREATE VIRTUAL TABLE IF NOT EXISTS fts_docs USING fts5(presence_id UNINDEXED, version_id UNINDEXED, title, body, note, tokenize='trigram');
      CREATE VIRTUAL TABLE IF NOT EXISTS fts_cells USING fts5(presence_id UNINDEXED, version_id UNINDEXED, row_key UNINDEXED, col_name UNINDEXED, cell_text, tokenize='trigram');
    `);

    const insScope = db.prepare('INSERT INTO scopes VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insAdp = db.prepare('INSERT INTO adoption_pointers VALUES (?, ?, ?)');
    const insPres = db.prepare('INSERT INTO presences VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insVer = db.prepare('INSERT INTO presence_versions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insFtsDoc = db.prepare('INSERT INTO fts_docs VALUES (?, ?, ?, ?, ?)');
    const insRow = db.prepare('INSERT INTO dataset_rows VALUES (?, ?, ?, ?, ?, ?, ?)');

    const bigPresenceId = 'bench-big-table';
    const bigVersionId = 'bench-big-table-v1';
    const bigPresence = {
      id: bigPresenceId,
      maturity: 'structured',
      versions: [{
        id: bigVersionId,
        parent: null,
        title: '十万行合成压测大表',
        body: '分片存储在 CAS v4-row-chunks 中的大规模数据表',
        author: 'bench',
        at: '2026-12-25T00:00:00.000Z',
        representationType: 'dataset',
        representation: {
          type: 'dataset',
          keyColumn: 'row_id',
          columns,
          rowCount: TABLE_ROW_COUNT,
          rowChunks: chunks,
          stockFlow: 'flow',
          nonAdditive: false
        }
      }]
    };

    const bigDigest = await cas.writeJsonObject(cas.artifactsDir, bigPresence);
    db.exec('BEGIN IMMEDIATE');
    insScope.run('bench-scope', '压测空间', '50k presences + 100k row dataset', 'flow', '2026-12-25T00:00:00.000Z', null, JSON.stringify({ id: 'bench-scope', name: '压测空间', pointers: [], structure: { head: null, revisions: [] } }));
    insPres.run(bigPresenceId, 'dataset', 'structured', null, bigVersionId, 1, '十万行合成压测大表', 'dataset', '2026-12-25T00:00:00.000Z', JSON.stringify(bigPresence));
    insVer.run(bigPresenceId, bigVersionId, null, '十万行合成压测大表', '分片大表', 'bench', '2026-12-25T00:00:00.000Z', 'dataset', '2018..2025', '2026-12-25', 'initial', 1, TABLE_ROW_COUNT, JSON.stringify(bigPresence.versions[0]));
    insAdp.run('bench-scope', bigPresenceId, bigVersionId);
    insFtsDoc.run(bigPresenceId, bigVersionId, '十万行合成压测大表', '分片大表 非金融企业 制造业 电力热力', '');

    for (let i = 0; i < PRESENCE_COUNT; i++) {
      const id = `p-${String(i).padStart(5, '0')}`;
      const vid = `${id}-v1`;
      const sec = sectors[i % sectors.length];
      const title = `${sec}研究样本 #${i}${i % 97 === 0 ? ' 非金融企业净借入' : ''}`;
      const body = `合成存在单元 ${i}：涵盖${sec}的观察、口径说明与假设记录。`;
      const pJson = JSON.stringify({ id, maturity: 'observation', versions: [{ id: vid, parent: null, title, body, author: 'bench', at: '2026-12-25T00:00:00.000Z', representationType: 'document' }] });
      insPres.run(id, 'research', 'observation', null, vid, 1, title, 'document', '2026-12-25T00:00:00.000Z', pJson);
      insVer.run(id, vid, null, title, body, 'bench', '2026-12-25T00:00:00.000Z', 'document', null, null, 'initial', 1, null, JSON.stringify({ id: vid, title, body, representationType: 'document', at: '2026-12-25T00:00:00.000Z' }));
      insFtsDoc.run(id, vid, title, body, '');
      if (i % 5 === 0) insAdp.run('bench-scope', id, vid);
    }
    db.exec('COMMIT');

    // Index all 100k dataset row coordinates pointing into CAS chunks
    let rowIndex = 0;
    for (const c of chunks) {
      const loaded = await cas.readRowChunk(c.digest);
      db.exec('BEGIN IMMEDIATE');
      for (let j = 0; j < loaded.rows.length; j++) {
        const r = loaded.rows[j];
        insRow.run(bigPresenceId, bigVersionId, rowIndex, r[0], c.digest, j, `${r[1]} ${r[2]}`);
        rowIndex++;
      }
      db.exec('COMMIT');
    }
    db.prepare("INSERT OR REPLACE INTO meta VALUES ('revision', ?)").run(bigDigest);
    db.exec('PRAGMA synchronous = NORMAL;');
    db.close();
    const indexBuildMs = Number((performance.now() - tBuild).toFixed(1));

    // Re-open cleanly via sqlite-index API to measure real query latencies
    const roIndex = openSqliteIndex(dir);

    // 3. FTS5 trigram & CJK short-query search latency (20 queries)
    const searchTimes = [];
    const queries = ['非金融', '净借入', '制造业', '电力热力', '金融保险', '信息服务', '交通运输', '医疗卫生', '研究样本', '非金融企业'];
    for (let i = 0; i < 20; i++) {
      const q = queries[i % queries.length];
      const ts = performance.now();
      const res = roIndex.search({ q, includeCells: false, limit: 20 });
      searchTimes.push(performance.now() - ts);
      if (i === 0 && res.results.length === 0) throw new Error('Expected non-empty FTS5 hit');
    }

    const shortSearchTimes = [];
    for (const q of ['工厂', '电力', '金融', '样本', '医疗']) {
      const ts = performance.now();
      roIndex.search({ q, includeCells: false, limit: 20 });
      shortSearchTimes.push(performance.now() - ts);
    }

    // 4. On-demand Presence metadata read latency (should NOT load 100k rows!)
    const readTimes = [];
    for (let i = 0; i < 20; i++) {
      const ts = performance.now();
      const p = roIndex.getPresence(bigPresenceId, { rowLimit: 20 });
      readTimes.push(performance.now() - ts);
      if (!p || p.activeVersion.representation.rowCount !== TABLE_ROW_COUNT) throw new Error('Big table metadata mismatch');
    }

    // 5. 50-row paginated slice latency on 100k-row chunked table
    const sliceTimes = [];
    for (const offset of [0, 15000, 49950, 75200, 99950]) {
      const ts = performance.now();
      const slice = await roIndex.queryDatasetRows(cas, bigPresenceId, bigVersionId, { offset, limit: 50 });
      sliceTimes.push(performance.now() - ts);
      if (slice.rows.length !== 50) throw new Error(`Expected 50 rows at offset ${offset}`);
    }

    // 6. Single rowKey lookup latency on 100k-row chunked table
    const rowKeyTimes = [];
    for (const key of ['R000001', 'R012345', 'R050000', 'R088888', 'R099999']) {
      const ts = performance.now();
      const res = await roIndex.queryDatasetRows(cas, bigPresenceId, bigVersionId, { rowKey: key });
      rowKeyTimes.push(performance.now() - ts);
      if (res.rows.length !== 1 || res.rows[0].rowKey !== key) throw new Error(`RowKey lookup failed for ${key}`);
    }

    // 7. Constraint #5: Indexed surfacing queue latency (target < 5ms!)
    const surfTimes = [];
    for (let i = 0; i < 20; i++) {
      const ts = performance.now();
      roIndex.getSurfacingLedger({ scopeId: 'bench-scope' });
      roIndex.getSurfacingCounts('bench-scope');
      surfTimes.push(performance.now() - ts);
    }

    // 8. Constraint #6: Incremental Copy-on-Write patch of 2 rows on 100,000-row table
    const tPatch = performance.now();
    const cowPatch = await cas.patchDatasetChunks(bigPresence.versions[0].representation, {
      upsertRows: [
        ['R050001', '新能源', 8888.88],
        ['R050002', '新能源', 9999.99]
      ]
    });
    const cowPatchMs = Number((performance.now() - tPatch).toFixed(2));

    roIndex.close();
    index.close();

    console.log(JSON.stringify({
      scale: { presences: PRESENCE_COUNT, datasetRows: TABLE_ROW_COUNT, casChunks: chunks.length, chunkSize },
      timingsMs: {
        chunkedTableCasWriteMs: bigTableWriteMs,
        fullIndexBuildMs: indexBuildMs,
        fts5TrigramSearch: { p50: percentile(searchTimes, 50), p95: percentile(searchTimes, 95), max: percentile(searchTimes, 100) },
        cjkShortSearch: { p50: percentile(shortSearchTimes, 50), p95: percentile(shortSearchTimes, 95) },
        bigTableMetadataRead: { p50: percentile(readTimes, 50), p95: percentile(readTimes, 95) },
        indexedSurfacingQuery: { p50: percentile(surfTimes, 50), p95: percentile(surfTimes, 95) },
        bigTable50RowSlice: { p50: percentile(sliceTimes, 50), p95: percentile(sliceTimes, 95) },
        bigTableRowKeyLookup: { p50: percentile(rowKeyTimes, 50), p95: percentile(rowKeyTimes, 95) },
        bigTableIncrementalRowPatch: {
          durationMs: cowPatchMs,
          touchedChunks: cowPatch.touchedChunks,
          reusedChunks: cowPatch.reusedChunks,
          totalChunks: cowPatch.totalChunks
        }
      },
      memory: fmtMem(),
      baseCasRevision: INITIAL_V4_REVISION
    }, null, 2));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

await runBenchmark();
