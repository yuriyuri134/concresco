/**
 * Concresco v4 Authoritative Layer — Immutable Content-Addressed Store (CAS)
 *
 * Directory layout under <v4Dir>:
 *   v4-artifacts/    — immutable content-addressed JSON objects (presences, scopes, etc.)
 *   v4-row-chunks/   — chunked dataset row-blocks (Opt 6: sharding when rows > 1000)
 *   v4-revisions/    — immutable revision manifests pointing to artifact digests
 *   v4-transitions/  — atomic hardlink compare-and-set transition chain
 *
 * Zero-rewrite guarantee: unchanged artifacts are deduplicated by SHA-256 digest.
 * Instant rollback: create a new head or resolve any prior revision digest directly.
 */

import { createHash, randomUUID } from 'node:crypto';
import { access, link, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { extractRowKey } from '../core/anchor.mjs';

export const V4_GROUPS = [
  'scopes',
  'presences',
  'participations',
  'identityAssertions',
  'anchorEquivalences',
  'proposals',
  'workingContexts',
  'events',
  'surfacingItems'
];

export const INITIAL_V4_REVISION = '0'.repeat(64);
export const ROW_SHARD_THRESHOLD = 1000;
export const ROW_CHUNK_SIZE = 2000;

const DIGEST_RE = /^[a-f0-9]{64}$/;
const sha256 = text => createHash('sha256').update(text).digest('hex');

async function installImmutableFile(targetPath, text) {
  const tmpPath = `${targetPath}.${randomUUID()}.tmp`;
  const fh = await open(tmpPath, 'wx', 0o600);
  try {
    try {
      await fh.writeFile(text, 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    try {
      await link(tmpPath, targetPath);
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      return false;
    }
  } finally {
    try {
      await unlink(tmpPath);
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('Could not clean temporary CAS file:', err.message);
      }
    }
  }
}

export function emptyV4State() {
  return {
    format: 'concresco-v4.0',
    settings: {},
    scopes: [],
    presences: [],
    participations: [],
    identityAssertions: [],
    anchorEquivalences: [],
    proposals: [],
    workingContexts: [],
    events: [],
    surfacingItems: []
  };
}

export async function openCasStore(directory) {
  const root = resolve(directory);
  const artifactsDir = join(root, 'v4-artifacts');
  const rowChunksDir = join(root, 'v4-row-chunks');
  const revisionsDir = join(root, 'v4-revisions');
  const transitionsDir = join(root, 'v4-transitions');
  await Promise.all([
    artifactsDir,
    rowChunksDir,
    revisionsDir,
    transitionsDir
  ].map(d => mkdir(d, { recursive: true, mode: 0o700 })));

  let knownHead = INITIAL_V4_REVISION;
  const knownDigests = new Set();

  async function writeJsonObject(dir, value) {
    const text = JSON.stringify(value) + '\n';
    const digest = sha256(text);
    if (knownDigests.has(digest)) return digest;
    const target = join(dir, `${digest}.json`);
    let exists = false;
    try {
      await access(target);
      exists = true;
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    if (!exists) await installImmutableFile(target, text);
    knownDigests.add(digest);
    return digest;
  }

  async function readJsonObject(dir, digest) {
    if (!DIGEST_RE.test(digest)) {
      throw new Error(`Invalid CAS digest: ${digest}`);
    }
    const text = await readFile(join(dir, `${digest}.json`), 'utf8');
    if (sha256(text) !== digest) {
      throw new Error(`CAS integrity check failed for ${digest}`);
    }
    return JSON.parse(text);
  }

  /**
   * Opt 6 — Shard large dataset rows into immutable CAS chunk artifacts.
   * Returns a cloned presence with `representation.rows` externalized to `rowChunks`
   * when row length exceeds ROW_SHARD_THRESHOLD.
   */
  async function shardLargeDatasets(presence) {
    let changed = false;
    const nextVersions = [];
    for (const ver of presence.versions || []) {
      const rep = ver.representation;
      if (rep && rep.type === 'dataset' && Array.isArray(rep.rows) && rep.rows.length > ROW_SHARD_THRESHOLD) {
        changed = true;
        const chunks = [];
        for (let i = 0; i < rep.rows.length; i += ROW_CHUNK_SIZE) {
          const slice = rep.rows.slice(i, i + ROW_CHUNK_SIZE);
          const digest = await writeJsonObject(rowChunksDir, {
            format: 'row-chunk-v1',
            keyColumn: rep.keyColumn,
            columns: rep.columns,
            offset: i,
            rows: slice
          });
          const firstKey = extractRowKey(rep, slice[0]);
          const lastKey = extractRowKey(rep, slice[slice.length - 1]);
          chunks.push({ digest, count: slice.length, firstKey, lastKey });
        }
        const { rows: _omit, ...restRep } = rep;
        nextVersions.push({
          ...ver,
          representation: {
            ...restRep,
            rowCount: rep.rows.length,
            rowChunks: chunks
          }
        });
      } else {
        nextVersions.push(ver);
      }
    }
    return changed ? { ...presence, versions: nextVersions } : presence;
  }

  async function readRowChunk(digest) {
    return readJsonObject(rowChunksDir, digest);
  }

  async function readRowSlice(rowChunks = [], offset = 0, limit = 50) {
    const out = [];
    let cursor = 0;
    const end = offset + limit;
    for (const chunk of rowChunks) {
      const chunkStart = cursor;
      const chunkEnd = cursor + chunk.count;
      cursor = chunkEnd;
      if (chunkEnd <= offset) continue;
      if (chunkStart >= end) break;
      const loaded = await readRowChunk(chunk.digest);
      const localStart = Math.max(0, offset - chunkStart);
      const localEnd = Math.min(chunk.count, end - chunkStart);
      for (let i = localStart; i < localEnd; i++) {
        out.push(loaded.rows[i]);
      }
    }
    return out;
  }

  async function currentRevision() {
    for (let attempt = 0; attempt < 16; attempt++) {
      let rev = knownHead;
      const seen = new Set();
      let restart = false;
      while (true) {
        if (seen.has(rev)) throw new Error('CAS v4 revision cycle detected');
        seen.add(rev);
        let next;
        try {
          next = (await readFile(join(transitionsDir, rev), 'utf8')).trim();
        } catch (err) {
          if (err.code !== 'ENOENT') throw err;
          if (knownHead !== rev && !seen.has(knownHead)) {
            restart = true;
            break;
          }
          knownHead = rev;
          return rev;
        }
        if (!DIGEST_RE.test(next) || next === INITIAL_V4_REVISION) {
          throw new Error('Invalid CAS v4 transition link');
        }
        rev = next;
      }
      if (!restart) break;
    }
    throw new Error('CAS v4 revision advanced repeatedly during read');
  }

  async function readManifest(revision) {
    if (revision === INITIAL_V4_REVISION) {
      return { format: 'concresco-v4-manifest-1', base: null, operation: null, settings: {}, groups: {} };
    }
    return readJsonObject(revisionsDir, revision);
  }

  async function readArtifact(digest) {
    return readJsonObject(artifactsDir, digest);
  }

  /**
   * Read an entire revision state (used by migrator, reconcile, and rebuildFromCas).
   * Large dataset rows remain externalized in rowChunks unless hydrateRows is requested.
   */
  async function readRevision(revision, { groupFilter = null } = {}) {
    if (revision === INITIAL_V4_REVISION) {
      return { revision, state: emptyV4State(), operation: null };
    }
    const manifest = await readManifest(revision);
    const state = {
      format: manifest.format || 'concresco-v4.0',
      settings: manifest.settings || {},
      scopes: [],
      presences: [],
      participations: [],
      identityAssertions: [],
      anchorEquivalences: [],
      proposals: [],
      workingContexts: [],
      events: [],
      surfacingItems: []
    };
    const groupsToRead = groupFilter ? V4_GROUPS.filter(g => groupFilter.includes(g)) : V4_GROUPS;
    const BATCH = 64;
    for (const g of groupsToRead) {
      const refs = manifest.groups?.[g] || [];
      const arr = new Array(refs.length);
      for (let i = 0; i < refs.length; i += BATCH) {
        const slice = refs.slice(i, i + BATCH);
        const loaded = await Promise.all(slice.map(r => readArtifact(r.digest)));
        for (let j = 0; j < loaded.length; j++) arr[i + j] = loaded[j];
      }
      state[g] = arr;
    }
    return { revision, state, operation: manifest.operation || null, manifest };
  }

  /**
   * Commit a full v4 state atomically against expectedBase.
   */
  async function commit(expectedBase, state, operation = null) {
    const actual = await currentRevision();
    if (actual !== expectedBase) {
      const err = new Error(`REVISION_CONFLICT: expected ${expectedBase}, current is ${actual}`);
      err.code = 'REVISION_CONFLICT';
      err.currentRevision = actual;
      throw err;
    }
    const groupRefs = {};
    const BATCH = 64;
    for (const g of V4_GROUPS) {
      const list = state[g] || [];
      const refs = new Array(list.length);
      for (let i = 0; i < list.length; i += BATCH) {
        const slice = list.slice(i, i + BATCH);
        const written = await Promise.all(slice.map(async entry => {
          const normalized = g === 'presences' ? await shardLargeDatasets(entry) : entry;
          const digest = await writeJsonObject(artifactsDir, normalized);
          return { id: normalized.id, digest };
        }));
        for (let j = 0; j < written.length; j++) refs[i + j] = written[j];
      }
      groupRefs[g] = refs;
    }
    const manifest = {
      format: 'concresco-v4-manifest-1',
      base: expectedBase,
      at: new Date().toISOString(),
      operation,
      settings: state.settings || {},
      groups: groupRefs
    };
    const revDigest = await writeJsonObject(revisionsDir, manifest);
    const linked = await installImmutableFile(join(transitionsDir, expectedBase), revDigest + '\n');
    if (!linked) {
      const err = new Error(`REVISION_CONFLICT: concurrent write won base ${expectedBase}`);
      err.code = 'REVISION_CONFLICT';
      throw err;
    }
    knownHead = revDigest;
    return { revision: revDigest, manifest };
  }

  /**
   * Incremental append/upsert commit for a single group (used for WorkingContext saves,
   * quick-capture sparks, etc.) without rewriting unrelated artifacts.
   */
  async function commitUpsert(expectedBase, group, entries, operation = null) {
    if (!V4_GROUPS.includes(group)) throw new Error(`Unknown v4 group: ${group}`);
    const actual = await currentRevision();
    if (actual !== expectedBase) {
      const err = new Error(`REVISION_CONFLICT: expected ${expectedBase}, current is ${actual}`);
      err.code = 'REVISION_CONFLICT';
      err.currentRevision = actual;
      throw err;
    }
    const prevManifest = await readManifest(expectedBase);
    const nextGroups = { ...(prevManifest.groups || {}) };
    const currentRefs = [...(nextGroups[group] || [])];
    const indexById = new Map(currentRefs.map((r, idx) => [r.id, idx]));

    for (const entry of entries) {
      const normalized = group === 'presences' ? await shardLargeDatasets(entry) : entry;
      const digest = await writeJsonObject(artifactsDir, normalized);
      const ref = { id: normalized.id, digest };
      if (indexById.has(normalized.id)) {
        currentRefs[indexById.get(normalized.id)] = ref;
      } else {
        indexById.set(normalized.id, currentRefs.length);
        currentRefs.push(ref);
      }
    }
    nextGroups[group] = currentRefs;
    const manifest = {
      format: 'concresco-v4-manifest-1',
      base: expectedBase,
      at: new Date().toISOString(),
      operation,
      settings: prevManifest.settings || {},
      groups: nextGroups
    };
    const revDigest = await writeJsonObject(revisionsDir, manifest);
    const linked = await installImmutableFile(join(transitionsDir, expectedBase), revDigest + '\n');
    if (!linked) {
      const err = new Error(`REVISION_CONFLICT: concurrent write won base ${expectedBase}`);
      err.code = 'REVISION_CONFLICT';
      throw err;
    }
    knownHead = revDigest;
    return { revision: revDigest, manifest };
  }

  /**
   * M1 Constraint #6 — Incremental Copy-on-Write Patch for Chunked Large Datasets.
   * Modifies/deletes/appends specific rows by rowKey, writes ONLY touched chunk artifact(s),
   * and reuses the EXACT SHA-256 digests of all untouched chunks!
   */
  async function patchDatasetChunks(existingRep, {
    upsertRows = [],
    deleteRowKeys = [],
    caliberNote = undefined,
    releaseVintage = undefined,
    validPeriod = undefined
  } = {}) {
    const deleteSet = new Set(deleteRowKeys.map(String));
    const upsertMap = new Map();
    for (const r of upsertRows) {
      const k = extractRowKey(existingRep, r);
      if (k === undefined) throw new Error(`Cannot determine rowKey (${existingRep.keyColumn}) for upserted row`);
      upsertMap.set(String(k), r);
    }

    const oldChunks = existingRep.rowChunks || [];
    const nextChunks = [];
    const handledKeys = new Set();
    const rowChanges = [];
    const rewrittenChunks = [];
    let touchedChunks = 0;
    let reusedChunks = 0;
    let globalRowOffset = 0;

    for (let ci = 0; ci < oldChunks.length; ci++) {
      const chunk = oldChunks[ci];
      // Fast range skip when keys are lexically ordered (e.g. R000000..R099999)
      const mayTouch = [...deleteSet, ...upsertMap.keys()].some(k => {
        if (!chunk.firstKey || !chunk.lastKey) return true;
        return k >= chunk.firstKey && k <= chunk.lastKey;
      });
      if (!mayTouch) {
        nextChunks.push(chunk);
        reusedChunks++;
        globalRowOffset += chunk.count;
        continue;
      }

      const loaded = await readRowChunk(chunk.digest);
      let chunkModified = false;
      const nextRows = [];
      for (let i = 0; i < loaded.rows.length; i++) {
        const raw = loaded.rows[i];
        const k = extractRowKey(existingRep, raw);
        const kStr = k !== undefined ? String(k) : '';
        if (deleteSet.has(kStr)) {
          chunkModified = true;
          rowChanges.push({ rowKey: kStr, action: 'delete', rowIndex: globalRowOffset + i });
          continue;
        }
        if (upsertMap.has(kStr)) {
          const replacement = upsertMap.get(kStr);
          nextRows.push(replacement);
          handledKeys.add(kStr);
          chunkModified = true;
          rowChanges.push({ rowKey: kStr, action: 'upsert', localRow: replacement });
        } else {
          nextRows.push(raw);
        }
      }

      if (!chunkModified) {
        nextChunks.push(chunk);
        reusedChunks++;
        globalRowOffset += chunk.count;
        continue;
      }

      touchedChunks++;
      if (nextRows.length > 0) {
        const digest = await writeJsonObject(rowChunksDir, {
          format: 'row-chunk-v1',
          keyColumn: existingRep.keyColumn,
          columns: existingRep.columns,
          offset: globalRowOffset,
          rows: nextRows
        });
        const firstKey = extractRowKey(existingRep, nextRows[0]);
        const lastKey = extractRowKey(existingRep, nextRows[nextRows.length - 1]);
        nextChunks.push({ digest, count: nextRows.length, firstKey, lastKey });
        rewrittenChunks.push({
          oldDigest: chunk.digest,
          newDigest: digest,
          startIndex: globalRowOffset,
          rows: nextRows.map((r, i) => ({
            rowKey: String(extractRowKey(existingRep, r)),
            rowIndex: globalRowOffset + i,
            chunkOffset: i,
            searchText: Array.isArray(r) ? r.join(' ') : Object.values(r).join(' ')
          }))
        });
        for (const ch of rowChanges) {
          if (ch.action === 'upsert' && !ch.chunkDigest) {
            const idx = nextRows.findIndex(r => String(extractRowKey(existingRep, r)) === ch.rowKey);
            if (idx >= 0) {
              ch.chunkDigest = digest;
              ch.chunkOffset = idx;
              ch.rowIndex = globalRowOffset + idx;
              ch.searchText = Array.isArray(ch.localRow) ? ch.localRow.join(' ') : Object.values(ch.localRow).join(' ');
              delete ch.localRow;
            }
          }
        }
        globalRowOffset += nextRows.length;
      } else {
        rewrittenChunks.push({ oldDigest: chunk.digest, newDigest: null, startIndex: globalRowOffset, rows: [] });
      }
    }

    // Append any new rows not present in existing chunks
    const newRows = [];
    for (const [k, r] of upsertMap.entries()) {
      if (!handledKeys.has(k)) newRows.push(r);
    }
    if (newRows.length > 0) {
      const appendDigest = await writeJsonObject(rowChunksDir, {
        format: 'row-chunk-v1',
        keyColumn: existingRep.keyColumn,
        columns: existingRep.columns,
        offset: globalRowOffset,
        rows: newRows
      });
      touchedChunks++;
      nextChunks.push({
        digest: appendDigest,
        count: newRows.length,
        firstKey: extractRowKey(existingRep, newRows[0]),
        lastKey: extractRowKey(existingRep, newRows[newRows.length - 1])
      });
      for (let i = 0; i < newRows.length; i++) {
        const r = newRows[i];
        rowChanges.push({
          rowKey: String(extractRowKey(existingRep, r)),
          action: 'upsert',
          chunkDigest: appendDigest,
          chunkOffset: i,
          rowIndex: globalRowOffset + i,
          searchText: Array.isArray(r) ? r.join(' ') : Object.values(r).join(' ')
        });
      }
      globalRowOffset += newRows.length;
    }

    const nextRep = {
      ...existingRep,
      rowCount: globalRowOffset,
      rowChunks: nextChunks,
      ...(caliberNote !== undefined ? { caliberNote } : {}),
      ...(releaseVintage !== undefined ? { releaseVintage } : {}),
      ...(validPeriod !== undefined ? { validPeriod } : {})
    };

    return {
      nextRepresentation: nextRep,
      touchedChunks,
      reusedChunks,
      totalChunks: nextChunks.length,
      rowChanges,
      rewrittenChunks
    };
  }

  /**
   * M1 Atomic Multi-Group CAS Transaction
   * Upserts entries across multiple v4 groups in a SINGLE immutable CAS revision!
   */
  async function commitMultiGroup(expectedBase, patchByGroup, operation = null) {
    const actual = await currentRevision();
    if (actual !== expectedBase) {
      const err = new Error(`REVISION_CONFLICT: expected ${expectedBase}, current is ${actual}`);
      err.code = 'REVISION_CONFLICT';
      err.currentRevision = actual;
      throw err;
    }
    const prevManifest = await readManifest(expectedBase);
    const nextGroups = { ...(prevManifest.groups || {}) };

    for (const [group, entries] of Object.entries(patchByGroup || {})) {
      if (!V4_GROUPS.includes(group)) throw new Error(`Unknown v4 group: ${group}`);
      if (!Array.isArray(entries) || entries.length === 0) continue;
      const currentRefs = [...(nextGroups[group] || [])];
      const indexById = new Map(currentRefs.map((r, idx) => [r.id, idx]));
      for (const entry of entries) {
        const normalized = group === 'presences' ? await shardLargeDatasets(entry) : entry;
        const digest = await writeJsonObject(artifactsDir, normalized);
        const ref = { id: normalized.id, digest };
        if (indexById.has(normalized.id)) {
          currentRefs[indexById.get(normalized.id)] = ref;
        } else {
          indexById.set(normalized.id, currentRefs.length);
          currentRefs.push(ref);
        }
      }
      nextGroups[group] = currentRefs;
    }

    const manifest = {
      format: 'concresco-v4-manifest-1',
      base: expectedBase,
      at: new Date().toISOString(),
      operation,
      settings: prevManifest.settings || {},
      groups: nextGroups
    };
    const revDigest = await writeJsonObject(revisionsDir, manifest);
    const linked = await installImmutableFile(join(transitionsDir, expectedBase), revDigest + '\n');
    if (!linked) {
      const err = new Error(`REVISION_CONFLICT: concurrent write won base ${expectedBase}`);
      err.code = 'REVISION_CONFLICT';
      throw err;
    }
    knownHead = revDigest;
    return { revision: revDigest, manifest };
  }

  return {
    root,
    artifactsDir,
    rowChunksDir,
    revisionsDir,
    transitionsDir,
    currentRevision,
    readManifest,
    readArtifact,
    readRevision,
    readRowChunk,
    readRowSlice,
    writeJsonObject,
    shardLargeDatasets,
    patchDatasetChunks,
    commit,
    commitUpsert,
    commitMultiGroup
  };
}
