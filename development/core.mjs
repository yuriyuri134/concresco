import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync, closeSync, existsSync, fstatSync, lstatSync, openSync,
  readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import * as z from 'zod/v4';

export const sha = value => createHash('sha256').update(value).digest('hex');
export const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const pathSchema = z.string().min(1).max(160);
export const page = { offset: z.number().int().min(0).optional().default(0) };
export const maxSize = 512 * 1024;
export const prefix = 'concresco_dev_';
export const DEFAULT_LAB_IMAGE = 'sha256:483ee2a90d3ef1518cc55083ec39258d597aea955712b051877b6c8ecbc4b611';

export const editablePaths = new Set([
  'index.html', 'studio.html', 'scripts/build.mjs',
  'src/dialogue.js', 'src/app.js', 'src/browser-workspace.js', 'src/data-table.js', 'src/domain.js', 'src/models.js',
  'src/packs.js', 'src/space-panel.css', 'src/space-panel.js', 'src/studio.js', 'src/style.css', 'src/views-objects.js',
  'runtime/agent.js', 'runtime/access.js', 'runtime/cli.js', 'runtime/client.js', 'runtime/dev-reader.mjs',
  'runtime/mcp.js', 'runtime/publication.js', 'runtime/research-host.mjs', 'runtime/server.js',
  'runtime/space-chat.mjs', 'runtime/space-core.mjs', 'runtime/space-driver.mjs', 'runtime/store.js', 'runtime/workspace.js',
  'tests/browser.test.mjs', 'tests/data-table.test.mjs', 'tests/git.test.mjs', 'tests/hardening.test.mjs', 'tests/journey.mjs',
  'tests/models.test.mjs', 'tests/security-dirty-dozen.test.mjs', 'tests/space-chat.test.mjs', 'tests/workspace.test.mjs'
]);

export const baseMetadata = ['AGENTS.md', 'package.json'];
export const suiteFiles = [
  'development/core.mjs',
  'development/development.mjs',
  'development/development.test.mjs',
  'development/labs.mjs',
  'development/labs.test.mjs',
  'runtime/SPACE-AGENT-NOTICES.md'
];
export const localMetadata = [
  'runtime/SPACE-AGENT-NOTICES.md', 'AGENTS.md', 'package.json', 'package-lock.json',
  'development/core.mjs', 'development/development.mjs', 'development/development.test.mjs',
  'development/gemini-dev-profile.mjs', 'development/labs.mjs', 'development/labs.test.mjs',
  'development/muse-engine.mjs', 'development/muse-server.mjs', 'development/development-local.mjs'
];

export const modulePath = n =>
  /^(?:runtime\/[a-z][a-z0-9-]{0,70}\.m?js|src\/[a-z][a-z0-9-]{0,70}\.(?:m?js|css)|tests\/[a-z][a-z0-9-]{0,70}\.test\.mjs)$/.test(n) &&
  !/\/(?:aux|con|prn|nul|com[0-9]|lpt[0-9])\./.test(n);

export class Rejection extends Error {}
export function check(ok, code) {
  if (!ok) throw new Rejection(code);
}

export function timingSafeEqualHex(actualHex, expectedHex) {
  if (typeof actualHex !== 'string' || typeof expectedHex !== 'string') return false;
  if (!/^[a-f0-9]{64}$/i.test(actualHex) || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const a = Buffer.from(actualHex.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
  return a.length === 32 && b.length === 32 && timingSafeEqual(a, b);
}

export function verifyCredentialFile(filePath, credential) {
  if (typeof credential !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(credential)) return false;
  if (!existsSync(filePath)) return false;
  const expected = readFileSync(filePath, 'utf8').trim();
  return timingSafeEqualHex(sha(credential), expected);
}

export function cleanEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SystemRoot|ComSpec|Path|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|ProgramFiles|ProgramData|DOCKER_CONFIG)$/i.test(key)));
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    ...extra
  };
}

export function safeDockerMountSource(dir) {
  const text = String(dir ?? '');
  check(text.length > 0 && !/[,\r\n\0]/.test(text), 'unsafe_mount_path');
  return text;
}

export function readSourceWithSig(root, name) {
  const file = join(root, name);
  check(realpathSync.native(file) === file && lstatSync(file).isFile(), 'unsafe_path');
  const fd = openSync(file, 'r');
  try {
    const stat = fstatSync(fd);
    check(stat.isFile() && stat.nlink === 1 && stat.size <= maxSize, 'unsafe_file');
    const data = readFileSync(fd);
    const text = data.toString('utf8');
    check(Buffer.from(text).equals(data) && !text.includes('\0'), 'invalid_utf8');
    return { text, sig: `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${stat.ino}` };
  } finally {
    closeSync(fd);
  }
}

export function readSource(root, name) {
  return readSourceWithSig(root, name).text;
}

export function replaceFile(file, content) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 });
  try {
    renameSync(temporary, file);
  } finally {
    try {
      if (existsSync(temporary)) unlinkSync(temporary);
    } catch {}
  }
}

export function chunkUtf16(text, offset = 0) {
  check(offset >= 0 && offset <= text.length && !(offset > 0 && /[\uDC00-\uDFFF]/.test(text[offset] || '')), 'invalid_offset');
  let end = Math.min(offset + 12000, text.length);
  while (end > offset && Buffer.byteLength(JSON.stringify(text.slice(offset, end))) > 12500) {
    end = offset + Math.floor((end - offset) * 0.85);
  }
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end--;
  const pageText = text.slice(offset, end);
  return {
    text: pageText,
    next: end < text.length ? end : null,
    offset,
    total: text.length,
    pageSha256: sha(pageText),
    bytes: Buffer.byteLength(text, 'utf8')
  };
}

export function snapshot(root, names) {
  const files = names.map(name => [name, readSource(root, name)]);
  return { files, version: sha(JSON.stringify(files)) };
}

export function searchSnapshots(files, query, offset = 0) {
  const matches = [];
  let count = 0;
  for (const [file, text] of files) {
    for (const [i, line] of text.split('\n').entries()) {
      const column = line.indexOf(query);
      if (column < 0 || count++ < offset) continue;
      if (matches.length === 50) return { matches, next: offset + 50 };
      matches.push({ path: file, line: i + 1, text: line.slice(Math.max(0, column - 60), column + 180) });
    }
  }
  return { matches, next: null };
}

export function checkSyntax(root, env, name, content) {
  check(/\.m?js$/.test(name), 'unsupported_type');
  try {
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: content, env, cwd: root, windowsHide: true, timeout: 5000, stdio: ['pipe', 'ignore', 'pipe']
    });
  } catch {
    throw new Rejection('syntax_error');
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function acquireLock(lockPath, staleMs = 120_000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      try {
        writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
      } catch {}
      return fd;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let stale = false;
      try {
        const info = JSON.parse(readFileSync(lockPath, 'utf8'));
        const age = Date.now() - Number(info?.startedAt || 0);
        if (age > staleMs && (!Number.isInteger(info?.pid) || !isPidAlive(info.pid))) {
          stale = true;
        }
      } catch {
        try {
          if (Date.now() - lstatSync(lockPath).mtimeMs > staleMs) stale = true;
        } catch {}
      }
      if (stale && attempt === 0) {
        try { unlinkSync(lockPath); } catch {}
        continue;
      }
      throw new Rejection('busy');
    }
  }
  throw new Rejection('busy');
}

export function releaseLock(fd, lockPath) {
  if (fd === undefined) return;
  try { closeSync(fd); } catch {}
  try { unlinkSync(lockPath); } catch {}
}

export function safeAudit(stateDir, payload) {
  try {
    appendFileSync(join(stateDir, 'operations.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...payload }) + '\n', { mode: 0o600 });
  } catch {}
}

export function redactOutput(text) {
  return String(text ?? '')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED KEY]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bpars]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g, '***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***');
}
