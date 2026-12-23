# Tries Undertab on this computer in a browser with an empty profile of its own, and removes it all again.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File trial.ps1 [-Browser vivaldi|chrome] [-BrowserPath X] [-Only fill,upload]
#
# It links undertab.exe if link.ps1 has not, tests the program alone, opens a browser window for some minutes,
# installs, runs `doctor` and the browser tests, and uninstalls. Your own browser can stay open. No key is
# pressed and the pointer is not moved; leave the new window alone, or a test may say that it lost the focus.
#
# What it makes, and removes again:
#   - a folder undertab-trial-XXXXXXXX in your folder for temporary files, with the profile, the keys and the files
#   - the registry key ...\NativeMessagingHosts\undertab.host under HKCU\Software\Google\Chrome (Vivaldi looks there
#     too), and those above it that were not there. If the key is there already, nothing is done at all.
# It ends only processes that were started from that folder or with that profile.
# What stays: undertab.exe and trial-results-*, both in this folder.
#
# Needs Node 22 or newer, and what link.ps1 needs. scripts/package.sh puts this file beside the rest.
param(
    [ValidateSet('vivaldi', 'chrome')][string]$Browser = 'vivaldi',
    [string]$BrowserPath = '',
    [string[]]$Only = @()
)
# A tool may write to stderr without having failed, so exit codes decide, and what must not fail is looked at.
$ErrorActionPreference = 'Continue'
$Only = @($Only -split ',' | Where-Object { $_ }) # From -File they come as one word.
$here = $PSScriptRoot
$program = Join-Path $here 'undertab.exe'
$tests = Join-Path (Join-Path $here 'trial') 'tests'
$hostKey = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\undertab.host'

function Stop-Early([string]$why) { Write-Output "NOT STARTED: $why"; exit 2 }

# Everything that could stop it, before anything is made.
if (-not (Test-Path -LiteralPath $tests)) { Stop-Early 'trial\ is not here. Use the folder that scripts/package.sh makes.' }
if (-not (Get-Command 'node.exe' -ErrorAction SilentlyContinue)) { Stop-Early 'node.exe is not on PATH. Node 22 or newer is needed.' }
$node = "$(& node.exe --version)"
if ($node -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) { Stop-Early "Node 22 or newer is needed, and this is $node." }
# As an administrator the browser starts itself again as somebody else, and nobody could end the right one.
if ((& whoami.exe /groups) -match 'S-1-16-12288') { Stop-Early 'this is an administrator''s window. Use an ordinary one.' }
if (Test-Path -LiteralPath $hostKey) { Stop-Early "there is an installation already ($hostKey). Run ""undertab uninstall"" with it first." }
if (-not $BrowserPath) {
    $leaf = if ($Browser -eq 'vivaldi') { 'Vivaldi\Application\vivaldi.exe' } else { 'Google\Chrome\Application\chrome.exe' }
    foreach ($base in $env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)}) {
        if ($base -and -not $BrowserPath -and (Test-Path -LiteralPath (Join-Path $base $leaf))) { $BrowserPath = Join-Path $base $leaf }
    }
}
if (-not $BrowserPath -or -not (Test-Path -LiteralPath $BrowserPath)) { Stop-Early "found no $Browser. Give its program with -BrowserPath." }

if (-not (Test-Path -LiteralPath $program)) {
    $shell = (Get-Process -Id $PID).Path
    & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'link.ps1')
    if ($LASTEXITCODE -ne 0) { exit 1 }
}

$name = 'undertab-trial-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$dir = Join-Path ([IO.Path]::GetTempPath()) $name
$mine = Join-Path $dir 'undertab.exe'
$profileKeys = foreach ($vendor in 'Vivaldi', 'Google\Chrome', 'Chromium') { "HKCU:\Software\$vendor\PreferenceMACs\$name" }

$variables = 'HOST_PROGRAM', 'LAB_DIR', 'LAB_PROFILE', 'LAB_VERSION', 'VIVALDI', 'CHROME_FOR_TESTING', 'LOCALAPPDATA', 'APPDATA'
$before = @{}
foreach ($v in $variables) { $before[$v] = [Environment]::GetEnvironmentVariable($v) }
function Reset-Environment { foreach ($v in $variables) { [Environment]::SetEnvironmentVariable($v, $before[$v]) } }

# Only what was started from our folder, or a browser with our profile. The name of the folder is found nowhere else.
function Get-Ours {
    $exe = Split-Path -Leaf $BrowserPath
    @(Get-CimInstance Win32_Process | Where-Object {
        $_.ProcessId -ne $PID -and (($_.ExecutablePath -and $_.ExecutablePath -like "*\$name\*") -or ($_.Name -eq $exe -and $_.CommandLine -like "*\$name\*"))
    })
}

$alone = 1; $tried = 1; $clean = $true
try {
    New-Item -ItemType Directory -Path $dir | Out-Null
    # A copy, so that the browser starts a program that is known to be ours.
    Copy-Item -LiteralPath $program -Destination $mine
    $env:HOST_PROGRAM = $mine

    Write-Output "Trying in $dir"
    Write-Output ''
    Write-Output 'The program alone'
    & node.exe --test (Join-Path $tests 'host-protocol.test.mjs')
    $alone = $LASTEXITCODE

    Write-Output ''
    Write-Output "With $Browser, about five minutes. Please leave the new window alone."
    $env:LAB_DIR = $dir
    $env:LAB_PROFILE = $name
    $env:LAB_VERSION = "$Browser $((Get-Item -LiteralPath $BrowserPath).VersionInfo.ProductVersion)"
    if ($Browser -eq 'vivaldi') { $env:VIVALDI = $BrowserPath } else { $env:CHROME_FOR_TESTING = $BrowserPath }
    & node.exe (Join-Path (Join-Path $tests 'browser') 'trial.mjs') $Browser @Only
    $tried = $LASTEXITCODE
} finally {
    # Also after Ctrl+C, and when a test has ended half-way.
    Write-Output ''
    Write-Output 'Cleaning up'
    foreach ($p in Get-Ours) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $mine) {
        # The receipt of what was installed is in our folder. With nothing installed this does nothing.
        $env:LOCALAPPDATA = Join-Path $dir 'home'; $env:APPDATA = $env:LOCALAPPDATA
        & $mine uninstall
    }
    Reset-Environment
    foreach ($key in $profileKeys) { if (Test-Path -LiteralPath $key) { Remove-Item -LiteralPath $key -Recurse } }

    $results = Join-Path $dir 'results'
    if (Test-Path -LiteralPath $results) {
        $kept = Join-Path $here ('trial-results-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
        Copy-Item -LiteralPath $results -Destination $kept -Recurse
        Write-Output "Results: $kept"
    }
    # The browser may hold its files for a moment after it has ended.
    for ($i = 0; $i -lt 20 -and (Test-Path -LiteralPath $dir); $i++) {
        Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $dir) { Start-Sleep -Milliseconds 500 }
    }

    # Looks, and does not trust that it went well.
    $left = @(Get-Ours)
    if ($left.Count) { $clean = $false; Write-Output "LEFT: processes $(($left | ForEach-Object { $_.ProcessId }) -join ', ')" }
    if (Test-Path -LiteralPath $hostKey) { $clean = $false; Write-Output "LEFT: the registry key $hostKey" }
    foreach ($key in $profileKeys) { if (Test-Path -LiteralPath $key) { $clean = $false; Write-Output "LEFT: the registry key $key" } }
    if (Test-Path -LiteralPath $dir) { $clean = $false; Write-Output "LEFT: the folder $dir" }
    if ($clean) { Write-Output 'Nothing is left.' }
}

Write-Output ''
Write-Output "Windows $([Environment]::OSVersion.Version), Node $node, $Browser"
$words = @{ $true = 'passed'; $false = 'FAILED' }
Write-Output "The program alone: $($words[($alone -eq 0)])"
Write-Output "In the browser:    $($words[($tried -eq 0)])"
Write-Output "Cleaned up:        $($words[$clean])"
if ($alone -eq 0 -and $tried -eq 0 -and $clean) { exit 0 }
exit 1
