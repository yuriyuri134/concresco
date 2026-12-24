$ErrorActionPreference='Stop'
$raw=([IO.File]::ReadAllText("$PSScriptRoot\developer.dpapi")).Trim()
if (-not $raw) { throw 'Empty developer credential file' }
$sec=ConvertTo-SecureString $raw
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try {
 $token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 if ($token -notmatch '^[A-Za-z0-9_-]{43}$') { throw 'Invalid credential format' }
 [Console]::Write($token)
}
finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $sec.Dispose()
}