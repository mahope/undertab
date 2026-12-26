# Makes the folder that goes to a computer with Undertab on it: the program put together, the extension and update.ps1.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows-ready.ps1 -From FOLDER -To FOLDER
#
# -From is the folder that scripts/package.sh made, after its link.ps1. Nothing else on the computer is changed.
param([Parameter(Mandatory)][string]$From, [Parameter(Mandatory)][string]$To)
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $To) { Write-Output "FAILED: $To is there already"; exit 1 }
New-Item -ItemType Directory -Path $To | Out-Null
foreach ($name in 'undertab.exe', 'extension', 'VERSION.txt', 'INSTALL.md', 'LICENSE') { Copy-Item -LiteralPath (Join-Path $From $name) -Destination $To -Recurse }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'windows-update.ps1') -Destination (Join-Path $To 'update.ps1')
$root = (Resolve-Path -LiteralPath $To).ProviderPath
$lines = foreach ($file in Get-ChildItem -LiteralPath $root -Recurse -File -Force | Sort-Object FullName) {
    (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLower() + '  ./' + $file.FullName.Substring($root.Length + 1).Replace('\', '/')
}
[IO.File]::WriteAllText((Join-Path $root 'FILES.txt'), ($lines -join "`n") + "`n", (New-Object Text.UTF8Encoding $false))
Write-Output "$($lines.Count) files, $(Get-Content -LiteralPath (Join-Path $root 'VERSION.txt'))"
exit 0

