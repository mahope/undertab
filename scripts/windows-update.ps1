# Puts this version of Undertab where another one is, and can take it back.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File update.ps1 [-To FOLDER]   put this version in
#   powershell -NoProfile -ExecutionPolicy Bypass -File update.ps1 -Check         look, and change nothing
#   powershell -NoProfile -ExecutionPolicy Bypass -File update.ps1 -Back          change back to the one before
#
# FOLDER is the one the browser knows: it has undertab.exe and extension\. Without -To it is the folder that
# undertab.host in the registry leads to. What was there is moved to FOLDER\previous. -Back lets the two change
# places, so -Back once more goes forward again.
#
# It changes nothing outside FOLDER: not the registry, not the keys, not the browser or its settings. The browser may
# be open. It runs the old extension until you press the arrow for reload at Undertab on its page with extensions.
param([string]$To = '', [switch]$Back, [switch]$Check)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$names = 'undertab.exe', 'extension', 'VERSION.txt', 'FILES.txt', 'INSTALL.md', 'LICENSE', 'update.ps1'

function Stop-Early([string]$why) { Write-Output "NOTHING WAS CHANGED: $why"; exit 2 }
function Get-Version([string]$folder) {
    $file = Join-Path $folder 'VERSION.txt'
    if (Test-Path -LiteralPath $file) { (Get-Content -LiteralPath $file -TotalCount 1).Trim() } else { 'an unknown version' }
}
# Get-FileHash is not found when Windows PowerShell is started from a newer PowerShell.
function Get-Sum([string]$file) {
    $sha = [Security.Cryptography.SHA256]::Create(); $stream = [IO.File]::OpenRead($file)
    try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLower() } finally { $stream.Dispose(); $sha.Dispose() }
}
# Every file that FILES.txt names has to be as it was made, and extension\ may hold nothing else: the browser would load it.
function Test-Files([string]$folder) {
    $list = Join-Path $folder 'FILES.txt'
    if (-not (Test-Path -LiteralPath $list)) { return "$list is missing" }
    $known = @{}
    foreach ($line in Get-Content -LiteralPath $list) {
        if ($line -notmatch '^([0-9a-f]{64})  \./(.+)$') { return "$list is damaged" }
        $sum = $Matches[1]; $name = $Matches[2].Replace('/', '\')
        $known[$name] = $true
        if (@($names) -notcontains $name.Split('\')[0]) { continue }
        $file = Join-Path $folder $name
        if (-not (Test-Path -LiteralPath $file)) { return "$file is missing" }
        if ((Get-Sum $file) -ne $sum) { return "$file is not as it was made" }
    }
    foreach ($name in 'undertab.exe', 'extension\manifest.json') { if (-not $known[$name]) { return "$list does not name $name" } }
    $extension = Join-Path $folder 'extension'
    foreach ($file in Get-ChildItem -LiteralPath $extension -Recurse -File -Force) {
        if (-not $known['extension' + $file.FullName.Substring($extension.Length)]) { return "$($file.FullName) does not belong there" }
    }
    ''
}

if (-not $To) {
    $key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\undertab.host'
    if (-not (Test-Path -LiteralPath $key)) { Stop-Early 'Undertab is not installed for this user. Run "undertab setup" with this version instead.' }
    $about = (Get-Item -LiteralPath $key).GetValue('')
    if (-not $about -or -not (Test-Path -LiteralPath $about)) { Stop-Early "the registry leads to $about, which is not there" }
    $To = Split-Path -Parent ([IO.File]::ReadAllText($about) | ConvertFrom-Json).path
}
if (-not (Test-Path -LiteralPath $To)) { Stop-Early "$To is not there" }
$To = (Resolve-Path -LiteralPath $To).ProviderPath.TrimEnd('\')
foreach ($name in 'undertab.exe', 'extension\manifest.json') { if (-not (Test-Path -LiteralPath (Join-Path $To $name))) { Stop-Early "$To has no $name" } }
$previous = Join-Path $To 'previous'; $staged = Join-Path $To 'incoming'; $aside = Join-Path $To 'outgoing'
foreach ($left in $staged, $aside) { if (Test-Path -LiteralPath $left) { Stop-Early "$left is left from an update that was cut short. Look at it, and move what is missing back before you remove it." } }

if ($Back) {
    if (-not (Test-Path -LiteralPath (Join-Path $previous 'undertab.exe'))) { Stop-Early "there is no version before this one in $previous" }
    $from = $previous
} else {
    if ($here.TrimEnd('\') -eq $To) { Stop-Early 'start update.ps1 from the folder with the new version, or use -Back' }
    $wrong = Test-Files $here
    if ($wrong) { Stop-Early $wrong }
    $from = $here
}
Write-Output "In:  $(Get-Version $To), in $To"
Write-Output "New: $(Get-Version $from)"
foreach ($name in $names) { if ((Test-Path -LiteralPath (Join-Path $from $name)) -or (Test-Path -LiteralPath (Join-Path $To $name))) { Write-Output "     $name" } }
if ($Check) { Write-Output 'Only looked. Nothing was changed.'; exit 0 }

# A program that runs can be moved by itself, but it cannot be removed, and neither can the folder it is in be moved.
if (-not $Back -and (Test-Path -LiteralPath (Join-Path $previous $names[0]))) {
    try { [IO.File]::Open((Join-Path $previous $names[0]), 'Open', 'ReadWrite', 'None').Dispose() }
    catch { Stop-Early "the browser still runs the program in $previous. Press the arrow for reload at Undertab on its page with extensions first." }
}

# The new files come into the folder first, under another name. After that everything is moving, which can be undone.
$moved = New-Object System.Collections.ArrayList
# Gives it another name, all of it or nothing. Move-Item takes a folder file by file when one of them is held.
function Rename-Whole([string]$a, [string]$b) { if (Test-Path -LiteralPath $a -PathType Container) { [IO.Directory]::Move($a, $b) } else { [IO.File]::Move($a, $b) } }
function Move-Noted([string]$a, [string]$b) { if (Test-Path -LiteralPath $a) { Rename-Whole $a $b; [void]$moved.Add(@($a, $b)) } }
try {
    New-Item -ItemType Directory -Path $staged | Out-Null
    if ($Back) { foreach ($name in $names) { Move-Noted (Join-Path $previous $name) (Join-Path $staged $name) } }
    else {
        foreach ($name in $names) { if (Test-Path -LiteralPath (Join-Path $here $name)) { Copy-Item -LiteralPath (Join-Path $here $name) -Destination $staged -Recurse } }
        $wrong = Test-Files $staged
        if ($wrong) { throw $wrong }
        # It has to be able to start on this computer before it takes the place of one that can.
        $said = ''; try { $said = & (Join-Path $staged $names[0]) --version 2>$null } catch { }
        if ("$said" -notmatch '^undertab \d') { throw 'the new program does not start on this computer' }
        Move-Noted $previous $aside
        New-Item -ItemType Directory -Path $previous | Out-Null
    }
    foreach ($name in $names) {
        Move-Noted (Join-Path $To $name) (Join-Path $previous $name)
        Move-Noted (Join-Path $staged $name) (Join-Path $To $name)
    }
} catch {
    $why = $_.Exception.Message
    for ($i = $moved.Count - 1; $i -ge 0; $i--) {
        $pair = $moved[$i]
        if ($pair[1] -eq $aside -and (Test-Path -LiteralPath $previous)) { Remove-Item -LiteralPath $previous } # Empty again by now.
        Rename-Whole $pair[1] $pair[0]
    }
    if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Recurse -Force }
    if (-not $Back -and (Test-Path -LiteralPath $previous) -and -not (Get-ChildItem -LiteralPath $previous -Force)) { Remove-Item -LiteralPath $previous }
    Write-Output "FAILED, and all is as it was: $why"
    exit 1
}
# From here on the other version is in place. What was in `previous` before an update is two versions old.
foreach ($left in $staged, $aside) { if (Test-Path -LiteralPath $left) { Remove-Item -LiteralPath $left -Recurse -Force } }
Write-Output "Now in: $(Get-Version $To). The one before is in $previous"
Write-Output 'Next: press the arrow for reload at Undertab on the browser''s page with extensions. Until then calls end with "unsupported_version".'
exit 0

