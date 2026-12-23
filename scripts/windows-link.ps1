# Puts undertab.exe together from the parts in program\. Writes nothing outside this folder.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File link.ps1
#
# Needs LLVM (clang.exe and lld-link.exe), and Visual Studio Build Tools with the C++ workload and a Windows
# SDK. If clang does not find the last two, use a "Developer PowerShell for Visual Studio".
# scripts/package.sh puts this file beside the parts.
$ErrorActionPreference = 'Stop'
$parts = Join-Path $PSScriptRoot 'program'
$linked = Join-Path $parts 'blood0.exe'
if (-not (Test-Path -LiteralPath (Join-Path $parts 'bootstrap.ps1'))) { Write-Output 'FAILED: program\ is not here. Use the folder that scripts/package.sh makes.'; exit 1 }
if (Test-Path -LiteralPath $linked) { Remove-Item -LiteralPath $linked }

# A tool may write to stderr without having failed, so only exit codes count from here.
$ErrorActionPreference = 'Continue'
$shell = (Get-Process -Id $PID).Path
& $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $parts 'bootstrap.ps1')
$code = $LASTEXITCODE
$objects = Join-Path $parts '.obj'
if (Test-Path -LiteralPath $objects) { Remove-Item -LiteralPath $objects -Recurse -Force }
if ($code -ne 0 -or -not (Test-Path -LiteralPath $linked)) { Write-Output "FAILED: linking (exit $code)"; exit 1 }
Move-Item -Force -LiteralPath $linked -Destination (Join-Path $PSScriptRoot 'undertab.exe')
Write-Output "Made $(Join-Path $PSScriptRoot 'undertab.exe')"
exit 0
