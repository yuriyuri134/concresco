$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$info=(Get-Content -LiteralPath "$root\server-id.txt" -Raw).Trim().Split('/')
$listener=Get-NetTCPConnection -LocalPort 8011 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
 $process=Get-Process -Id $listener.OwningProcess
 if ($listener.LocalAddress -ne '127.0.0.1' -or $process.ProcessName -ne 'node' -or $process.Id -ne [int]$info[0] -or $process.StartTime.ToUniversalTime().Ticks -ne [long]$info[1]) { throw 'unmanaged listener' }
 Stop-Process -InputObject $process
 $process.WaitForExit(3000) | Out-Null
}
Start-ScheduledTask -TaskName 'Concresco-Remote-Gateway'
for ($attempt=0;$attempt -lt 30;$attempt++) {
 Start-Sleep -Milliseconds 450
 if ((Get-ScheduledTask -TaskName 'Concresco-Remote-Gateway').State -eq 'Ready') {
  $newListener=Get-NetTCPConnection -LocalPort 8011 -State Listen -ErrorAction SilentlyContinue
  if ($newListener) {break}
 }
}
if (!$newListener -or $newListener.LocalAddress -ne '127.0.0.1') {throw 'start failed'}
$origin='http://127.0.0.1:8011'
$check = @'
const origin = 'http://127.0.0.1:8011';
const idx = await fetch(origin + '/');
const html = await idx.text();
if (!idx.ok || !html.includes('src/app.js')) throw new Error('invalid index');
const setCookie = idx.headers.get('set-cookie') || '';
const cookie = setCookie.split(';')[0];
const studio = await (await fetch(origin + '/studio.html')).text();
if (!studio.includes('src/studio.js')) throw new Error('invalid studio');
const wsRes = await fetch(origin + '/api/v1/workspace', { headers: cookie ? { Cookie: cookie } : {} });
if (!wsRes.ok) throw new Error('workspace HTTP ' + wsRes.status);
const snap = await wsRes.json();
if (!snap.revision) throw new Error('missing revision');
const gw = await (await fetch('http://127.0.0.1:8012/health')).json();
if (!gw.upstreamReachable) throw new Error('gateway unavailable');
console.log(JSON.stringify({ ok: true, revision: snap.revision, spaces: snap.state.spaces.length, items: snap.state.items.length, upstreamReachable: gw.upstreamReachable }));
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw 'invalid release' }
Write-Output $check