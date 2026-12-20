import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveDevelopment } from './development.mjs';

const state = fileURLToPath(new URL('.', import.meta.url));
const config=JSON.parse((await import('node:fs')).readFileSync(join(state,'config.json'),'utf8'));
const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
const invoke = script => execFileSync(powershell,['-NoProfile','-NonInteractive','-File',join(state,script)],
  {cwd:state,windowsHide:true,timeout:35000,stdio:['ignore','pipe','ignore'],encoding:'utf8'}).trim();
config.restart = () => invoke('restart.ps1');
config.state=state;
await serveDevelopment(config,invoke('credential.ps1'));
