$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$port=if ($env:CONCRESCO_PORT) { [int]$env:CONCRESCO_PORT } else { 8011 }
$gwHealth=if ($env:CONCRESCO_GATEWAY_HEALTH) { $env:CONCRESCO_GATEWAY_HEALTH } else { 'http://127.0.0.1:8012/health' }
$taskName=if ($env:CONCRESCO_TASK_NAME) { $env:CONCRESCO_TASK_NAME } else { 'Concresco-Remote-Gateway' }
$info=(Get-Content -LiteralPath "$root\server-id.txt" -Raw).Trim().Split('/')
$listener=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
 $process=Get-Process -Id $listener.OwningProcess
 if ($listener.LocalAddress -ne '127.0.0.1' -or $process.ProcessName -ne 'node' -or $process.Id -ne [int]$info[0] -or $process.StartTime.ToUniversalTime().Ticks -ne [long]$info[1]) { throw 'unmanaged listener' }
 Stop-Process -InputObject $process
 if (-not $process.WaitForExit(3000)) { throw 'process did not exit in time' }
}
Start-ScheduledTask -TaskName $taskName
$newListener=$null
for ($attempt=0;$attempt -lt 30;$attempt++) {
 Start-Sleep -Milliseconds 450
 if ((Get-ScheduledTask -TaskName $taskName).State -eq 'Ready') {
  $newListener=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($newListener) {break}
 }
}
if (!$newListener -or $newListener.LocalAddress -ne '127.0.0.1') {throw 'start failed'}
$env:CONCRESCO_HEALTH_ORIGIN="http://127.0.0.1:$port"
$env:CONCRESCO_HEALTH_GW=$gwHealth
$check = @'
const origin = process.env.CONCRESCO_HEALTH_ORIGIN;
const gwUrl = process.env.CONCRESCO_HEALTH_GW;
const idx = await fetch(origin + '/', { signal: AbortSignal.timeout(8000) });
const html = await idx.text();
if (!idx.ok || !html.includes('src/app.js')) throw new Error('invalid index');
const setCookie = idx.headers.get('set-cookie') || '';
const cookie = setCookie.split(';')[0];
const studioRes = await fetch(origin + '/studio.html', { signal: AbortSignal.timeout(8000) });
const studio = await studioRes.text();
if (!studioRes.ok || !studio.includes('src/studio.js')) throw new Error('invalid studio');
const wsRes = await fetch(origin + '/api/v1/workspace', { headers: cookie ? { Cookie: cookie } : {}, signal: AbortSignal.timeout(8000) });
if (!wsRes.ok) throw new Error('workspace HTTP ' + wsRes.status);
const snap = await wsRes.json();
if (!snap.revision || !Array.isArray(snap.state?.spaces) || !Array.isArray(snap.state?.items)) throw new Error('invalid workspace snapshot');
const gwRes = await fetch(gwUrl, { signal: AbortSignal.timeout(8000) });
if (!gwRes.ok) throw new Error('gateway HTTP ' + gwRes.status);
const gw = await gwRes.json();
if (!gw.upstreamReachable) throw new Error('gateway unavailable');
console.log(JSON.stringify({ ok: true, revision: snap.revision, spaces: snap.state.spaces.length, items: snap.state.items.length, upstreamReachable: gw.upstreamReachable }));
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw 'invalid release' }
Write-Output $check