$ErrorActionPreference='Stop'
$sec=ConvertTo-SecureString ([IO.File]::ReadAllText("$PSScriptRoot\developer.dpapi"))
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $sec.Dispose() }