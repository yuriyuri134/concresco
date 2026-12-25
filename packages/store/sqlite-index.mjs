/**
 * Concresco v4 Embedded Persistence Index — SQLite + FTS5 (node:sqlite)
 *
 * Opt 5: CJK-Native search using FTS5 `tokenize='trigram'` for >=3-char queries PLUS
 *        indexed LIKE/INSTR fallback for 1–2 char CJK terms (e.g. "工厂", "电费", "GDP").
 * Opt 6: Dataset rows indexed by `(presence_id, version_id, row_key)` with direct chunk
 *        coordinates so querying 1 row or 50 rows of a 100k-row table never loads the table.
 *
 * Strictly rebuildable: deleting `index.sqlite` and calling rebuildFromCas() reproduces
 * identical query results deterministically from the CAS authority layer.
 */

import { DatabaseSync } from 'node:sqlite';
import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { extractRowKey, rowToObject } from '../core/anchor.mjs';
import { computeFourTierImpact, projectSurfacingLedger, resolveIdentityLineage } from '../core/truth.mjs';
import { formatConcrescoUri, formatDecodedConcrescoUri, formatHumanAnchorLabel } from '../core/uri.mjs';

const INDEX_FILE = 'index.sqlite';
const MAX_INLINE_CELL_FTS = 10_000; // index cells in FTS for normal tables; large chunked tables use row_key + LIKE

function createSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;

    DROP TABLE IF EXISTS meta;
    DROP TABLE IF EXISTS scopes;
    DROP TABLE IF EXISTS adoption_pointers;
    DROP TABLE IF EXISTS presences;
    DROP TABLE IF EXISTS presence_versions;
    DROP TABLE IF EXISTS participations;
    DROP TABLE IF EXISTS participation_participants;
    DROP TABLE IF EXISTS identity_assertions;
    DROP TABLE IF EXISTS identity_assertion_links;
    DROP TABLE IF EXISTS anchor_equivalences;
    DROP TABLE IF EXISTS proposals;
    DROP TABLE IF EXISTS working_contexts;
    DROP TABLE IF EXISTS events;
    DROP TABLE IF EXISTS surfacing_items;
    DROP TABLE IF EXISTS surfacing_queue;
    DROP TABLE IF EXISTS dataset_rows;
    DROP TABLE IF EXISTS fts_docs;
    DROP TABLE IF EXISTS fts_cells;

    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE scopes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      default_view TEXT,
      created_at TEXT,
      structure_head TEXT,
      json TEXT NOT NULL
    );

    CREATE TABLE adoption_pointers (
      scope_id TEXT NOT NULL,
      presence_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      PRIMARY KEY (scope_id, presence_id)
    );
    CREATE INDEX idx_adp_presence ON adoption_pointers(presence_id);

    CREATE TABLE presences (
      id TEXT PRIMARY KEY,
      legacy_kind TEXT,
      maturity TEXT,
      origin_anchor_json TEXT,
      head_version_id TEXT,
      version_count INTEGER NOT NULL DEFAULT 0,
      latest_title TEXT,
      latest_rep_type TEXT,
      created_at TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_pres_rep ON presences(latest_rep_type);
    CREATE INDEX idx_pres_kind ON presences(legacy_kind);

    CREATE TABLE presence_versions (
      presence_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      parent_id TEXT,
      title TEXT,
      body TEXT,
      author TEXT,
      at TEXT,
      rep_type TEXT,
      valid_time TEXT,
      release_vintage TEXT,
      change_kind TEXT,
      is_head INTEGER NOT NULL DEFAULT 0,
      row_count INTEGER,
      json TEXT NOT NULL,
      PRIMARY KEY (presence_id, version_id)
    );
    CREATE INDEX idx_pv_at ON presence_versions(at);
    CREATE INDEX idx_pv_vintage ON presence_versions(release_vintage);

    CREATE TABLE participations (
      id TEXT PRIMARY KEY,
      from_id TEXT,
      to_id TEXT,
      relation_type TEXT,
      lens_id TEXT,
      polarity TEXT,
      participation_mode TEXT,
      dependency INTEGER NOT NULL DEFAULT 0,
      dependency_direction TEXT,
      reified_presence_id TEXT,
      recorded_at TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_part_from ON participations(from_id);
    CREATE INDEX idx_part_to ON participations(to_id);
    CREATE INDEX idx_part_mode ON participations(participation_mode);

    CREATE TABLE participation_participants (
      participation_id TEXT NOT NULL,
      presence_id TEXT NOT NULL,
      role TEXT NOT NULL
    );
    CREATE INDEX idx_pp_presence ON participation_participants(presence_id);
    CREATE INDEX idx_pp_part ON participation_participants(participation_id);

    CREATE TABLE identity_assertions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      disputed INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT,
      json TEXT NOT NULL
    );

    CREATE TABLE identity_assertion_links (
      presence_id TEXT NOT NULL,
      assertion_id TEXT NOT NULL,
      side TEXT NOT NULL
    );
    CREATE INDEX idx_ial_presence ON identity_assertion_links(presence_id);

    CREATE TABLE anchor_equivalences (
      id TEXT PRIMARY KEY,
      source_presence_id TEXT NOT NULL,
      target_presence_id TEXT NOT NULL,
      equivalence_kind TEXT NOT NULL,
      semantic_preservation TEXT NOT NULL,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_ae_src ON anchor_equivalences(source_presence_id);
    CREATE INDEX idx_ae_tgt ON anchor_equivalences(target_presence_id);

    CREATE TABLE proposals (
      id TEXT PRIMARY KEY,
      scope_id TEXT,
      item_id TEXT,
      kind TEXT,
      title TEXT,
      status TEXT,
      author TEXT,
      at TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_prop_scope ON proposals(scope_id, status);

    CREATE TABLE working_contexts (
      id TEXT PRIMARY KEY,
      name TEXT,
      scope_id TEXT,
      mode TEXT,
      updated_at TEXT,
      json TEXT NOT NULL
    );

    CREATE TABLE events (
      id TEXT PRIMARY KEY,
      scope_id TEXT,
      at TEXT,
      author TEXT,
      text TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_evt_scope ON events(scope_id, at);

    CREATE TABLE surfacing_items (
      id TEXT PRIMARY KEY,
      scope_id TEXT,
      target_presence_id TEXT,
      kind TEXT,
      priority INTEGER,
      status TEXT,
      json TEXT NOT NULL
    );

    CREATE TABLE surfacing_queue (
      id TEXT PRIMARY KEY,
      scope_id TEXT,
      target_presence_id TEXT,
      source_presence_id TEXT,
      kind TEXT NOT NULL,
      obligation TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      title TEXT NOT NULL,
      summary TEXT,
      recorded_at TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX idx_sq_scope ON surfacing_queue(scope_id, status, priority DESC);
    CREATE INDEX idx_sq_target ON surfacing_queue(target_presence_id, status, priority DESC);
    CREATE INDEX idx_sq_source ON surfacing_queue(source_presence_id, status, priority DESC);

    CREATE TABLE dataset_rows (
      presence_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      row_index INTEGER NOT NULL,
      row_key TEXT NOT NULL,
      chunk_digest TEXT,
      chunk_offset INTEGER,
      search_text TEXT,
      PRIMARY KEY (presence_id, version_id, row_key)
    );
    CREATE INDEX idx_dsr_pv_idx ON dataset_rows(presence_id, version_id, row_index);

    CREATE VIRTUAL TABLE fts_docs USING fts5(
      presence_id UNINDEXED,
      version_id UNINDEXED,
      title,
      body,
      note,
      tokenize='trigram'
    );

    CREATE VIRTUAL TABLE fts_cells USING fts5(
      presence_id UNINDEXED,
      version_id UNINDEXED,
      row_key UNINDEXED,
      col_name UNINDEXED,
      cell_text,
      tokenize='trigram'
    );
  `);
}

function escapeTrigramQuery(q) {
  return `"${String(q).replace(/"/g, '""')}"`;
}

export function openSqliteIndex(directory) {
  const dbPath = join(directory, INDEX_FILE);
  let db = new DatabaseSync(dbPath);

  function close() {
    try { db.close(); } catch {}
  }

  function hasSchema() {
    try {
      const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='meta'").get();
      return Boolean(row);
    } catch {
      return false;
    }
  }

  function getIndexedRevision() {
    if (!hasSchema()) return null;
    try {
      const row = db.prepare("SELECT value FROM meta WHERE key = 'revision'").get();
      return row?.value || null;
    } catch {
      return null;
    }
  }

  function recreateFile() {
    close();
    for (const suffix of ['', '-wal', '-shm']) {
      const p = dbPath + suffix;
      if (existsSync(p)) {
        try { unlinkSync(p); } catch {}
      }
    }
    db = new DatabaseSync(dbPath);
  }

  /**
   * Deterministic full rebuild from the CAS authority layer.
   * For huge datasets (>100k rows), reads row chunks sequentially so RAM stays bounded.
   */
  async function rebuildFromCas(casStore, targetRevision = null, { indexRowText = true, forceRecreate = false } = {}) {
    const rev = targetRevision || await casStore.currentRevision();
    if (forceRecreate) recreateFile();
    const { state } = await casStore.readRevision(rev);

    createSchema(db);
    const insMeta = db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)');
    const insScope = db.prepare('INSERT INTO scopes(id, name, description, default_view, created_at, structure_head, json) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insAdp = db.prepare('INSERT OR REPLACE INTO adoption_pointers(scope_id, presence_id, version_id) VALUES (?, ?, ?)');
    const insPres = db.prepare('INSERT INTO presences(id, legacy_kind, maturity, origin_anchor_json, head_version_id, version_count, latest_title, latest_rep_type, created_at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insVer = db.prepare('INSERT INTO presence_versions(presence_id, version_id, parent_id, title, body, author, at, rep_type, valid_time, release_vintage, change_kind, is_head, row_count, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insPart = db.prepare('INSERT INTO participations(id, from_id, to_id, relation_type, lens_id, polarity, participation_mode, dependency, dependency_direction, reified_presence_id, recorded_at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insPP = db.prepare('INSERT INTO participation_participants(participation_id, presence_id, role) VALUES (?, ?, ?)');
    const insIdA = db.prepare('INSERT INTO identity_assertions(id, kind, disputed, recorded_at, json) VALUES (?, ?, ?, ?, ?)');
    const insIdALink = db.prepare('INSERT INTO identity_assertion_links(presence_id, assertion_id, side) VALUES (?, ?, ?)');
    const insAE = db.prepare('INSERT INTO anchor_equivalences(id, source_presence_id, target_presence_id, equivalence_kind, semantic_preservation, json) VALUES (?, ?, ?, ?, ?, ?)');
    const insProp = db.prepare('INSERT INTO proposals(id, scope_id, item_id, kind, title, status, author, at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insCtx = db.prepare('INSERT INTO working_contexts(id, name, scope_id, mode, updated_at, json) VALUES (?, ?, ?, ?, ?, ?)');
    const insEvt = db.prepare('INSERT INTO events(id, scope_id, at, author, text, json) VALUES (?, ?, ?, ?, ?, ?)');
    const insSurf = db.prepare('INSERT INTO surfacing_items(id, scope_id, target_presence_id, kind, priority, status, json) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insRow = db.prepare('INSERT OR IGNORE INTO dataset_rows(presence_id, version_id, row_index, row_key, chunk_digest, chunk_offset, search_text) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insFtsDoc = db.prepare('INSERT INTO fts_docs(presence_id, version_id, title, body, note) VALUES (?, ?, ?, ?, ?)');
    const insFtsCell = db.prepare('INSERT INTO fts_cells(presence_id, version_id, row_key, col_name, cell_text) VALUES (?, ?, ?, ?, ?)');

    // Track large chunked datasets to index outside the main sync block
    const chunkedTargets = [];
    let indexedCells = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      insMeta.run('revision', rev);
      insMeta.run('format', 'concresco-v4.0');
      insMeta.run('indexedAt', new Date().toISOString());
      insMeta.run('settings', JSON.stringify(state.settings || {}));

      for (const s of state.scopes || []) {
        insScope.run(
          s.id,
          s.name || s.id,
          s.description || '',
          s.defaultView || 'flow',
          s.createdAt || '',
          s.structure?.head || null,
          JSON.stringify(s)
        );
        for (const ptr of s.pointers || []) {
          insAdp.run(s.id, ptr.presenceId, ptr.versionId);
        }
      }

      for (const p of state.presences || []) {
        const versions = p.versions || [];
        const head = versions[versions.length - 1] || {};
        insPres.run(
          p.id,
          p.legacyKind || null,
          p.maturity || 'spark',
          p.originAnchor ? JSON.stringify(p.originAnchor) : null,
          head.id || null,
          versions.length,
          head.title || '',
          head.representationType || 'document',
          p.createdAt || head.at || '',
          JSON.stringify(p)
        );

        for (let vi = 0; vi < versions.length; vi++) {
          const v = versions[vi];
          const isHead = vi === versions.length - 1 ? 1 : 0;
          const rep = v.representation;
          const rowCount = rep?.type === 'dataset'
            ? (rep.rowCount ?? (Array.isArray(rep.rows) ? rep.rows.length : 0))
            : null;
          insVer.run(
            p.id,
            v.id,
            v.parent || null,
            v.title || '',
            v.body || '',
            v.author || '',
            v.at || '',
            v.representationType || 'document',
            v.validTime || rep?.validPeriod || null,
            v.releaseVintage || rep?.releaseVintage || null,
            v.changeKind || null,
            isHead,
            rowCount,
            JSON.stringify(v)
          );
          insFtsDoc.run(p.id, v.id, v.title || '', v.body || '', v.note || rep?.caliberNote || '');

          if (rep?.type === 'dataset') {
            if (Array.isArray(rep.rows)) {
              for (let ri = 0; ri < rep.rows.length; ri++) {
                const rawRow = rep.rows[ri];
                const rowObj = rowToObject(rep.columns, rawRow);
                const rowKey = extractRowKey(rep, rawRow) ?? String(ri);
                const searchText = indexRowText ? Object.values(rowObj).filter(x => x !== null && x !== undefined).join(' ') : '';
                insRow.run(p.id, v.id, ri, rowKey, null, null, searchText);
                if (indexedCells < MAX_INLINE_CELL_FTS) {
                  for (const [colName, val] of Object.entries(rowObj)) {
                    if (val === null || val === undefined || val === '') continue;
                    insFtsCell.run(p.id, v.id, rowKey, colName, String(val));
                    indexedCells++;
                  }
                }
              }
            } else if (Array.isArray(rep.rowChunks) && rep.rowChunks.length > 0) {
              chunkedTargets.push({ presenceId: p.id, versionId: v.id, rep });
            }
          }
        }
      }

      for (const part of state.participations || []) {
        insPart.run(
          part.id,
          part.from || part.participants?.[0]?.anchor?.presenceId || null,
          part.to || part.participants?.[1]?.anchor?.presenceId || null,
          part.relationType || 'related',
          part.lensId || 'default',
          part.polarity || 'asserted',
          part.participationMode || null,
          part.dependency ? 1 : 0,
          part.dependencyDirection || 'none',
          part.reifiedPresenceId || null,
          part.recordedAt || '',
          JSON.stringify(part)
        );
        for (const member of part.participants || []) {
          if (member.anchor?.presenceId) {
            insPP.run(part.id, member.anchor.presenceId, member.role || 'participant');
          }
        }
      }

      for (const ia of state.identityAssertions || []) {
        insIdA.run(ia.id, ia.kind, ia.disputed ? 1 : 0, ia.recordedAt || '', JSON.stringify(ia));
        for (const sid of ia.subjectIds || []) insIdALink.run(sid, ia.id, 'subject');
        for (const oid of ia.objectIds || []) insIdALink.run(oid, ia.id, 'object');
      }

      for (const ae of state.anchorEquivalences || []) {
        insAE.run(
          ae.id,
          ae.sourceAnchor?.presenceId || '',
          ae.targetAnchor?.presenceId || '',
          ae.equivalenceKind,
          ae.semanticPreservation,
          JSON.stringify(ae)
        );
      }

      for (const prop of state.proposals || []) {
        insProp.run(prop.id, prop.scopeId || null, prop.itemId || null, prop.kind || 'single', prop.title || '', prop.status || 'open', prop.author || '', prop.at || '', JSON.stringify(prop));
      }

      for (const ctx of state.workingContexts || []) {
        insCtx.run(ctx.id, ctx.name || '', ctx.scopeId || null, ctx.mode || 'sandbox', ctx.updatedAt || '', JSON.stringify(ctx));
      }

      for (const evt of state.events || []) {
        insEvt.run(evt.id, evt.scopeId || null, evt.at || '', evt.author || '', evt.text || '', JSON.stringify(evt));
      }

      for (const sf of state.surfacingItems || []) {
        insSurf.run(sf.id, sf.scopeId || null, sf.targetPresenceId || null, sf.kind, sf.priority ?? 0, sf.status || 'open', JSON.stringify(sf));
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    // Stream chunked large tables outside the initial block (one transaction per chunk)
    for (const target of chunkedTargets) {
      let rowIndex = 0;
      for (const chunk of target.rep.rowChunks) {
        const loaded = await casStore.readRowChunk(chunk.digest);
        db.exec('BEGIN IMMEDIATE');
        try {
          for (let i = 0; i < loaded.rows.length; i++) {
            const rawRow = loaded.rows[i];
            const rowKey = extractRowKey(target.rep, rawRow) ?? String(rowIndex);
            const searchText = indexRowText
              ? (Array.isArray(rawRow) ? rawRow.join(' ') : Object.values(rawRow).join(' '))
              : '';
            insRow.run(target.presenceId, target.versionId, rowIndex, rowKey, chunk.digest, i, searchText);
            rowIndex++;
          }
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }
    }

    // Build indexed surfacing_queue deterministically ONCE at rebuild time (Constraint #5: <5ms reads!)
    refreshSurfacingQueue();

    return {
      revision: rev,
      counts: getCounts(),
      indexedCells,
      chunkedTablesIndexed: chunkedTargets.length
    };
  }

  /**
   * Constraint #5 — Materialize surfacing_queue table for O(log N) <5ms reads at 50k scale.
   */
  function refreshSurfacingQueue() {
    const scopeRows = db.prepare('SELECT id FROM scopes').all();
    const participations = db.prepare('SELECT json FROM participations').all().map(r => JSON.parse(r.json));
    const proposals = db.prepare("SELECT json FROM proposals WHERE status = 'open'").all().map(r => JSON.parse(r.json));
    const explicitSurf = db.prepare('SELECT json FROM surfacing_items').all().map(r => JSON.parse(r.json));
    const allAdpRows = db.prepare('SELECT scope_id AS scopeId, presence_id AS presenceId, version_id AS versionId FROM adoption_pointers').all();

    // Only load presences referenced by participations/replyTo/explicit items (fast even at 50k!)
    const referencedIds = new Set();
    for (const p of participations) {
      if (p.from) referencedIds.add(p.from);
      if (p.to) referencedIds.add(p.to);
    }
    for (const s of explicitSurf) {
      if (s.targetPresenceId) referencedIds.add(s.targetPresenceId);
      if (s.sourceAnchor?.presenceId) referencedIds.add(s.sourceAnchor.presenceId);
    }
    const replyRows = db.prepare("SELECT json FROM presences WHERE json LIKE '%\"replyTo\"%'").all();
    const presences = replyRows.map(r => JSON.parse(r.json));
    const seenPid = new Set(presences.map(p => p.id));
    const getP = db.prepare('SELECT json FROM presences WHERE id = ?');
    for (const pid of referencedIds) {
      if (seenPid.has(pid)) continue;
      const r = getP.get(pid);
      if (r) { presences.push(JSON.parse(r.json)); seenPid.add(pid); }
    }

    const insQ = db.prepare(`
      INSERT OR REPLACE INTO surfacing_queue(
        id, scope_id, target_presence_id, source_presence_id,
        kind, obligation, priority, status, title, summary, recorded_at, json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const merged = new Map();
    // Scope-specific projections (to catch scope-local proposals & upstream drift)
    for (const sc of scopeRows) {
      const scopeAdp = allAdpRows.filter(a => a.scopeId === sc.id);
      const items = projectSurfacingLedger({
        scopeId: sc.id,
        presences,
        participations,
        proposals: proposals.filter(p => !p.scopeId || p.scopeId === sc.id),
        surfacingItems: explicitSurf.filter(s => !s.scopeId || s.scopeId === sc.id),
        adoptionPointers: scopeAdp
      });
      for (const it of items) {
        if (!merged.has(it.id)) merged.set(it.id, it);
      }
    }
    // Global/unscoped pass
    const globalItems = projectSurfacingLedger({
      scopeId: null,
      presences,
      participations,
      proposals,
      surfacingItems: explicitSurf
    });
    for (const it of globalItems) {
      if (!merged.has(it.id)) merged.set(it.id, it);
    }

    // Preserve explicit status overrides from surfacing_items table
    const overrideStatus = new Map(explicitSurf.map(s => [s.id, s.status]));

    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DELETE FROM surfacing_queue');
      for (const it of merged.values()) {
        const status = overrideStatus.get(it.id) || it.status || 'open';
        const stored = status === it.status ? it : { ...it, status };
        insQ.run(
          stored.id,
          stored.scopeId || null,
          stored.targetPresenceId || null,
          stored.sourceAnchor?.presenceId || null,
          stored.kind,
          stored.obligation || 'informational',
          stored.priority ?? 0,
          status,
          stored.title || stored.id,
          stored.summary || '',
          stored.recordedAt || null,
          JSON.stringify(stored)
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { queued: merged.size };
  }

  function getCounts() {
    const count = tbl => db.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).get().n;
    return {
      scopes: count('scopes'),
      presences: count('presences'),
      versions: count('presence_versions'),
      adoptionPointers: count('adoption_pointers'),
      participations: count('participations'),
      identityAssertions: count('identity_assertions'),
      anchorEquivalences: count('anchor_equivalences'),
      proposals: count('proposals'),
      workingContexts: count('working_contexts'),
      events: count('events'),
      surfacingItems: count('surfacing_items'),
      surfacingQueue: count('surfacing_queue'),
      datasetRows: count('dataset_rows')
    };
  }

  function getSettings() {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'settings'").get();
    return row?.value ? JSON.parse(row.value) : {};
  }

  function listScopes() {
    return db.prepare('SELECT json FROM scopes ORDER BY created_at ASC').all().map(r => {
      const s = JSON.parse(r.json);
      return {
        id: s.id,
        name: s.name,
        description: s.description,
        defaultView: s.defaultView,
        createdAt: s.createdAt,
        pointerCount: (s.pointers || []).length,
        structureHead: s.structure?.head || null,
        structureRevisionCount: (s.structure?.revisions || []).length
      };
    });
  }

  function getScope(scopeId) {
    const row = db.prepare('SELECT json FROM scopes WHERE id = ?').get(scopeId);
    return row ? JSON.parse(row.json) : null;
  }

  function adoptionStatusForVersion(presenceId, versionId, scopeId = null) {
    // Always fetch ALL scopes where this presence is adopted so Bug #1 never misleads users!
    const allRows = db.prepare(`
      SELECT ap.scope_id, ap.version_id, s.name AS scope_name
      FROM adoption_pointers ap
      LEFT JOIN scopes s ON s.id = ap.scope_id
      WHERE ap.presence_id = ?
    `).all(presenceId);

    const matchedAll = allRows
      .filter(r => r.version_id === versionId)
      .map(r => ({ scopeId: r.scope_id, scopeName: r.scope_name || r.scope_id, versionId: r.version_id }));

    if (allRows.length === 0) {
      return {
        state: 'candidate',
        adoptedInScopes: [],
        adoptedScopes: [],
        inCurrentScope: false,
        isAdoptedAnywhere: false
      };
    }

    if (scopeId) {
      const scopedRow = allRows.find(r => r.scope_id === scopeId);
      if (scopedRow && scopedRow.version_id === versionId) {
        return {
          state: 'adopted-here',
          adoptedInScopes: matchedAll.map(m => m.scopeId),
          adoptedScopes: matchedAll,
          inCurrentScope: true,
          isAdoptedAnywhere: true
        };
      }
      if (scopedRow && scopedRow.version_id !== versionId) {
        return {
          state: 'historical',
          adoptedInScopes: matchedAll.map(m => m.scopeId),
          adoptedScopes: matchedAll,
          inCurrentScope: false,
          isAdoptedAnywhere: matchedAll.length > 0,
          currentAdoptedVersionId: scopedRow.version_id
        };
      }
      // Not adopted in the requested scopeId — distinguish adopted-other vs historical vs candidate!
      if (matchedAll.length > 0) {
        return {
          state: 'adopted-other',
          adoptedInScopes: matchedAll.map(m => m.scopeId),
          adoptedScopes: matchedAll,
          inCurrentScope: false,
          isAdoptedAnywhere: true
        };
      }
      return {
        state: 'historical',
        adoptedInScopes: [],
        adoptedScopes: [],
        inCurrentScope: false,
        isAdoptedAnywhere: false,
        currentAdoptedVersionId: allRows[0].version_id
      };
    }

    if (matchedAll.length > 0) {
      return {
        state: 'adopted',
        adoptedInScopes: matchedAll.map(m => m.scopeId),
        adoptedScopes: matchedAll,
        inCurrentScope: true,
        isAdoptedAnywhere: true
      };
    }
    return {
      state: 'historical',
      adoptedInScopes: [],
      adoptedScopes: [],
      inCurrentScope: false,
      isAdoptedAnywhere: false,
      currentAdoptedVersionId: allRows[0].version_id
    };
  }

  /**
   * Opt 5 + Bug #1 & #3 Fix — CJK-Native search distinguishing adopted-here / adopted-other /
   * historical / candidate states, returning scope names, humanLabel, and decoded displayUri.
   */
  function search({ q = '', scopeId = null, states = null, includeCells = true, limit = 30, offset = 0 } = {}) {
    const query = String(q || '').trim();
    const stateFilter = Array.isArray(states) && states.length > 0 ? new Set(states) : null;
    const candidates = new Map(); // key `${presenceId}@@${versionId}`

    function addHit(presenceId, versionId, matchKind, snippet, anchorExtra = null) {
      const key = `${presenceId}@@${versionId}`;
      const existing = candidates.get(key);
      if (existing) {
        if (anchorExtra && existing.cellMatches.length < 5) existing.cellMatches.push(anchorExtra);
        return;
      }
      const verRow = db.prepare('SELECT title, body, rep_type, at, release_vintage, valid_time, is_head FROM presence_versions WHERE presence_id = ? AND version_id = ?').get(presenceId, versionId);
      if (!verRow) return;
      const adp = adoptionStatusForVersion(presenceId, versionId, scopeId);
      if (stateFilter && !stateFilter.has(adp.state) && !(stateFilter.has('adopted') && (adp.state === 'adopted-here' || adp.state === 'adopted-other'))) return;

      const anchor = anchorExtra
        ? { presenceId, versionRef: { mode: 'exact', versionId }, locator: { kind: 'table:cell', rowKey: anchorExtra.rowKey, col: anchorExtra.col } }
        : { presenceId, versionRef: { mode: 'exact', versionId }, locator: { kind: 'whole' } };

      const title = verRow.title || '(无标题)';
      candidates.set(key, {
        presenceId,
        versionId,
        title,
        representationType: verRow.rep_type,
        at: verRow.at,
        validTime: verRow.valid_time,
        releaseVintage: verRow.release_vintage,
        isHead: Boolean(verRow.is_head),
        adoptionState: adp.state,
        inCurrentScope: adp.inCurrentScope,
        isAdoptedAnywhere: adp.isAdoptedAnywhere,
        adoptedScopes: adp.adoptedScopes,
        adoptedInScopes: adp.adoptedInScopes,
        currentAdoptedVersionId: adp.currentAdoptedVersionId || null,
        matchKind,
        snippet: snippet || (verRow.body || '').slice(0, 140),
        uri: formatConcrescoUri(anchor),
        displayUri: formatDecodedConcrescoUri(anchor),
        humanLabel: formatHumanAnchorLabel(anchor, { fallbackTitle: title }),
        cellMatches: anchorExtra ? [anchorExtra] : []
      });
    }

    if (!query) {
      const rows = scopeId
        ? db.prepare(`
            SELECT p.id AS presence_id, COALESCE(ap.version_id, p.head_version_id) AS version_id
            FROM presences p
            JOIN adoption_pointers ap ON ap.presence_id = p.id AND ap.scope_id = ?
            ORDER BY p.created_at DESC
            LIMIT ? OFFSET ?
          `).all(scopeId, limit, offset)
        : db.prepare('SELECT id AS presence_id, head_version_id AS version_id FROM presences ORDER BY created_at DESC LIMIT ? OFFSET ?').all(limit, offset);
      for (const r of rows) addHit(r.presence_id, r.version_id, 'browse', '');
      return { query, scopeId, total: candidates.size, results: [...candidates.values()], mode: 'browse' };
    }

    const useTrigram = query.length >= 3;
    let mode = useTrigram ? 'fts5-trigram' : 'short-query-like';

    if (useTrigram) {
      const ftsQ = escapeTrigramQuery(query);
      const docHits = db.prepare(`
        SELECT presence_id, version_id, title, substr(body, 1, 140) AS snippet
        FROM fts_docs
        WHERE fts_docs MATCH ?
        LIMIT 200
      `).all(ftsQ);
      for (const h of docHits) addHit(h.presence_id, h.version_id, 'doc', h.snippet);

      if (includeCells) {
        const cellHits = db.prepare(`
          SELECT presence_id, version_id, row_key, col_name, cell_text
          FROM fts_cells
          WHERE fts_cells MATCH ?
          LIMIT 200
        `).all(ftsQ);
        for (const h of cellHits) {
          addHit(h.presence_id, h.version_id, 'cell', `${h.row_key} · ${h.col_name}: ${h.cell_text}`, {
            rowKey: h.row_key,
            col: h.col_name,
            value: h.cell_text
          });
        }
      }
    } else {
      // Fallback for 1–2 char CJK or short ASCII terms (e.g. "工厂", "电费", "GDP")
      const like = `%${query}%`;
      const docHits = db.prepare(`
        SELECT presence_id, version_id, title, substr(body, 1, 140) AS snippet
        FROM presence_versions
        WHERE title LIKE ? OR body LIKE ? OR presence_id LIKE ?
        LIMIT 200
      `).all(like, like, like);
      for (const h of docHits) addHit(h.presence_id, h.version_id, 'doc', h.snippet);

      if (includeCells) {
        const rowHits = db.prepare(`
          SELECT presence_id, version_id, row_key, substr(search_text, 1, 140) AS snippet
          FROM dataset_rows
          WHERE row_key LIKE ? OR search_text LIKE ?
          LIMIT 200
        `).all(like, like);
        for (const h of rowHits) {
          addHit(h.presence_id, h.version_id, 'row', `${h.row_key}: ${h.snippet}`, {
            rowKey: h.row_key,
            col: '*',
            value: h.snippet
          });
        }
      }
    }

    // Prioritize adopted-here > adopted > adopted-other > historical > candidate, then exact title match
    const stateRank = { 'adopted-here': 0, adopted: 1, 'adopted-other': 2, historical: 3, candidate: 4 };
    const sorted = [...candidates.values()].sort((a, b) => {
      const sDiff = (stateRank[a.adoptionState] ?? 9) - (stateRank[b.adoptionState] ?? 9);
      if (sDiff !== 0) return sDiff;
      const aTitle = a.title.includes(query) ? 0 : 1;
      const bTitle = b.title.includes(query) ? 0 : 1;
      if (aTitle !== bTitle) return aTitle - bTitle;
      return String(b.at || '').localeCompare(String(a.at || ''));
    });

    return {
      query,
      scopeId,
      mode,
      total: sorted.length,
      offset,
      limit,
      results: sorted.slice(offset, offset + limit)
    };
  }

  function listPresences({ scopeId = null, representation = null, legacyKind = null, limit = 50, offset = 0 } = {}) {
    const clauses = [];
    const params = [];
    let joinSql = '';
    if (scopeId) {
      joinSql = 'JOIN adoption_pointers ap ON ap.presence_id = p.id AND ap.scope_id = ?';
      params.push(scopeId);
    }
    if (representation) {
      clauses.push('p.latest_rep_type = ?');
      params.push(representation);
    }
    if (legacyKind) {
      clauses.push('p.legacy_kind = ?');
      params.push(legacyKind);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) AS n FROM presences p ${joinSql} ${whereSql}`).get(...params).n;
    const rows = db.prepare(`
      SELECT p.id, p.legacy_kind, p.maturity, p.head_version_id, p.version_count, p.latest_title, p.latest_rep_type, p.created_at, p.origin_anchor_json
      ${scopeId ? ', ap.version_id AS adopted_version_id' : ''}
      FROM presences p ${joinSql} ${whereSql}
      ORDER BY p.latest_title ASC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    return {
      total,
      offset,
      limit,
      items: rows.map(r => ({
        id: r.id,
        legacyKind: r.legacy_kind,
        maturity: r.maturity,
        headVersionId: r.head_version_id,
        adoptedVersionId: r.adopted_version_id || null,
        versionCount: r.version_count,
        title: r.latest_title || '(无标题)',
        representationType: r.latest_rep_type,
        createdAt: r.created_at,
        originAnchor: r.origin_anchor_json ? JSON.parse(r.origin_anchor_json) : null
      }))
    };
  }

  function getPresence(presenceId, { scopeId = null, versionId = null, rowLimit = 50, rowOffset = 0 } = {}) {
    const row = db.prepare('SELECT json FROM presences WHERE id = ?').get(presenceId);
    if (!row) return null;
    const presence = JSON.parse(row.json);
    const adpRows = db.prepare('SELECT scope_id, version_id FROM adoption_pointers WHERE presence_id = ?').all(presenceId)
      .map(r => ({ scope_id: r.scope_id, version_id: r.version_id }));
    const scopedAdp = scopeId ? adpRows.find(r => r.scope_id === scopeId) : null;
    const activeVersionId = versionId || scopedAdp?.version_id || presence.versions[presence.versions.length - 1]?.id;
    const activeVersion = presence.versions.find(v => v.id === activeVersionId) || presence.versions[presence.versions.length - 1];
    const adoptionState = adoptionStatusForVersion(presenceId, activeVersion.id, scopeId);

    // Trim inline rows if caller asks for bounded slice
    let slicedVersion = activeVersion;
    if (activeVersion?.representation?.type === 'dataset' && Array.isArray(activeVersion.representation.rows) && activeVersion.representation.rows.length > rowLimit) {
      slicedVersion = {
        ...activeVersion,
        representation: {
          ...activeVersion.representation,
          rowCount: activeVersion.representation.rows.length,
          rows: activeVersion.representation.rows.slice(rowOffset, rowOffset + rowLimit),
          truncated: true
        }
      };
    }

    const wholeAnchor = {
      presenceId,
      versionRef: { mode: 'exact', versionId: activeVersion.id },
      locator: { kind: 'whole' }
    };
    const uri = formatConcrescoUri(wholeAnchor);
    const displayUri = formatDecodedConcrescoUri(wholeAnchor);
    const humanLabel = formatHumanAnchorLabel(wholeAnchor, { fallbackTitle: activeVersion.title || presenceId });

    const relatedParticipations = db.prepare(`
      SELECT DISTINCT pa.json FROM participations pa
      LEFT JOIN participation_participants pp ON pp.participation_id = pa.id
      WHERE pa.from_id = ? OR pa.to_id = ? OR pp.presence_id = ?
      LIMIT 200
    `).all(presenceId, presenceId, presenceId).map(r => JSON.parse(r.json));

    const surfacing = getSurfacingLedger({ scopeId, focusPresenceId: presenceId });
    const lineage = getIdentityLineage(presenceId);

    return {
      presence: {
        id: presence.id,
        legacyKind: presence.legacyKind ?? null,
        maturity: presence.maturity,
        originAnchor: presence.originAnchor || null,
        createdAt: presence.createdAt ?? null,
        versionSummaries: presence.versions.map(v => ({
          id: v.id,
          parent: v.parent ?? null,
          title: v.title,
          author: v.author,
          at: v.at,
          representationType: v.representationType,
          validTime: v.validTime ?? null,
          releaseVintage: v.releaseVintage ?? null,
          changeKind: v.changeKind ?? null,
          adoption: adoptionStatusForVersion(presenceId, v.id, scopeId)
        }))
      },
      activeVersion: slicedVersion,
      adoptionState,
      adoptedInScopes: adpRows,
      uri,
      displayUri,
      humanLabel,
      participations: relatedParticipations,
      surfacing,
      lineage
    };
  }

  async function queryDatasetRows(casStore, presenceId, versionId, { rowKey = null, offset = 0, limit = 50, filterText = null } = {}) {
    const vRow = db.prepare('SELECT json FROM presence_versions WHERE presence_id = ? AND version_id = ?').get(presenceId, versionId);
    if (!vRow) return null;
    const version = JSON.parse(vRow.json);
    const rep = version.representation;
    if (!rep || rep.type !== 'dataset') return null;

    if (rowKey !== null && rowKey !== undefined && rowKey !== '') {
      const idxRow = db.prepare('SELECT row_index, chunk_digest, chunk_offset FROM dataset_rows WHERE presence_id = ? AND version_id = ? AND row_key = ?').get(presenceId, versionId, String(rowKey));
      if (!idxRow) return { presenceId, versionId, columns: rep.columns, rowCount: rep.rowCount ?? 0, rows: [], total: 0 };
      let row;
      if (idxRow.chunk_digest) {
        const chunk = await casStore.readRowChunk(idxRow.chunk_digest);
        row = chunk.rows[idxRow.chunk_offset];
      } else {
        row = rep.rows?.[idxRow.row_index];
      }
      return {
        presenceId,
        versionId,
        keyColumn: rep.keyColumn,
        columns: rep.columns,
        rowCount: rep.rowCount ?? rep.rows?.length ?? 0,
        rows: row ? [{ rowIndex: idxRow.row_index, rowKey: String(rowKey), data: rowToObject(rep.columns, row) }] : [],
        total: row ? 1 : 0
      };
    }

    if (filterText) {
      const like = `%${filterText}%`;
      const total = db.prepare('SELECT COUNT(*) AS n FROM dataset_rows WHERE presence_id = ? AND version_id = ? AND (row_key LIKE ? OR search_text LIKE ?)').get(presenceId, versionId, like, like).n;
      const hits = db.prepare('SELECT row_index, row_key, chunk_digest, chunk_offset FROM dataset_rows WHERE presence_id = ? AND version_id = ? AND (row_key LIKE ? OR search_text LIKE ?) ORDER BY row_index ASC LIMIT ? OFFSET ?').all(presenceId, versionId, like, like, limit, offset);
      const rows = [];
      const chunkCache = new Map();
      for (const h of hits) {
        let raw;
        if (h.chunk_digest) {
          if (!chunkCache.has(h.chunk_digest)) chunkCache.set(h.chunk_digest, await casStore.readRowChunk(h.chunk_digest));
          raw = chunkCache.get(h.chunk_digest).rows[h.chunk_offset];
        } else {
          raw = rep.rows?.[h.row_index];
        }
        rows.push({ rowIndex: h.row_index, rowKey: h.row_key, data: rowToObject(rep.columns, raw) });
      }
      return { presenceId, versionId, keyColumn: rep.keyColumn, columns: rep.columns, rowCount: rep.rowCount ?? rep.rows?.length ?? 0, total, offset, limit, rows };
    }

    // Standard pagination
    let rawSlice;
    const total = rep.rowCount ?? rep.rows?.length ?? 0;
    if (Array.isArray(rep.rowChunks) && rep.rowChunks.length > 0) {
      rawSlice = await casStore.readRowSlice(rep.rowChunks, offset, limit);
    } else {
      rawSlice = (rep.rows || []).slice(offset, offset + limit);
    }
    return {
      presenceId,
      versionId,
      keyColumn: rep.keyColumn,
      columns: rep.columns,
      rowCount: total,
      total,
      offset,
      limit,
      rows: rawSlice.map((r, i) => ({
        rowIndex: offset + i,
        rowKey: extractRowKey(rep, r) ?? String(offset + i),
        data: rowToObject(rep.columns, r)
      }))
    };
  }

  function traverseGraph(centerId, { depth = 2, maxNodes = 40, lensId = null } = {}) {
    const nodes = new Map();
    const edges = new Map();
    const frontier = [{ id: centerId, level: 0 }];
    const visited = new Set();

    while (frontier.length > 0 && nodes.size < maxNodes) {
      const { id, level } = frontier.shift();
      if (visited.has(id)) continue;
      visited.add(id);

      const pRow = db.prepare('SELECT id, latest_title, latest_rep_type, maturity, legacy_kind FROM presences WHERE id = ?').get(id);
      if (!pRow) continue;
      nodes.set(id, {
        id: pRow.id,
        title: pRow.latest_title || '(无标题)',
        representationType: pRow.latest_rep_type,
        maturity: pRow.maturity,
        legacyKind: pRow.legacy_kind,
        level
      });

      if (level >= depth) continue;
      const parts = lensId
        ? db.prepare('SELECT json FROM participations WHERE (from_id = ? OR to_id = ?) AND lens_id = ? LIMIT 80').all(id, id, lensId)
        : db.prepare('SELECT json FROM participations WHERE from_id = ? OR to_id = ? LIMIT 80').all(id, id);

      for (const pr of parts) {
        const p = JSON.parse(pr.json);
        if (!edges.has(p.id)) edges.set(p.id, p);
        const other = p.from === id ? p.to : p.from;
        if (other && !visited.has(other) && nodes.size + frontier.length < maxNodes * 2) {
          frontier.push({ id: other, level: level + 1 });
        }
      }
    }

    return {
      centerId,
      depth,
      nodes: [...nodes.values()],
      edges: [...edges.values()]
    };
  }

  /**
   * Constraint #5 — Fast <5ms indexed Surfacing Queue read (zero full-table scan!)
   */
  function getSurfacingLedger({ scopeId = null, focusPresenceId = null, status = 'open', limit = 100 } = {}) {
    const clauses = [];
    const params = [];
    if (status) {
      clauses.push('status = ?');
      params.push(status);
    }
    if (scopeId) {
      clauses.push('(scope_id = ? OR scope_id IS NULL)');
      params.push(scopeId);
    }
    if (focusPresenceId) {
      clauses.push('(target_presence_id = ? OR source_presence_id = ?)');
      params.push(focusPresenceId, focusPresenceId);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return db.prepare(`
      SELECT json FROM surfacing_queue
      ${where}
      ORDER BY priority DESC, recorded_at DESC
      LIMIT ?
    `).all(...params, limit).map(r => JSON.parse(r.json));
  }

  /**
   * Bug #2 Fix: Explicit scoped surfacing counts (workspaceTotal / scopeTotal / focusTotal).
   */
  function getSurfacingCounts(scopeId = null, focusPresenceId = null) {
    const workspaceTotal = db.prepare("SELECT COUNT(*) AS n FROM surfacing_queue WHERE status = 'open'").get().n;
    const scopeTotal = scopeId
      ? db.prepare("SELECT COUNT(*) AS n FROM surfacing_queue WHERE status = 'open' AND (scope_id = ? OR scope_id IS NULL)").get(scopeId).n
      : workspaceTotal;
    const focusTotal = focusPresenceId
      ? db.prepare("SELECT COUNT(*) AS n FROM surfacing_queue WHERE status = 'open' AND (target_presence_id = ? OR source_presence_id = ?)").get(focusPresenceId, focusPresenceId).n
      : scopeTotal;
    return { workspaceTotal, scopeTotal, focusTotal };
  }

  function getImpact(sourcePresenceId, { changeType = 'numeric-data-change' } = {}) {
    const participations = db.prepare(`
      SELECT DISTINCT pa.json FROM participations pa
      LEFT JOIN participation_participants pp ON pp.participation_id = pa.id
      WHERE pa.from_id = ? OR pa.to_id = ? OR pp.presence_id = ?
    `).all(sourcePresenceId, sourcePresenceId, sourcePresenceId).map(r => JSON.parse(r.json));

    const ids = new Set([sourcePresenceId]);
    for (const p of participations) {
      if (p.from) ids.add(p.from);
      if (p.to) ids.add(p.to);
      for (const m of p.participants || []) if (m.anchor?.presenceId) ids.add(m.anchor.presenceId);
    }
    const presencesById = new Map();
    const getP = db.prepare('SELECT json FROM presences WHERE id = ?');
    for (const id of ids) {
      const r = getP.get(id);
      if (r) presencesById.set(id, JSON.parse(r.json));
    }
    return computeFourTierImpact({ sourcePresenceId, changeType, participations, presencesById });
  }

  /**
   * O(deg) BFS over identity_assertion_links instead of scanning full identity_assertions table!
   */
  function getIdentityLineage(presenceId) {
    const visited = new Set([presenceId]);
    const queue = [presenceId];
    const assertions = new Map();
    const getLinks = db.prepare('SELECT assertion_id FROM identity_assertion_links WHERE presence_id = ?');
    const getAssertion = db.prepare('SELECT json FROM identity_assertions WHERE id = ?');
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const row of getLinks.all(cur)) {
        if (assertions.has(row.assertion_id)) continue;
        const aRow = getAssertion.get(row.assertion_id);
        if (!aRow) continue;
        const a = JSON.parse(aRow.json);
        assertions.set(a.id, a);
        for (const nextId of [...(a.subjectIds || []), ...(a.objectIds || [])]) {
          if (!visited.has(nextId)) {
            visited.add(nextId);
            queue.push(nextId);
          }
        }
      }
    }
    return resolveIdentityLineage([...assertions.values()], presenceId);
  }

  function listProposals({ scopeId = null, status = null, limit = 100 } = {}) {
    const clauses = [];
    const params = [];
    if (scopeId) { clauses.push('scope_id = ?'); params.push(scopeId); }
    if (status) { clauses.push('status = ?'); params.push(status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return db.prepare(`SELECT json FROM proposals ${where} ORDER BY at DESC LIMIT ?`).all(...params, limit).map(r => JSON.parse(r.json));
  }

  function listEvents({ scopeId = null, limit = 60 } = {}) {
    const rows = scopeId
      ? db.prepare('SELECT json FROM events WHERE scope_id = ? ORDER BY at DESC LIMIT ?').all(scopeId, limit)
      : db.prepare('SELECT json FROM events ORDER BY at DESC LIMIT ?').all(limit);
    return rows.map(r => JSON.parse(r.json));
  }

  function getWorkingContext(id) {
    const row = db.prepare('SELECT json FROM working_contexts WHERE id = ?').get(id);
    return row ? JSON.parse(row.json) : null;
  }

  function listWorkingContexts(scopeId = null) {
    const rows = scopeId
      ? db.prepare('SELECT json FROM working_contexts WHERE scope_id = ? ORDER BY updated_at DESC').all(scopeId)
      : db.prepare('SELECT json FROM working_contexts ORDER BY updated_at DESC').all();
    return rows.map(r => JSON.parse(r.json));
  }

  function upsertWorkingContext(ctx) {
    db.prepare('INSERT OR REPLACE INTO working_contexts(id, name, scope_id, mode, updated_at, json) VALUES (?, ?, ?, ?, ?, ?)').run(
      ctx.id, ctx.name || '', ctx.scopeId || null, ctx.mode || 'sandbox', ctx.updatedAt || new Date().toISOString(), JSON.stringify(ctx)
    );
  }

  function upsertPresence(presence) {
    const versions = presence.versions || [];
    const head = versions[versions.length - 1] || {};
    db.prepare('INSERT OR REPLACE INTO presences(id, legacy_kind, maturity, origin_anchor_json, head_version_id, version_count, latest_title, latest_rep_type, created_at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      presence.id, presence.legacyKind || null, presence.maturity || 'spark',
      presence.originAnchor ? JSON.stringify(presence.originAnchor) : null,
      head.id || null, versions.length, head.title || '', head.representationType || 'document',
      presence.createdAt || head.at || '', JSON.stringify(presence)
    );
    const insVer = db.prepare('INSERT OR REPLACE INTO presence_versions(presence_id, version_id, parent_id, title, body, author, at, rep_type, valid_time, release_vintage, change_kind, is_head, row_count, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const delFts = db.prepare('DELETE FROM fts_docs WHERE presence_id = ?');
    const insFtsDoc = db.prepare('INSERT INTO fts_docs(presence_id, version_id, title, body, note) VALUES (?, ?, ?, ?, ?)');
    delFts.run(presence.id);
    for (let i = 0; i < versions.length; i++) {
      const v = versions[i];
      const rowCount = v.representation?.type === 'dataset'
        ? (v.representation.rowCount ?? (Array.isArray(v.representation.rows) ? v.representation.rows.length : 0))
        : null;
      insVer.run(presence.id, v.id, v.parent || null, v.title || '', v.body || '', v.author || '', v.at || '', v.representationType || 'document', v.validTime || v.representation?.validPeriod || null, v.releaseVintage || v.representation?.releaseVintage || null, v.changeKind || null, i === versions.length - 1 ? 1 : 0, rowCount, JSON.stringify(v));
      insFtsDoc.run(presence.id, v.id, v.title || '', v.body || '', v.note || v.representation?.caliberNote || '');
    }
  }

  function syncScope(scope) {
    db.prepare('INSERT OR REPLACE INTO scopes(id, name, description, default_view, created_at, structure_head, json) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      scope.id, scope.name || scope.id, scope.description || '', scope.defaultView || 'flow', scope.createdAt || '', scope.structure?.head || null, JSON.stringify(scope)
    );
    db.prepare('DELETE FROM adoption_pointers WHERE scope_id = ?').run(scope.id);
    const insAdp = db.prepare('INSERT OR REPLACE INTO adoption_pointers(scope_id, presence_id, version_id) VALUES (?, ?, ?)');
    for (const ptr of scope.pointers || []) {
      insAdp.run(scope.id, ptr.presenceId, ptr.versionId);
    }
  }

  function syncParticipation(part) {
    db.prepare('INSERT OR REPLACE INTO participations(id, from_id, to_id, relation_type, lens_id, polarity, participation_mode, dependency, dependency_direction, reified_presence_id, recorded_at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      part.id,
      part.from || part.participants?.[0]?.anchor?.presenceId || null,
      part.to || part.participants?.[1]?.anchor?.presenceId || null,
      part.relationType || 'related',
      part.lensId || 'default',
      part.polarity || 'asserted',
      part.participationMode || null,
      part.dependency ? 1 : 0,
      part.dependencyDirection || 'none',
      part.reifiedPresenceId || null,
      part.recordedAt || '',
      JSON.stringify(part)
    );
    db.prepare('DELETE FROM participation_participants WHERE participation_id = ?').run(part.id);
    const insPP = db.prepare('INSERT INTO participation_participants(participation_id, presence_id, role) VALUES (?, ?, ?)');
    for (const m of part.participants || []) {
      if (m.anchor?.presenceId) insPP.run(part.id, m.anchor.presenceId, m.role || 'participant');
    }
  }

  function syncIdentityAssertion(ia) {
    db.prepare('INSERT OR REPLACE INTO identity_assertions(id, kind, disputed, recorded_at, json) VALUES (?, ?, ?, ?, ?)').run(
      ia.id, ia.kind, ia.disputed ? 1 : 0, ia.recordedAt || '', JSON.stringify(ia)
    );
    db.prepare('DELETE FROM identity_assertion_links WHERE assertion_id = ?').run(ia.id);
    const insL = db.prepare('INSERT INTO identity_assertion_links(presence_id, assertion_id, side) VALUES (?, ?, ?)');
    for (const sid of ia.subjectIds || []) insL.run(sid, ia.id, 'subject');
    for (const oid of ia.objectIds || []) insL.run(oid, ia.id, 'object');
  }

  function syncAnchorEquivalence(ae) {
    db.prepare('INSERT OR REPLACE INTO anchor_equivalences(id, source_presence_id, target_presence_id, equivalence_kind, semantic_preservation, json) VALUES (?, ?, ?, ?, ?, ?)').run(
      ae.id, ae.sourceAnchor?.presenceId || '', ae.targetAnchor?.presenceId || '', ae.equivalenceKind, ae.semanticPreservation, JSON.stringify(ae)
    );
  }

  function syncProposal(prop) {
    db.prepare('INSERT OR REPLACE INTO proposals(id, scope_id, item_id, kind, title, status, author, at, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      prop.id, prop.scopeId || null, prop.itemId || null, prop.kind || 'single', prop.title || '', prop.status || 'open', prop.author || '', prop.at || '', JSON.stringify(prop)
    );
  }

  function syncEvent(evt) {
    db.prepare('INSERT OR REPLACE INTO events(id, scope_id, at, author, text, json) VALUES (?, ?, ?, ?, ?, ?)').run(
      evt.id, evt.scopeId || null, evt.at || '', evt.author || '', evt.text || '', JSON.stringify(evt)
    );
  }

  function syncSurfacingItem(sf) {
    db.prepare('INSERT OR REPLACE INTO surfacing_items(id, scope_id, target_presence_id, kind, priority, status, json) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      sf.id, sf.scopeId || null, sf.targetPresenceId || null, sf.kind, sf.priority ?? 0, sf.status || 'open', JSON.stringify(sf)
    );
  }

  /**
   * Constraint #6 — O(k) SQLite sync after incremental chunk CoW patch (copies untouched row pointers).
   */
  function indexDatasetRowsForVersion(presenceId, versionId, rep, loadedChunks = []) {
    if (!rep || rep.type !== 'dataset') return;
    const insRow = db.prepare('INSERT OR REPLACE INTO dataset_rows(presence_id, version_id, row_index, row_key, chunk_digest, chunk_offset, search_text) VALUES (?, ?, ?, ?, ?, ?, ?)');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (Array.isArray(rep.rows)) {
        for (let i = 0; i < rep.rows.length; i++) {
          const r = rep.rows[i];
          const rk = extractRowKey(rep, r) ?? String(i);
          const txt = Array.isArray(r) ? r.join(' ') : Object.values(r).join(' ');
          insRow.run(presenceId, versionId, i, rk, null, null, txt);
        }
      } else {
        let rowIndex = 0;
        for (const ch of loadedChunks) {
          for (let j = 0; j < ch.rows.length; j++) {
            const r = ch.rows[j];
            const rk = extractRowKey(rep, r) ?? String(rowIndex);
            const txt = Array.isArray(r) ? r.join(' ') : Object.values(r).join(' ');
            insRow.run(presenceId, versionId, rowIndex, rk, ch.digest, j, txt);
            rowIndex++;
          }
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function syncDatasetRowPatch(presenceId, baseVersionId, newVersionId, _nextRep, rowChanges, rewrittenChunks = []) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Carry forward untouched row coordinates from baseVersionId in SQLite (fast C-level copy)
      db.prepare(`
        INSERT OR REPLACE INTO dataset_rows(presence_id, version_id, row_index, row_key, chunk_digest, chunk_offset, search_text)
        SELECT presence_id, ?, row_index, row_key, chunk_digest, chunk_offset, search_text
        FROM dataset_rows WHERE presence_id = ? AND version_id = ?
      `).run(newVersionId, presenceId, baseVersionId);

      const delByDigest = db.prepare('DELETE FROM dataset_rows WHERE presence_id = ? AND version_id = ? AND chunk_digest = ?');
      const delRow = db.prepare('DELETE FROM dataset_rows WHERE presence_id = ? AND version_id = ? AND row_key = ?');
      const insRow = db.prepare('INSERT OR REPLACE INTO dataset_rows(presence_id, version_id, row_index, row_key, chunk_digest, chunk_offset, search_text) VALUES (?, ?, ?, ?, ?, ?, ?)');

      for (const rc of rewrittenChunks) {
        delByDigest.run(presenceId, newVersionId, rc.oldDigest);
        for (const r of rc.rows) {
          insRow.run(presenceId, newVersionId, r.rowIndex, r.rowKey, rc.newDigest, r.chunkOffset, r.searchText || '');
        }
      }
      for (const ch of rowChanges) {
        if (ch.action === 'delete') delRow.run(presenceId, newVersionId, ch.rowKey);
        else if (ch.action === 'upsert') insRow.run(presenceId, newVersionId, ch.rowIndex, ch.rowKey, ch.chunkDigest, ch.chunkOffset, ch.searchText || '');
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function listAnchorEquivalences(presenceId = null) {
    const rows = presenceId
      ? db.prepare('SELECT json FROM anchor_equivalences WHERE source_presence_id = ? OR target_presence_id = ?').all(presenceId, presenceId)
      : db.prepare('SELECT json FROM anchor_equivalences').all();
    return rows.map(r => JSON.parse(r.json));
  }

  function getParticipationById(id) {
    const row = db.prepare('SELECT json FROM participations WHERE id = ?').get(id);
    return row ? JSON.parse(row.json) : null;
  }

  function getProposalById(id) {
    const row = db.prepare('SELECT json FROM proposals WHERE id = ?').get(id);
    return row ? JSON.parse(row.json) : null;
  }

  function getSurfacingItemById(id) {
    const row = db.prepare('SELECT json FROM surfacing_queue WHERE id = ?').get(id);
    return row ? JSON.parse(row.json) : null;
  }

  function queryBitemporal({ scopeId = null, validAt = null, releaseVintage = null, limit = 50, offset = 0 } = {}) {
    const clauses = [];
    const params = [];
    if (validAt) { clauses.push('pv.valid_time LIKE ?'); params.push(`%${validAt}%`); }
    if (releaseVintage) { clauses.push('pv.release_vintage = ?'); params.push(releaseVintage); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db.prepare(`
      SELECT pv.presence_id, pv.version_id, pv.title, pv.valid_time, pv.release_vintage, pv.at, pv.rep_type
      FROM presence_versions pv
      ${where}
      ORDER BY pv.at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    return rows.map(r => ({
      ...r,
      adoptionState: adoptionStatusForVersion(r.presence_id, r.version_id, scopeId).state
    }));
  }

  function setIndexedRevision(rev) {
    db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES ('revision', ?)").run(rev);
  }

  return {
    dbPath,
    close,
    hasSchema,
    getIndexedRevision,
    setIndexedRevision,
    rebuildFromCas,
    getCounts,
    getSettings,
    listScopes,
    getScope,
    search,
    listPresences,
    getPresence,
    queryDatasetRows,
    traverseGraph,
    getSurfacingLedger,
    getSurfacingCounts,
    refreshSurfacingQueue,
    getImpact,
    getIdentityLineage,
    listAnchorEquivalences,
    getParticipationById,
    getProposalById,
    getSurfacingItemById,
    listProposals,
    listEvents,
    getWorkingContext,
    listWorkingContexts,
    upsertWorkingContext,
    upsertPresence,
    syncScope,
    syncParticipation,
    syncIdentityAssertion,
    syncAnchorEquivalence,
    syncProposal,
    syncEvent,
    syncSurfacingItem,
    indexDatasetRowsForVersion,
    syncDatasetRowPatch,
    queryBitemporal
  };
}
