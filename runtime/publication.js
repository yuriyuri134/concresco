import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import * as z from 'zod/v4';

const exec = promisify(execFile);
const identifier = z.string().min(1).max(200);
const packageSchema = z.object({
  format: z.literal('concresco-contribution-v1'),
  itemId: identifier, spaceId: identifier, base: identifier,
  title: z.string().trim().min(1).max(160), body: z.string().max(50_000), reason: z.string().max(3000)
}).strict();
const repoFormat = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9._-]{0,99}$/i;
const shaFormat = /^[a-f0-9]{64}$/;
const publicFolder = 'concresco-contributions';

export function validatePublication(data) {
  const publication = packageSchema.parse(data);
  const text = JSON.stringify(publication);
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b|\bsk-[A-Za-z0-9_-]{20,}\b|\bAKIA[0-9A-Z]{16}\b|\bxox[bpars]-[A-Za-z0-9-]{10,}\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/.test(text)) {
    throw Error('The publication contains recognizable credential material.');
  }
  return publication;
}

export function encodePublication(data) {
  return JSON.stringify(validatePublication(data), null, 2) + '\n';
}

export const publicationHash = text => createHash('sha256').update(text).digest('hex');

export function approvedPublication(text, approved) {
  if (typeof approved !== 'string' || !shaFormat.test(approved) || publicationHash(text) !== approved) {
    throw Error('The public artifact must match its explicitly approved SHA-256 digest.');
  }
  const data = validatePublication(JSON.parse(text));
  if (encodePublication(data) !== text) throw Error('Use the canonical public artifact produced by share-prepare.');
  return data;
}

function repositoryName(value) {
  if (!repoFormat.test(value ?? '') || value.endsWith('.git')) throw Error('Expected a GitHub owner/repository name.');
  return value;
}

function gitEnvironment() {
  const environment = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' };
  for (const name of ['CONCRESCO_TOKEN', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete environment[name];
  return environment;
}

export async function pushPublicationBranch(remote, text, approved, { openPullRequest } = {}) {
  const artifact = approvedPublication(text, approved);
  const root = await mkdtemp(join(tmpdir(), 'concresco-publication-'));
  const checkout = join(root, 'checkout');
  const branch = 'concresco/contribution/' + approved.slice(0, 24);
  const path = publicFolder + '/' + approved + '.json';
  const git = (args, cwd = checkout) => exec('git', ['-c', 'core.hooksPath=' + join(root, 'no-hooks'), ...args],
    { cwd, env: gitEnvironment(), timeout: 60_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
  try {
    await git(['clone', '--depth', '1', '--no-tags', '--single-branch', '--branch', 'main', '--', remote, checkout], root);
    const { stdout: existing } = await git(['ls-remote', '--heads', 'origin', 'refs/heads/' + branch]);
    if (existing.trim()) {
      await git(['fetch', '--no-tags', 'origin', 'refs/heads/' + branch]);
      let change;
      try {
        ({ stdout: change } = await git(['diff', '--name-status', 'origin/main...FETCH_HEAD']));
      } catch {
        await git(['fetch', '--unshallow', '--no-tags', 'origin', 'main']);
        await git(['fetch', '--no-tags', 'origin', 'refs/heads/' + branch]);
        ({ stdout: change } = await git(['diff', '--name-status', 'origin/main...FETCH_HEAD']));
      }
      const { stdout: published } = await git(['show', 'FETCH_HEAD:' + path]);
      if (change.trim() !== 'A\t' + path || published !== text) {
        throw Error('The publication branch exists with a different change.');
      }
    } else {
      await git(['switch', '-c', branch]);
      const directory = join(checkout, publicFolder);
      await mkdir(directory).catch(error => { if (error.code !== 'EEXIST') throw error; });
      if (!(await lstat(directory)).isDirectory()) throw Error('Public artifact destination must be a directory.');
      await writeFile(join(checkout, path), text, { flag: 'wx', mode: 0o600 });
      await git(['add', '--', path]);
      const { stdout: staged } = await git(['diff', '--cached', '--name-only']);
      if (staged.trim() !== path) throw Error('Unexpected staged content in the publication checkout.');
      await git(['-c', 'user.name=Concresco publication', '-c', 'user.email=concresco-dev@users.noreply.github.com',
        'commit', '-m', 'Propose public Concresco contribution ' + approved.slice(0, 12), '--', path]);
      await git(['push', 'origin', 'HEAD:refs/heads/' + branch]);
    }
    const pullRequest = openPullRequest && await openPullRequest(branch, artifact.title, path);
    return { branch, path, digest: approved, pullRequest };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const transientGhError = /EOF|ECONNRESET|ETIMEDOUT|EAI_AGAIN|TLS handshake timeout|connection reset|HTTP 50[234]/i;
const retryDelays = [400, 1000];

export function githubPublications(value = 'yuriyuri134/concresco', options = {}) {
  const repository = repositoryName(value);
  const gitRemote = 'https://github.com/' + repository + '.git';
  const runGh = options.runGh ?? (args => exec('gh', args, { env: gitEnvironment(), timeout: 60_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }));
  async function gh(args) {
    const { stdout } = await runGh(args);
    return stdout.trim();
  }
  async function ghRead(args) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await gh(args);
      } catch (error) {
        const detail = [error?.message, error?.stderr].filter(Boolean).join('\n');
        if (attempt >= 2 || !transientGhError.test(detail)) throw error;
        const waitMs = options.retryDelayMs ?? retryDelays[attempt];
        if (waitMs > 0) await delay(waitMs);
      }
    }
  }
  return {
    publish: (text, approved) => pushPublicationBranch(gitRemote, text, approved, {
      openPullRequest: async (branch, title, path) => {
        const existing = await ghRead(['pr', 'list', '--repo', repository, '--head', branch, '--state', 'all',
          '--json', 'url', '--jq', '.[0].url // empty']);
        return existing || gh(['pr', 'create', '--draft', '--repo', repository, '--base', 'main', '--head', branch,
          '--title', 'Concresco contribution: ' + title, '--body', 'Review the approved public artifact at `' + path + '`.']);
      }
    }),
    async read(number) {
      if (!/^[1-9][0-9]{0,8}$/.test(number ?? '')) throw Error('Expected a pull request number.');
      const pull = JSON.parse(await ghRead(['api', 'repos/' + repository + '/pulls/' + number]));
      const files = JSON.parse(await ghRead(['api', 'repos/' + repository + '/pulls/' + number + '/files?per_page=2']));
      if (pull.changed_files !== 1 || files.length !== 1 || pull.base.ref !== 'main' || files[0].status !== 'added') {
        throw Error('Expected a pull request that adds exactly one public contribution.');
      }
      const file = files[0];
      const name = file.filename.startsWith(publicFolder + '/') ? file.filename.slice(publicFolder.length + 1, -5) : '';
      if (!shaFormat.test(name) || file.filename !== publicFolder + '/' + name + '.json' || !/^[a-f0-9]{40}$/.test(file.sha)) {
        throw Error('Unrecognized public contribution path.');
      }
      const blob = JSON.parse(await ghRead(['api', 'repos/' + repository + '/git/blobs/' + file.sha]));
      if (blob.encoding !== 'base64' || blob.size > 400_000) throw Error('Invalid public contribution blob.');
      const text = Buffer.from(blob.content, 'base64').toString('utf8');
      const latestHead = await ghRead(['api', 'repos/' + repository + '/pulls/' + number, '--jq', '.head.sha']);
      if (latestHead !== pull.head.sha) throw Error('The pull request changed during review. Retry with the current head.');
      return {
        artifact: approvedPublication(text, name),
        digest: name,
        repository,
        headSha: pull.head.sha,
        url: 'https://github.com/' + repository + '/pull/' + number
      };
    }
  };
}
