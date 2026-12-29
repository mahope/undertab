$ErrorActionPreference = "Continue"
$t = "$env:LOCALAPPDATA\Temp\undertab-new"; $m = "$env:ProgramFiles\undertab-scripts"
function Lay($what, $file) { "== $what"; cmd /c "powershell -NoProfile -Command - < diag\$file 2>&1"; "code $LASTEXITCODE, folder there: $(Test-Path -LiteralPath $m)" }
Lay "nothing brought" good.ps1
[void](mkdir $t); Copy-Item scripts\windows-remote.ps1, scripts\windows-remote-check.ps1, scripts\windows-remote-undo.ps1 $t
Get-ChildItem $t | Get-FileHash | ForEach-Object { $_.Hash.ToLower() + " " + (Split-Path $_.Path -Leaf) }
Lay "one wrong sum" bad.ps1
Lay "all right" good.ps1
"== the check from there"
cmd /c "powershell -NoProfile -ExecutionPolicy Bypass -File `"%ProgramFiles%\undertab-scripts\windows-remote-check.ps1`" -Agent helper 2>&1"; "code $LASTEXITCODE"
Set-Content "$m\mine.txt" "mine"
Lay "a folder there already" good.ps1
"my file is left: $(Test-Path "$m\mine.txt")"
icacls $m
exit 0
