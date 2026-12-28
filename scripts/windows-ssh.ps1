# Lets an agent on another machine use Undertab on this computer over ssh, with a key that can start Undertab's MCP server
# and nothing else, or takes that away again. It needs the ssh server of Windows to be there already: it installs nothing,
# opens no port and changes no setting. It adds or removes one line in the list of keys, and leaves the others alone.
#
#   windows-ssh.ps1 -Agent build-server -Key "ssh-ed25519 AAAA..."    adds the key
#   windows-ssh.ps1 -Agent build-server -Remove                       removes it
#
# For a user who is an administrator, Windows keeps the list in a folder that only an administrator may write in. Then
# PowerShell has to be opened as administrator.
param([Parameter(Mandatory = $true)][string]$Agent, [string]$Key, [switch]$Remove, [string]$Program = "$env:LOCALAPPDATA\Undertab\undertab-windows\undertab.exe")
$ErrorActionPreference = 'Stop'
function Stop-Early([string]$why) { Write-Output "Nothing was changed: $why"; exit 2 }

if ($Agent -cnotmatch '^[a-z0-9][a-z0-9-]{0,63}\z') { Stop-Early 'the name of an agent is 1 to 64 lower-case letters, digits and hyphens' }
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$administrators = New-Object Security.Principal.SecurityIdentifier 'S-1-5-32-544'
# sshd looks at the groups of the user, also those that this window does not use.
$groups = whoami.exe /groups /fo csv /nh
if ($LASTEXITCODE) { Stop-Early 'Windows did not say which groups you are in' }
$admin = [bool]($groups | Select-String -SimpleMatch 'S-1-5-32-544')
if ($admin -and -not (New-Object Security.Principal.WindowsPrincipal $me).IsInRole($administrators)) { Stop-Early 'you are an administrator of this computer. Open PowerShell as administrator, and try again' }

$everyAdmin = "$env:ProgramData\ssh\administrators_authorized_keys"
$own = "$env:USERPROFILE\.ssh\authorized_keys"
$common = $false
if (-not $Remove) {
    # On one line, and without options of its own, which could take the place of ours.
    if ($Key -cnotmatch '^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}( [A-Za-z0-9@._-]+)?\z') { Stop-Early 'the key has to be one line that begins with "ssh-ed25519", from the .pub file on the other machine' }
    if ($Program -notmatch '^[A-Za-z]:\\[^"%\r\n]+\z') { Stop-Early "the path $Program cannot be written in the list" }
    if (-not [IO.File]::Exists($Program)) { Stop-Early "there is no $Program" }
    $settings = "$env:ProgramData\ssh\sshd_config"
    if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) { Stop-Early 'the ssh server of Windows is not installed' }
    if (-not [IO.File]::Exists($settings)) { Stop-Early 'the ssh server of Windows has not been started yet. It makes its settings the first time' }
    # The line is written for the cmd.exe of Windows, started with /c. Another shell would read it in another way, and
    # without /c it would take its commands from the other side. sshd reads the 64-bit settings, also from a 32-bit window.
    $open = [Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', 'Registry64').OpenSubKey('SOFTWARE\OpenSSH')
    $shell = if ($open) { $open.GetValue('DefaultShell') }
    $option = if ($open) { $open.GetValue('DefaultShellCommandOption') }
    if (($shell -and $shell -ne "$env:SystemRoot\System32\cmd.exe") -or ($option -and $option -ne '/c')) { Stop-Early "the ssh server is set to start $shell $option, and this only knows how to write the line for the cmd.exe of Windows" }
    # Only the two places that Windows knows from the start. Anything else could mean another list than the one written in.
    $said = @([IO.File]::ReadAllLines($settings) | ForEach-Object { $_.Trim() -replace '\s+', ' ' } | Where-Object { $_ -match '^"?(AuthorizedKeys|Match|Include|ForceCommand)' }) -join '|'
    if ($said -notmatch '^AuthorizedKeysFile \.ssh/authorized_keys(\|Match Group administrators\|AuthorizedKeysFile __PROGRAMDATA__/ssh/administrators_authorized_keys)?\z') { Stop-Early "$settings has been changed as to where keys are kept, whom rules are for or what is started, so add the line yourself. The README shows it" }
    $common = $admin -and $said -match 'Match '
}

$mark = " undertab-$Agent"
$latin = [Text.Encoding]::GetEncoding(28591)
# Three bytes that an editor may put first.
$bom = $latin.GetString([byte[]](0xEF, 0xBB, 0xBF))
# A list as it is, byte for byte, without the lines that this script has written for the agent.
function Read-List([string]$path) {
    $had = if ([IO.File]::Exists($path)) { $latin.GetString([IO.File]::ReadAllBytes($path)) } else { '' }
    # In UTF-16, sshd does not read it, so no key in it opens anything.
    if ($had -match '^(\xFF\xFE|\xFE\xFF)') { if ($Remove) { $had = '' } else { throw 'it is not in a form that sshd reads' } }
    $lines = @([regex]::Matches($had, '[^\n]*\n|[^\n]+\z') | ForEach-Object { $_.Value })
    $ours = @($lines | Where-Object { ($_.StartsWith('restrict,command=') -or $_.StartsWith($bom + 'restrict,command=')) -and $_.TrimEnd().EndsWith($mark) })
    $others = @($lines | Where-Object { $ours -cnotcontains $_ })
    @{ Path = $path; Ours = $ours; Kept = -join $others; Active = @($others | Where-Object { $_ -notmatch '^\s*(#|\z)' }) }
}
function Remove-Copy([string]$copy) {
    try { if ([IO.File]::Exists($copy)) { [IO.File]::Delete($copy) } } catch { Write-Output "A copy that would let the agent in again could not be deleted: $copy" }
}
# Written beside it and changed over, so that a list is never half there. The rights of the one before are kept.
function Write-List([string]$path, [string]$text) {
    $beside = "$path.undertab"
    # The list from before the first change is kept for good. One with a line that this script wrote is not, as it would let that agent in.
    $before = "$path.before-undertab"
    $ours = [IO.File]::Exists($path) -and $latin.GetString([IO.File]::ReadAllBytes($path)) -match "(?m)^($bom)?restrict,command=.* undertab-[a-z0-9-]+\s*?$"
    if ($ours -or [IO.File]::Exists($before)) { $before = "$path.last-undertab" }
    try {
        if ([IO.File]::Exists($path)) { [IO.File]::WriteAllBytes($beside, $latin.GetBytes($text)); [IO.File]::Replace($beside, $path, $before); if ($Remove) { Remove-Copy $before }; return }
        [void][IO.Directory]::CreateDirectory((Split-Path $path))
        [IO.File]::WriteAllBytes($beside, $latin.GetBytes($text))
        # sshd refuses a list that others may write in.
        $who = if ($path -eq $everyAdmin) { '*S-1-5-32-544:F' } else { "*$($me.User.Value):F" }
        icacls.exe $beside /inheritance:r /grant $who /grant '*S-1-5-18:F' | Out-Null
        if ($LASTEXITCODE) { throw 'the rights on it could not be set' }
        [IO.File]::Move($beside, $path)
    } catch {
        $why = $_.Exception.Message
        # Windows can stop halfway, with the list only under its other name.
        if (-not [IO.File]::Exists($path) -and $before -and [IO.File]::Exists($before) -and $had) { try { [IO.File]::Move($before, $path) } catch { $script:lost = $before } }
        if ([IO.File]::Exists($beside)) { [IO.File]::Delete($beside) }
        throw $why
    }
}

$done = @()
$lost = ''
try {
    $path = $own; $lists = @(Read-List $own)
    if ($admin) { $path = $everyAdmin; $lists += Read-List $everyAdmin }
    # After a change that was cut short, the copy may be all there is.
    foreach ($l in $lists) { foreach ($copy in "$($l.Path).last-undertab", "$($l.Path).before-undertab") {
        if (-not [IO.File]::Exists($l.Path) -and [IO.File]::Exists($copy)) { Stop-Early "the list $($l.Path) is not there, but a copy of it is: $copy. Change its name back, or delete it if you do not need it, and try again" }
    } }
    # sshd goes by the first line with a key, so the same key on another line could open more than ours does.
    $keys = @(if ($Remove) { $lists | ForEach-Object { $_.Ours } | ForEach-Object { [regex]::Match($_, 'ssh-ed25519 (\S+)').Groups[1].Value } } else { ($Key -split ' ')[1] })
    $still = @(foreach ($l in $lists) { foreach ($line in $l.Active) { if ($line.Contains("--agent $Agent mcp") -or $line.TrimEnd().EndsWith($mark) -or @($keys | Where-Object { $line.Contains($_) })) { $l.Path; break } } })
    if (-not $Remove) {
        if ($still) { Stop-Early "that key, or a line for $Agent that this did not write, is already in $($still -join ' and '). It could open more than Undertab. Remove that line, or make a new key for this agent alone" }
        $path = if ($common) { $everyAdmin } else { $own }
        $kept = ($lists | Where-Object { $_.Path -eq $path }).Kept
        if ($kept -and -not $kept.EndsWith("`n")) { $kept += "`n" }
        # cmd.exe takes signs such as & apart, unless they are in quotes.
        $run = if ($Program -match '^[A-Za-z0-9:\\._-]+\z') { $Program } else { "\`"$Program\`"" }
        # A name outside ASCII is UTF-8 to sshd, so its bytes are written as they are.
        $line = "restrict,command=`"$run --agent $Agent mcp`" ssh-ed25519 $($keys[0])$mark`n"
        $had = [IO.File]::Exists($path)
        Write-List $path ($kept + $latin.GetString([Text.Encoding]::UTF8.GetBytes($line)))
        $done += $path
    } else {
        foreach ($l in $lists) { if ($l.Ours) { $path = $l.Path; $had = $true; Write-List $path $l.Kept; $done += $path } }
        # One may be left from a removal that was cut short, or of a line that was removed by hand.
        foreach ($l in $lists) { Remove-Copy "$($l.Path).last-undertab" }
        if (-not $done -and -not $still) { Stop-Early "there is no key for $Agent in $(($lists | ForEach-Object { $_.Path }) -join ' or ')" }
    }
} catch {
    if ($lost) { Write-Output "Windows stopped halfway: the list $path is now called $lost, and no key in it opens this computer. Change its name back. $($_.Exception.Message)"; exit 1 }
    if (-not $done) { Stop-Early "${path}: $($_.Exception.Message)" }
    Write-Output "Only half done: the key for $Agent is out of $done, but ${path}: $($_.Exception.Message)"
    exit 1
}
if ($Remove -and $still) {
    Write-Output "$(if ($done) { "Removed the line for $Agent, but the" } else { 'Nothing was changed: the' }) key can still open this computer. A line that this did not write is in $($still -join ' and '). Look at it, and remove it yourself."
    exit 1
}
if ($Remove) { Write-Output "Removed: the key for $Agent no longer opens this computer. A connection that is open lasts until it is closed. Remove the agent in Undertab too, and its next call is refused." }
else {
    # The program asks to be let in only when there is no key for the name.
    $first = if ([IO.File]::Exists("$env:APPDATA\undertab\$Agent.key")) { "There is a key for an agent called $Agent on this computer already. If that agent is still let in, the other machine gets what it may, WITHOUT asking you. If that is not what you want, run this with -Remove, and choose another name." } else { 'The first call asks you here in the browser.' }
    Write-Output "Added: that key can start Undertab for the agent $Agent, and nothing else. $first To take it away, run this with -Remove."
    if ($common) { Write-Output 'Windows has one list for all administrators of this computer, so the key can sign in as any of them. It starts this same program then too.' }
    if ($admin) { Write-Output "You are an administrator, so Windows starts the program over ssh with full rights. Any program of yours that can write in $(Split-Path $Program) can put another file in its place and get them. It is safer when the account you use the browser in is not an administrator." }
}
exit 0
