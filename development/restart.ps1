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
$index=Invoke-WebRequest -UseBasicParsing "$origin/" -SessionVariable session -TimeoutSec 4
$studio=Invoke-WebRequest -UseBasicParsing "$origin/studio.html" -TimeoutSec 4
$snap=Invoke-RestMethod "$origin/api/v1/workspace" -WebSession $session -TimeoutSec 5
if (!$snap.revision -or !$studio.Content.Contains('src/studio.js') -or !$index.Content.Contains('src/app.js')) {throw 'invalid release'}
if (!(Invoke-RestMethod http://127.0.0.1:8012/health -TimeoutSec 4).upstreamReachable) {throw 'gateway unavailable'}