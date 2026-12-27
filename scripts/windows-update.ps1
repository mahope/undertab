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
# If the version in use is damaged, and there is one before it, only what is in use is replaced. What is in FOLDER\previous
# stays, since a damaged version is no way back.
#
# It changes nothing outside FOLDER: not the registry, not the keys, not the browser or its settings. The browser may
# be open. It runs the old extension until you press the arrow for reload at Undertab on its page with extensions.
#
# Every move is written down in FOLDER\update-moves.txt before it is made. If the script is ended in the middle, the
# next run first puts everything back. FILES.txt protects against damage, not against somebody who changes both.
param([string]$To = '', [switch]$Back, [switch]$Check)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot.TrimEnd('\')
$names = 'undertab.exe', 'extension', 'VERSION.txt', 'FILES.txt', 'INSTALL.md', 'LICENSE', 'update.ps1'
$utf8 = New-Object Text.UTF8Encoding $false

function Stop-Early([string]$why) { Write-Output "NOTHING WAS CHANGED: $why"; exit 2 }
function Test-There([string]$path) { [IO.File]::Exists($path) -or [IO.Directory]::Exists($path) }
function Get-Version([string]$folder) {
    $file = Join-Path $folder 'VERSION.txt'
    try { [IO.File]::ReadAllText($file).Trim() } catch { 'an unknown version' }
}
# Get-FileHash is not found when Windows PowerShell is started from a newer PowerShell.
function Get-Sum([string]$file) {
    $sha = [Security.Cryptography.SHA256]::Create(); $stream = [IO.File]::OpenRead($file)
    try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLower() } finally { $stream.Dispose(); $sha.Dispose() }
}
# What a version cannot do without. Gives what is wrong, or nothing.
function Test-Whole([string]$folder) {
    foreach ($name in 'undertab.exe', 'extension\manifest.json') { if (-not [IO.File]::Exists((Join-Path $folder $name))) { return "$folder has no $name" } }
    ''
}
# Every file of a version has to be named in FILES.txt and be as it was made, and extension\ may hold nothing else: the
# browser would load it.
function Test-Files([string]$folder) {
    $wrong = Test-Whole $folder
    if ($wrong) { return $wrong }
    $list = Join-Path $folder 'FILES.txt'
    if (-not [IO.File]::Exists($list)) { return "$list is missing" }
    $known = @{}
    try {
        foreach ($line in [IO.File]::ReadAllLines($list)) {
            if ($line -notmatch '^([0-9a-f]{64})  \./(.+)$') { return "$list is damaged" }
            $sum = $Matches[1]; $name = $Matches[2].Replace('/', '\')
            $known[$name] = $true
            if ($names -notcontains $name.Split('\')[0]) { continue }
            $file = Join-Path $folder $name
            if (-not [IO.File]::Exists($file)) { return "$file is missing" }
            if ((Get-Sum $file) -ne $sum) { return "$file is not as it was made" }
        }
    } catch { return "a file in $folder cannot be read: $($_.Exception.Message)" }
    foreach ($name in $names) { if ($name -ne 'FILES.txt' -and [IO.File]::Exists((Join-Path $folder $name)) -and -not $known[$name]) { return "$list does not name $name" } }
    $extension = Join-Path $folder 'extension'
    foreach ($file in [IO.Directory]::GetFiles($extension, '*', 'AllDirectories')) {
        if (-not $known['extension' + $file.Substring($extension.Length)]) { return "$file does not belong there" }
    }
    ''
}
# What is wrong with a version that is or was in use, or nothing. It is only what is known to be damaged: a version that was
# linked by hand has a list without undertab.exe, there may be no list, and the browser or Windows may have put a file of
# its own there. A wrong answer here would cost the user a version that works.
$unread = 'cannot be read'
function Test-Damage([string]$folder) {
    $wrong = Test-Whole $folder
    if ($wrong) { return $wrong }
    $list = Join-Path $folder 'FILES.txt'
    if (-not [IO.File]::Exists($list)) { return '' }
    $file = $list
    try {
        foreach ($line in [IO.File]::ReadAllLines($list)) {
            if ($line -notmatch '^([0-9a-f]{64})  \./(.+)$') { return "$list is damaged" }
            $sum = $Matches[1]; $name = $Matches[2].Replace('/', '\'); $file = Join-Path $folder $name
            if ('undertab.exe', 'extension' -notcontains $name.Split('\')[0]) { continue }
            if (-not [IO.File]::Exists($file)) { return "$file is missing" }
            for ($i = 1; ; $i++) { try { $now = Get-Sum $file; break } catch { if ($i -ge 10) { throw }; Start-Sleep -Milliseconds 300 } }
            if ($now -ne $sum) { return "$file is not as it was made" }
        }
    } catch { return "$file ${unread}: $($_.Exception.Message)" }
    ''
}
# Whether the program can start on this computer.
function Test-Starts([string]$program) {
    try {
        $about = New-Object Diagnostics.ProcessStartInfo $program, '--version'
        $about.UseShellExecute = $false; $about.RedirectStandardOutput = $true; $about.CreateNoWindow = $true
        $process = [Diagnostics.Process]::Start($about)
        if (-not $process.WaitForExit(20000)) { $process.Kill(); return $false }
        $process.ExitCode -eq 0 -and $process.StandardOutput.ReadToEnd() -match '^\d+\.\d+\.\d+\s*$'
    } catch { $false }
}
function Copy-Whole([string]$a, [string]$b) {
    if ([IO.File]::Exists($a)) { [IO.File]::Copy($a, $b); return }
    [void][IO.Directory]::CreateDirectory($b)
    foreach ($each in [IO.Directory]::GetFileSystemEntries($a)) { Copy-Whole $each (Join-Path $b (Split-Path -Leaf $each)) }
}
# Gives it another name, all of it or nothing. Move-Item takes a folder file by file when one of them is held. A scanner
# may hold a new file for a moment, so it is tried for three seconds.
function Rename-Whole([string]$a, [string]$b) {
    for ($i = 1; ; $i++) {
        try { if ([IO.Directory]::Exists($a)) { [IO.Directory]::Move($a, $b) } else { [IO.File]::Move($a, $b) }; return }
        catch { if ($i -ge 10) { throw }; Start-Sleep -Milliseconds 300 }
    }
}
function Remove-Whole([string]$path) { if ([IO.Directory]::Exists($path)) { Remove-Item -LiteralPath $path -Recurse -Force } elseif ([IO.File]::Exists($path)) { Remove-Item -LiteralPath $path -Force } }

if (-not $To) {
    $key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\undertab.host'
    if (-not (Test-Path -LiteralPath $key)) { Stop-Early 'Undertab is not installed for this user. Run "undertab setup" with this version instead.' }
    $about = (Get-Item -LiteralPath $key).GetValue('')
    if (-not $about -or -not [IO.File]::Exists($about)) { Stop-Early "the registry leads to $about, which is not there" }
    $To = Split-Path -Parent ([IO.File]::ReadAllText($about) | ConvertFrom-Json).path
}
if (-not (Test-Path -LiteralPath $To -PathType Container)) { Stop-Early "$To is not there" }
$To = (Resolve-Path -LiteralPath $To).ProviderPath.TrimEnd('\')
$previous = Join-Path $To 'previous'; $staged = Join-Path $To 'incoming'; $aside = Join-Path $To 'outgoing'; $journal = Join-Path $To 'update-moves.txt'

# On the disk before the move is made. The line for a move is whole, or the move has not been made.
function Write-Down([string]$line) {
    $stream = New-Object IO.FileStream $journal, 'Append', 'Write', 'Read'
    try { $bytes = $utf8.GetBytes("$line`n"); $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}
function Move-Noted([string]$a, [string]$b) {
    if (-not (Test-There (Join-Path $To $a))) { return }
    Write-Down "$a|$b"
    Rename-Whole (Join-Path $To $a) (Join-Path $To $b)
}
# What was written down. A line that was cut short was not followed by its move, and goes, or the next would be joined to it.
function Get-Moves {
    $text = [IO.File]::ReadAllText($journal); $whole = $text.LastIndexOf("`n") + 1
    if ($whole -lt $text.Length) { $stream = [IO.File]::OpenWrite($journal); try { $stream.SetLength($whole) } finally { $stream.Dispose() } }
    $text.Substring(0, $whole).Split("`n") | Where-Object { $_ }
}
# Takes back every move that was made, the last one first. Gives what could not be done. It ends at the first that is in
# the way: the ones before it would be put where that one still has to come from. Can be cut short too, and done again: it
# writes down each that is back, since another file may have its name by then.
function Undo-Moves {
    $all = @(Get-Moves)
    $lines = @($all | Where-Object { $_.Contains('|') })
    for ($i = $lines.Count - 1; $i -ge 0; $i--) {
        if ($all -contains "back $i") { continue }
        $a, $b = $lines[$i].Split('|') | ForEach-Object { Join-Path $To $_ }
        try {
            if (Test-There $b) {
                # The new `previous`, which is empty again by now.
                if ([IO.Directory]::Exists($a) -and -not [IO.Directory]::GetFileSystemEntries($a).Count) { [IO.Directory]::Delete($a) }
                if (-not (Test-There $a)) { Rename-Whole $b $a }
                # The last one may not have been made.
                elseif ($i -lt $lines.Count - 1) { "$a and $b are both there"; break }
            } elseif (-not (Test-There $a)) { "$a and $b are both missing" }
            Write-Down "back $i"
        } catch { "$b has to be moved to ${a}: $($_.Exception.Message)"; break }
    }
}
# What is left is a copy, or two versions old. If something holds it, the next run takes it.
function Clear-Rest {
    try {
        foreach ($left in $staged, $aside) { Remove-Whole $left }
        if ([IO.Directory]::Exists($previous) -and -not [IO.Directory]::GetFileSystemEntries($previous).Count) { [IO.Directory]::Delete($previous) }
        Remove-Whole $journal
    } catch { Write-Output "Some old files in $To are in use. The next run removes them." }
}

function Write-Next { Write-Output 'Next: press the arrow for reload at Undertab on the browser''s page with extensions, and start agents that use Undertab as an MCP server again. Until then calls end with "unsupported_version".' }
# Whether the version in use is the one in this folder, by their lists, or by their names if the one in use has lost its list.
# It ends here if the name cannot be read: a guess could cost the version before.
function Test-Same {
    $lists = $To, $here | ForEach-Object { Join-Path $_ 'FILES.txt' }
    if (-not [IO.File]::Exists($lists[1])) { return $false }
    if (-not [IO.File]::Exists($lists[0])) { return [IO.File]::Exists((Join-Path $To 'VERSION.txt')) -and [IO.File]::ReadAllText((Join-Path $To 'VERSION.txt')).Trim() -eq (Get-Version $here) }
    try { (Get-Sum $lists[0]) -eq (Get-Sum $lists[1]) } catch { $false }
}

# Only one at a time. The file goes away with whoever holds it.
try { $only = New-Object IO.FileStream (Join-Path $To 'update.lock'), ([IO.FileMode]::OpenOrCreate), ([IO.FileAccess]::ReadWrite), ([IO.FileShare]::None), 1, ([IO.FileOptions]::DeleteOnClose) }
catch { Stop-Early "another update of $To is under way, or the folder cannot be written in: $($_.Exception.Message)" }
$made = [IO.File]::Exists($journal) -and [IO.File]::ReadAllText($journal).Split("`n") -contains 'done'
if ($Check -and $made) { Write-Output 'The last change had been made, and only the clearing up was cut short. The next run does that first.' }
elseif ($Check -and [IO.File]::Exists($journal)) { Stop-Early "an update in $To was cut short. Run this without -Check, and it is put back first" }
if (-not $Check -and [IO.File]::Exists($journal)) {
    $moves = @(Get-Moves); $made = $moves -contains 'done'
    if ($made) {
        Clear-Rest
        Write-Output 'The last change had been made, and only the clearing up was cut short.'
        # Only a change back takes a version out of `previous`. If the last change is the one that is asked for, no more is done.
        $asked = if ($Back) { [bool]($moves -like 'previous\*|incoming\*') -and -not (Test-Whole $To) } else { (Test-Same) -and -not (Test-Files $To) }
        if ($asked) {
            Write-Output "Now in: $(Get-Version $To)"
            if ($Back) { Write-Output 'Run this again if you want to change once more.' }
            Write-Next
            exit 0
        }
        if ([IO.File]::Exists($journal)) { Stop-Early 'press the arrow for reload at Undertab on the browser''s page with extensions, start agents that use Undertab as an MCP server again, and then run this once more' }
    }
}
if (-not $made -and [IO.File]::Exists($journal)) {
    $trouble = @(Undo-Moves)
    if ($trouble.Count) { Write-Output "FAILED: an update that was cut short could not be put back. Close the browser and agents, and run this again."; $trouble; exit 1 }
    Clear-Rest
    if ([IO.File]::Exists($journal)) { exit 1 }
    Write-Output 'An earlier update that was cut short has been cleared up.'
}
foreach ($left in $staged, $aside) { if (-not $made -and (Test-There $left)) { Stop-Early "$left is there, and this script did not leave it. Look at what it is, and move it away." } }
# A scanner may have taken the program away. That can be put right, as long as this is a folder with Undertab.
$broken = Test-Whole $To
if ($broken -and -not (Test-There (Join-Path $To 'undertab.exe')) -and -not (Test-There (Join-Path $To 'extension\manifest.json'))) { Stop-Early "$To has neither undertab.exe nor extension\manifest.json" }

if ($Back) {
    if (-not (Test-There $previous)) { Stop-Early "there is no version before this one in $previous" }
    $from = $previous; $wrong = Test-Damage $previous
} else {
    if ($here -eq $To) { Stop-Early 'start update.ps1 from the folder with the new version, or use -Back' }
    $from = $here; $wrong = Test-Files $here
}
if ($wrong) { Stop-Early $wrong }
$same = -not $Back -and (Test-Same)
$damage = Test-Damage $To
$unknown = $damage -like "* ${unread}: *"
# Then no version may be lost for it. -Back loses none.
if (-not $Back -and -not $same -and $unknown) { Stop-Early "$damage Run this again. If it goes on, delete that file, and run this once more" }
$repair = -not $Back -and ($same -or $broken -or ($damage -and -not (Test-Whole $previous)))
Write-Output "In:  $(Get-Version $To), in $To"
Write-Output "New: $(Get-Version $from)"
foreach ($name in $names) { if ((Test-There (Join-Path $from $name)) -or (Test-There (Join-Path $To $name))) { Write-Output "     $name" } }
if ($damage) { Write-Output "$(if ($unknown) { 'Could not be checked' } else { 'Not whole' }): $damage" }
if ($Check) { Write-Output 'Only looked. Nothing was changed.'; exit 0 }

# A program that runs can be moved by itself, but it cannot be removed, and neither can the folder it is in be moved.
$old = Join-Path $previous 'undertab.exe'
if (-not $Back -and -not $repair -and [IO.File]::Exists($old)) {
    try { [IO.File]::Open($old, 'Open', 'ReadWrite', 'None').Dispose() }
    catch { Stop-Early "the program in $previous still runs. Press the arrow for reload at Undertab on the browser's page with extensions, and start agents that use Undertab as an MCP server again." }
}

if ($same -and -not (Test-Files $To)) { Stop-Early 'this version is in already' }

# The new files come into the folder first, under another name. After that everything is moving.
try {
    Write-Down 'begun'
    [void][IO.Directory]::CreateDirectory($staged)
    if ($Back) { foreach ($name in $names) { Move-Noted "previous\$name" "incoming\$name" } }
    else {
        foreach ($name in $names) { if (Test-There (Join-Path $here $name)) { Copy-Whole (Join-Path $here $name) (Join-Path $staged $name) } }
        $wrong = Test-Files $staged
        if ($wrong) { throw $wrong }
    }
    # It has to be able to start on this computer before it takes the place of one that can.
    if (-not (Test-Starts (Join-Path $staged 'undertab.exe'))) { throw 'the new program does not start on this computer' }
    if ($repair) { [void][IO.Directory]::CreateDirectory($aside) }
    elseif (-not $Back) { Move-Noted 'previous' 'outgoing'; [void][IO.Directory]::CreateDirectory($previous) }
    $away = if ($repair) { 'outgoing' } else { 'previous' }
    foreach ($name in $names) { Move-Noted $name "$away\$name"; Move-Noted "incoming\$name" $name }
    # Something else may have taken a file away meanwhile.
    $wrong = if ($Back) { Test-Whole $To } else { Test-Files $To }
    if (-not $wrong -and -not $repair -and -not $broken) { $wrong = Test-Whole $previous }
    if ($wrong) { throw $wrong }
    Write-Down 'done'
} catch {
    $why = $_.Exception.Message
    $trouble = @(Undo-Moves)
    if (-not $trouble.Count) { $wrong = Test-Whole $To; if ($wrong -and $wrong -ne $broken) { $trouble = @($wrong) } }
    if ($trouble.Count) { Write-Output "FAILED, and not all could be put back: $why"; $trouble; Write-Output 'Close the browser and agents, and run this again: it goes on putting back.'; exit 1 }
    Write-Output "FAILED, and all is as it was: $why"
    Clear-Rest
    exit 1
}
Clear-Rest
if ($repair) { Write-Output "Now in: $(Get-Version $To). $(if ($unknown) { 'What could not be checked' } else { 'What was damaged' }) has been replaced$(if (Test-There $previous) { ", and $previous was left alone" })" }
elseif ($damage -and -not $unknown) { Write-Output "Now in: $(Get-Version $To). The one before was not whole, so -Back cannot change to it. Use the package it came from" }
else { Write-Output "Now in: $(Get-Version $To). The one before is in $previous" }
Write-Next
exit 0

