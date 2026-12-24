import { createHash, randomUUID } from 'node:crypto';
import { access, link, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const groups = ['items', 'spaces', 'relations', 'proposals', 'events'];
export const initialRevision = '0'.repeat(64);
const revisionPattern = /^[a-f0-9]{64}$/;
const MAX_ARTIFACT_CACHE = 20_000;
const MAX_ARTIFACT_CACHE_BYTES = 128 * 1024 * 1024;
const MAX_KNOWN_DIGESTS = 50_000;
const MAX_MANIFEST_CACHE = 4;
const encode = value => JSON.stringify(value, null, 2) + '\n';
const digest = text => createHash('sha256').update(text).digest('hex');

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) deepFreeze(value[i]);
  } else {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) deepFreeze(value[keys[i]]);
  }
  return value;
}

function lruSet(map, key, value, max) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > max) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
}

function touchSet(set, value, max) {
  if (set.has(value)) set.delete(value);
  set.add(value);
  while (set.size > max) {
    const oldest = set.values().next().value;
    set.delete(oldest);
  }
}

export class WorkspaceError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export function emptyWorkspace() {
  return {
    format: 'concresco-local-v3', items: [], spaces: [], relations: [], proposals: [], events: [],
    sim: { mpc: .65, spend: 10 }, author: '本地参与者'
  };
}

async function installFile(path, text) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  const file = await open(temporary, 'wx', 0o600);
  let committed = false;
  try {
    try {
      await file.writeFile(text, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, path);
      committed = true;
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      committed = true;
      return false;
    }
  } finally {
    try {
      await unlink(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT' && committed) {
        console.warn('Could not remove temporary workspace file:', cleanupError.message);
      }
    }
  }
}

export async function openStore(workspacePath) {
  const directory = resolve(workspacePath);
  const objects = join(directory, 'artifacts');
  const commits = join(directory, 'revisions');
  const transitions = join(directory, 'transitions');
  await Promise.all([objects, commits, transitions].map(path => mkdir(path, { recursive: true, mode: 0o700 })));
  let knownHead = initialRevision;

  // Content-addressed immutable caches: entries are verified against SHA-256 on load,
  // deep-frozen so callers can never mutate cached data, and bounded with LRU + byte budgets.
  const artifactCache = new Map();
  let artifactCacheBytes = 0;
  const manifestCache = new Map();
  const knownDigests = new Set();
  const digestByObject = new WeakMap();
  const inFlightRevisions = new Map();

  function cacheArtifact(id, value, bytes) {
    if (artifactCache.has(id)) {
      artifactCacheBytes -= artifactCache.get(id).bytes;
      artifactCache.delete(id);
    }
    artifactCache.set(id, { value, bytes });
    artifactCacheBytes += bytes;
    while (artifactCache.size > MAX_ARTIFACT_CACHE || (artifactCache.size > 1 && artifactCacheBytes > MAX_ARTIFACT_CACHE_BYTES)) {
      const oldestKey = artifactCache.keys().next().value;
      artifactCacheBytes -= artifactCache.get(oldestKey).bytes;
      artifactCache.delete(oldestKey);
    }
    touchSet(knownDigests, id, MAX_KNOWN_DIGESTS);
    digestByObject.set(value, id);
  }

  function evictOldSnapshotBuffers(activeRevision) {
    for (const [rev, entry] of manifestCache) {
      if (rev !== activeRevision) entry.snapshotBuffer = null;
    }
  }

  async function currentRevision() {
    for (let attempt = 0; attempt < 16; attempt++) {
      let revision = knownHead;
      const visited = new Set();
      let restart = false;
      while (true) {
        if (visited.has(revision)) throw Error('Workspace revision chain has a cycle.');
        visited.add(revision);
        let next;
        try {
          next = (await readFile(join(transitions, revision), 'utf8')).trim();
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          // Never move the process cache backwards if another request advanced it.
          if (knownHead !== revision && !visited.has(knownHead)) {
            restart = true;
            break;
          }
          knownHead = revision;
          return revision;
        }
        if (!revisionPattern.test(next) || next === initialRevision) throw Error('Invalid workspace revision link.');
        revision = next;
      }
      if (!restart) break;
    }
    throw Error('Workspace revision advanced repeatedly during read.');
  }

  async function readObject(folder, id, useCache = true) {
    if (!revisionPattern.test(id)) throw Error('Invalid workspace artifact digest.');
    if (useCache && folder === objects && artifactCache.has(id)) {
      const hit = artifactCache.get(id);
      cacheArtifact(id, hit.value, hit.bytes);
      return hit.value;
    }
    const text = await readFile(join(folder, id + '.json'), 'utf8');
    if (digest(text) !== id) throw Error('Workspace artifact failed its integrity check.');
    const value = JSON.parse(text);
    if (useCache && folder === objects) {
      deepFreeze(value);
      cacheArtifact(id, value, Buffer.byteLength(text, 'utf8'));
    }
    return value;
  }

  async function readRevisionEntry(revision) {
    if (manifestCache.has(revision)) {
      const hit = manifestCache.get(revision);
      lruSet(manifestCache, revision, hit, MAX_MANIFEST_CACHE);
      return hit;
    }
    if (inFlightRevisions.has(revision)) return inFlightRevisions.get(revision);
    const loading = (async () => {
      let entry;
      if (revision === initialRevision) {
        const state = deepFreeze(emptyWorkspace());
        entry = { revision, state, operation: null, snapshotBuffer: null };
      } else {
        const manifest = await readObject(commits, revision, false);
        if (manifest.format !== 1) throw Error('Unsupported workspace storage format.');
        const state = { ...manifest.settings };
        const groupResults = await Promise.all(groups.map(group =>
          Promise.all(manifest.artifacts[group].map(async item => {
            const value = await readObject(objects, item.digest, true);
            if (value.id !== item.id) throw Error('Workspace artifact ID does not match its manifest.');
            return value;
          }))
        ));
        for (let i = 0; i < groups.length; i++) {
          state[groups[i]] = groupResults[i];
        }
        deepFreeze(state);
        entry = { revision, state, operation: deepFreeze(manifest.operation), snapshotBuffer: null };
      }
      lruSet(manifestCache, revision, entry, MAX_MANIFEST_CACHE);
      return entry;
    })();
    inFlightRevisions.set(revision, loading);
    try {
      return await loading;
    } finally {
      inFlightRevisions.delete(revision);
    }
  }

  async function readRevisionFrozen(revision) {
    const entry = await readRevisionEntry(revision);
    return { revision: entry.revision, state: entry.state, operation: entry.operation };
  }

  async function readRevision(revision) {
    const entry = await readRevisionEntry(revision);
    return {
      revision: entry.revision,
      state: structuredClone(entry.state),
      operation: entry.operation === null ? null : structuredClone(entry.operation)
    };
  }

  async function snapshotBuffer() {
    const rev = await currentRevision();
    const entry = await readRevisionEntry(rev);
    if (!entry.snapshotBuffer) {
      evictOldSnapshotBuffers(rev);
      entry.snapshotBuffer = Buffer.from(
        JSON.stringify({ revision: entry.revision, state: entry.state, operation: entry.operation }),
        'utf8'
      );
    }
    return { revision: entry.revision, buffer: entry.snapshotBuffer };
  }

  async function writeObject(folder, value) {
    if (folder === objects && value && typeof value === 'object' && Object.isFrozen(value)) {
      const knownId = digestByObject.get(value);
      if (knownId && knownDigests.has(knownId)) {
        touchSet(knownDigests, knownId, MAX_KNOWN_DIGESTS);
        if (artifactCache.has(knownId)) {
          const hit = artifactCache.get(knownId);
          cacheArtifact(knownId, hit.value, hit.bytes);
          return { id: knownId, cached: hit.value };
        }
      }
    }
    const text = encode(value);
    const id = digest(text);
    const bytes = Buffer.byteLength(text, 'utf8');
    if (folder === objects && knownDigests.has(id)) {
      touchSet(knownDigests, id, MAX_KNOWN_DIGESTS);
      if (!artifactCache.has(id)) {
        // Parse from serialized JSON so cached shape matches on-disk JSON (no undefined own keys).
        const normalizedValue = deepFreeze(JSON.parse(text));
        cacheArtifact(id, normalizedValue, bytes);
      } else {
        const hit = artifactCache.get(id);
        cacheArtifact(id, hit.value, hit.bytes);
      }
      return { id, cached: artifactCache.get(id).value };
    }
    const target = join(folder, id + '.json');
    let exists = false;
    try {
      await access(target);
      exists = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!exists) await installFile(target, text);
    if (folder === objects) {
      const normalizedValue = deepFreeze(JSON.parse(text));
      cacheArtifact(id, normalizedValue, bytes);
      return { id, cached: normalizedValue };
    }
    return { id, cached: null };
  }

  async function readFrozen() {
    return readRevisionFrozen(await currentRevision());
  }

  async function read() {
    return readRevision(await currentRevision());
  }

  async function commit(base, state, operation) {
    if (await currentRevision() !== base) throw await conflict();
    const settings = { ...state };
    const artifacts = {};
    const frozenState = {};
    for (const group of groups) {
      delete settings[group];
      const entries = state[group];
      // Process artifact writes in bounded parallel batches for fast NTFS throughput
      // while skipping access/fsync completely for already-known immutable digests.
      const refs = new Array(entries.length);
      const frozenEntries = new Array(entries.length);
      const BATCH = 32;
      for (let i = 0; i < entries.length; i += BATCH) {
        const slice = entries.slice(i, i + BATCH);
        const written = await Promise.all(slice.map(entry => writeObject(objects, entry)));
        for (let j = 0; j < written.length; j++) {
          refs[i + j] = { id: slice[j].id, digest: written[j].id };
          frozenEntries[i + j] = written[j].cached;
        }
      }
      artifacts[group] = refs;
      frozenState[group] = frozenEntries;
    }
    const normalizedSettings = JSON.parse(JSON.stringify(settings));
    const normalizedOperation = operation === null ? null : JSON.parse(JSON.stringify(operation));
    const manifest = { format: 1, base, operation: normalizedOperation, settings: normalizedSettings, artifacts };
    const { id: revision } = await writeObject(commits, manifest);
    // Linking a fully written file is an atomic compare-and-set on this base.
    // Concurrent services can install at most one successor on the same filesystem.
    if (!await installFile(join(transitions, base), revision + '\n')) throw await conflict();
    knownHead = revision;
    evictOldSnapshotBuffers(revision);
    const nextState = deepFreeze({ ...normalizedSettings, ...frozenState });
    lruSet(manifestCache, revision, {
      revision,
      state: nextState,
      operation: deepFreeze(normalizedOperation),
      snapshotBuffer: null
    }, MAX_MANIFEST_CACHE);
    return { revision };
  }

  async function conflict() {
    return new WorkspaceError(409, 'revision_conflict', 'Workspace changed. Reload and retry against the new revision.', {
      revision: await currentRevision()
    });
  }

  return { directory, read, readFrozen, readRevision, readRevisionFrozen, snapshotBuffer, currentRevision, commit, conflict };
}
