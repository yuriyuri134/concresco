import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { WorkspaceError } from './store.js';

export const allScopes = ['read', 'write', 'propose', 'edit-workspace', 'backup', 'publish'];
const tokenPattern = /^[a-zA-Z0-9_-]{43}$/;
const digest = token => createHash('sha256').update(token).digest('hex');

export function runtimePaths(env = process.env) {
  const directory = resolve(env.CONCRESCO_WORKSPACE || join(homedir(), '.concresco', 'workspaces', 'default'));
  return { directory, access: resolve(env.CONCRESCO_ACCESS || directory + '.access') };
}

export async function createCredential(directory, participant, scopes) {
  if (typeof participant !== 'string' || !participant.trim() || participant.length > 80) {
    throw Error('A participant name of up to 80 characters is required.');
  }
  if (!scopes.length || scopes.some(scope => !allScopes.includes(scope))) throw Error('Unknown permission.');
  const token = randomBytes(32).toString('base64url');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const destination = join(directory, digest(token) + '.json');
  const temporary = join(directory, randomUUID() + '.tmp');
  const actor = { id: participant, scopes: [...new Set(scopes)] };
  await writeFile(temporary, JSON.stringify(actor) + '\n', { flag: 'wx', mode: 0o600 });
  await rename(temporary, destination);
  return token;
}

export async function authenticate(directory, header) {
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!tokenPattern.test(token)) throw unauthorized();
  try {
    const actor = JSON.parse(await readFile(join(directory, digest(token) + '.json'), 'utf8'));
    if (typeof actor.id !== 'string' || !Array.isArray(actor.scopes) ||
        !actor.scopes.every(scope => allScopes.includes(scope))) throw unauthorized();
    return actor;
  } catch (error) {
    if (error.code === 'ENOENT') throw unauthorized();
    throw error;
  }
}

function unauthorized() {
  return new WorkspaceError(401, 'unauthorized', 'A credential for this workspace is required.');
}
