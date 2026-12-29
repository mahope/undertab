# Says whether anything is open for the account that windows-remote.ps1 makes for an agent. It only looks. Run it as
# administrator after the account was taken away, and always when adding it went wrong. What cannot be read counts as open.
#   windows-remote-check.ps1 -Agent helper     "Shut" and 0, or "Not shut" with what is there and 1
param([Parameter(Mandatory = $true)][string]$Agent)
$ErrorActionPreference = 'Stop'
if ($Agent -cnotmatch '^[a-z0-9][a-z0-9-]{0,10}\z') { Write-Output 'Not shut, or not known: that is not the name of an agent'; exit 1 }
$account = "undertab-$Agent"
$open = @()
$there = 'the account is not there'
function Look([string]$what, [scriptblock]$at) { try { & $at } catch { "$what could not be read" } }

$open += @(Look 'the rights of this window' {
    $me = [Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not (New-Object Security.Principal.WindowsPrincipal $me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { 'this was not run as administrator' }
})
try {
    $user = Get-LocalUser -Name $account
    $there = 'the account is there, and shut'
    if ($user.Enabled) { $open += 'the account is open' }
} catch [Microsoft.PowerShell.Commands.UserNotFoundException] { } catch { $open += 'the account could not be read' }
$open += @(Look 'the folder of the account' {
    # Windows can put something after the name.
    Get-ChildItem -LiteralPath (Split-Path -Parent $env:PUBLIC) -Directory -Force | Where-Object { $_.Name -eq $account -or $_.Name -like "$account.*" } | ForEach-Object {
        $ssh = Join-Path $_.FullName '.ssh'
        # Read as a list: asked for by name, one that may not be read looks like one that is not there.
        if (Get-ChildItem -LiteralPath $_.FullName -Force | Where-Object { $_.Name -eq '.ssh' }) { if (Get-ChildItem -LiteralPath $ssh -Force) { 'an ssh key is there' } }
        $at = $_.FullName
        foreach ($name in 'AppData', 'Roaming', 'undertab') { if ($at) { $at = if (Get-ChildItem -LiteralPath $at -Force | Where-Object { $_.Name -eq $name }) { Join-Path $at $name } } }
        if ($at) { if (Get-ChildItem -LiteralPath $at -Force | Where-Object { $_.Name -like '*.key' }) { 'a key to Undertab is there' } }
    }
})
$open += @(Look 'the folder with the program' { if (Get-ChildItem -LiteralPath $env:ProgramFiles -Directory -Force | Where-Object { $_.Name -eq $account }) { 'the program is there' } })
$open += @(Look 'what is running' {
    $all = @(Get-Process -IncludeUserName)
    if ($all | Where-Object { $_.UserName -and ($_.UserName -split '\\')[-1] -eq $account }) { 'something runs as the account' }
    if ($all | Where-Object { -not $_.UserName -and $_.ProcessName -eq 'undertab' }) { 'an undertab.exe runs, and nobody can tell as whom' }
})

if ($open) { Write-Output "Not shut: $($open -join ', ')"; exit 1 }
Write-Output "Shut: $there, no key is there, and nothing runs"
exit 0
