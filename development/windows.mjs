import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveDevelopment } from './development.mjs';
import { redactOutput } from './core.mjs';

const state = fileURLToPath(new URL('.', import.meta.url));
const rawConfig = JSON.parse(readFileSync(join(state, 'config.json'), 'utf8'));
if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
  throw Error('Invalid development config.json');
}
const systemRoot = process.env.SystemRoot;
if (!systemRoot) throw Error('SystemRoot is not set');
const powershell = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const invoke = script => {
  try {
    return execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-File', join(state, script)],
      { cwd: state, windowsHide: true, timeout: 35000, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
  } catch (err) {
    const detail = redactOutput(err?.stderr || err?.message || 'powershell_failed').slice(0, 600);
    throw Error(`Windows script ${script} failed: ${detail}`);
  }
};
rawConfig.restart = () => invoke('restart.ps1');
rawConfig.state = state;
await serveDevelopment(rawConfig, invoke('credential.ps1'));
