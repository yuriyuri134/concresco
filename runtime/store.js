import { createHash, randomUUID } from 'node:crypto';
import { access, link, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const groups = ['items', 'spaces', 'relations', 'proposals', 'events'];
export const initialRevision = '0'.repeat(64);
const revisionPattern = /^[a-f0-9]{64}$/;
const encode = value => JSON.stringify(value, null, 2) + '\n';
const digest = text => createHash('sha256').update(text).digest('hex');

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
  try {
    try {
      await file.writeFile(text, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, path);
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      return false;
    }
  } finally {
    await unlink(temporary);
  }
}

export async function openStore(workspacePath) {
  const directory = resolve(workspacePath);
  const objects = join(directory, 'artifacts');
  const commits = join(directory, 'revisions');
  const transitions = join(directory, 'transitions');
  await Promise.all([objects, commits, transitions].map(path => mkdir(path, { recursive: true, mode: 0o700 })));
  let knownHead = initialRevision;

  async function currentRevision() {
    let revision = knownHead;
    const visited = new Set();
    while (true) {
      if (visited.has(revision)) throw Error('Workspace revision chain has a cycle.');
      visited.add(revision);
      let next;
      try {
        next = (await readFile(join(transitions, revision), 'utf8')).trim();
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        // Never move the process cache backwards if another request advanced it.
        if (knownHead !== revision && !visited.has(knownHead)) return currentRevision();
        knownHead = revision;
        return revision;
      }
      if (!revisionPattern.test(next) || next === initialRevision) throw Error('Invalid workspace revision link.');
      revision = next;
    }
  }

  async function readObject(folder, id) {
    if (!revisionPattern.test(id)) throw Error('Invalid workspace artifact digest.');
    const text = await readFile(join(folder, id + '.json'), 'utf8');
    if (digest(text) !== id) throw Error('Workspace artifact failed its integrity check.');
    return JSON.parse(text);
  }

  async function readRevision(revision) {
    if (revision === initialRevision) return { revision, state: emptyWorkspace(), operation: null };
    const manifest = await readObject(commits, revision);
    if (manifest.format !== 1) throw Error('Unsupported workspace storage format.');
    const state = { ...manifest.settings };
    for (const group of groups) {
      state[group] = await Promise.all(manifest.artifacts[group].map(async entry => {
        const value = await readObject(objects, entry.digest);
        if (value.id !== entry.id) throw Error('Workspace artifact ID does not match its manifest.');
        return value;
      }));
    }
    return { revision, state, operation: manifest.operation };
  }

  async function writeObject(folder, value) {
    const text = encode(value);
    const id = digest(text);
    const target = join(folder, id + '.json');
    try {
      await access(target);
      return id;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await installFile(target, text);
    return id;
  }

  async function read() {
    return readRevision(await currentRevision());
  }

  async function commit(base, state, operation) {
    if (await currentRevision() !== base) throw await conflict();
    const settings = { ...state };
    const artifacts = {};
    for (const group of groups) {
      delete settings[group];
      artifacts[group] = [];
      for (const entry of state[group]) {
        artifacts[group].push({ id: entry.id, digest: await writeObject(objects, entry) });
      }
    }
    const revision = await writeObject(commits, { format: 1, base, operation, settings, artifacts });
    // Linking a fully written file is an atomic compare-and-set on this base.
    // Concurrent services can install at most one successor on the same filesystem.
    if (!await installFile(join(transitions, base), revision + '\n')) throw await conflict();
    return { revision };
  }

  async function conflict() {
    return new WorkspaceError(409, 'revision_conflict', 'Workspace changed. Reload and retry against the new revision.', {
      revision: await currentRevision()
    });
  }

  return { directory, read, readRevision, currentRevision, commit, conflict };
}
