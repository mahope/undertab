# Lets an agent on another machine use Undertab on this computer over ssh, through a Windows account made for it alone.
# The account is not an administrator, and its one ssh key can start Undertab for that agent and nothing else. The list of
# keys for administrators is not touched, and neither are the settings of the ssh server, which has to be there already.
#
# Add the agent in Undertab first (Settings, Agents), and choose there which sites it may use. Then, as administrator:
#   windows-remote.ps1 -Agent helper -Key "ssh-ed25519 AAAA..." -From 100.64.0.1 -Sum <sha256 of undertab.exe>
#   windows-remote.ps1 -Agent helper -Update -Sum <sha256>     takes the new undertab.exe after an update of Undertab
#   windows-remote.ps1 -Agent helper -Remove     takes all of it away again, also a connection that is open
param([Parameter(Mandatory = $true)][string]$Agent, [string]$Key, [string]$From, [string]$Sum, [switch]$Update, [switch]$Remove)
$ErrorActionPreference = 'Stop'
function Stop-Early([string]$why) { Write-Output "Nothing was changed: $why"; exit 2 }

if ($Agent -cnotmatch '^[a-z0-9][a-z0-9-]{0,10}\z') { Stop-Early 'the name of the agent is 1 to 11 lower-case letters, digits and hyphens' }
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Stop-Early 'open PowerShell as administrator, and try again' }
# Windows takes 20 letters.
$account = "undertab-$Agent"
$mark = "Undertab, for the agent $Agent"
$folder = Join-Path $env:ProgramFiles $account
$state = Join-Path $env:LOCALAPPDATA 'undertab'
$mine = Join-Path $env:APPDATA "undertab\$Agent.key"
$hidden = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
function Get-Its([string]$sid) { (Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid" -ErrorAction SilentlyContinue).ProfileImagePath }
# Not being told is not the same as not being there. Then nothing goes on.
function Get-Ours { try { Get-LocalUser -Name $account -ErrorAction Stop } catch [Microsoft.PowerShell.Commands.UserNotFoundException] { } }
function Set-Rights([string]$path, [string[]]$grants) {
    icacls.exe $path /inheritance:r /grant:r $grants /q | Out-Null
    if ($LASTEXITCODE) { throw "the rights on $path could not be set" }
}

# What the account runs now, such as a connection that is open. Gives what could not be stopped.
function Stop-Its([string]$sid) {
    for ($n = 0; $n -lt 20; $n++) {
        $running = @(Get-CimInstance Win32_Process | Where-Object { $sid -eq $(try { (Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid -ErrorAction Stop).Sid } catch { '' }) })
        if (-not $running) { return }
        foreach ($p in $running) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Milliseconds 250
    }
    "a program that $account runs"
}
# Copied first and looked at afterwards, in a place where only an administrator can write. The one the user has could be
# changed by any program of the user.
function Copy-Checked([string]$to) {
    [IO.File]::Copy($program, $to, $true)
    $stream = [IO.File]::OpenRead($to)
    try { $is = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)).Replace('-', '') } finally { $stream.Dispose() }
    if ($is -ne $Sum) { throw 'undertab.exe is not the version that this is for' }
}

# Everything that adding makes. Each part is taken away whether or not the others are there, so it can be run again.
$later = $false
function Remove-All {
    $left = @()
    $user = Get-Ours
    if ($user) {
        $sid = $user.SID.Value
        try { Disable-LocalUser -SID $user.SID } catch { $left += "the account $account is still open" }
        # The two files that let anybody in go first, whatever becomes of the rest.
        $its = Get-Its $sid
        if (-not $its) { $its = Join-Path (Split-Path -Parent $env:PUBLIC) $account }
        foreach ($file in "$its\.ssh\authorized_keys", "$its\AppData\Roaming\undertab\$Agent.key") { try { if ([IO.File]::Exists($file)) { [IO.File]::Delete($file) } } catch { $left += $file } }
        $left += @(Stop-Its $sid)
        if (Test-Path -LiteralPath $state) { icacls.exe $state /remove:g "*$sid" /q | Out-Null; if ($LASTEXITCODE) { $left += "a right to read in $state" } }
        # Once the account has been used, Windows' ssh server keeps its folder open until the computer is started again.
        # The account stays with it, shut and without a key, or nobody would find the folder the next time.
        try { Get-CimInstance Win32_UserProfile | Where-Object { $_.SID -eq $sid } | Remove-CimInstance -ErrorAction Stop } catch { }
        # Windows may forget the folder and leave some of it. rd does not follow a link out of it.
        if (-not (Get-Its $sid) -and (Split-Path -Leaf $its) -like "$account*" -and (Test-Path -LiteralPath $its)) { cmd.exe /d /c "rd /s /q `"$its`" >nul 2>&1" }
        # Not what Windows said, but what is there.
        $script:later = [bool](Get-Its $sid) -or (Test-Path -LiteralPath $its)
        if (-not $script:later) { try { Remove-LocalUser -SID $user.SID } catch { $left += "the account $account, which is shut" } }
    }
    if (Test-Path -LiteralPath $hidden) { Remove-ItemProperty -LiteralPath $hidden -Name $account -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $folder) { try { Remove-Item -LiteralPath $folder -Recurse -Force } catch { $left += $folder } }
    $left
}

$there = Get-Ours
if ($there -and $there.Description -ne $mark) { Stop-Early "there is an account called $account that this did not make" }
if ($Remove) {
    if (-not $there -and -not (Test-Path -LiteralPath $folder)) { Stop-Early "there is nothing for $Agent" }
    $left = @(Remove-All)
    if ($left) { Write-Output "Only half done. Run it again. Left: $($left -join ', ')"; exit 1 }
    if ($later) { Write-Output "Shut: the ssh key, the key to Undertab and the copy of the program are gone, and so is any connection. Windows keeps the folder of the account $account until the computer is started again. Run this once more after that, and the folder and the account, which is shut, go too. Remove $Agent in Undertab as well." }
    else { Write-Output "Removed: the account $account, its ssh key, its key to Undertab and its copy of the program. Remove $Agent in Undertab as well." }
    exit 0
}

if ($Sum -notmatch '^[0-9a-fA-F]{64}\z') { Stop-Early '-Sum has to be the sha256 of undertab.exe' }
$program = Join-Path $env:LOCALAPPDATA 'Undertab\undertab-windows\undertab.exe'
if (-not [IO.File]::Exists($program)) { Stop-Early "there is no $program" }
if ($Update) {
    $copy = Join-Path $folder 'undertab.exe'; $new = Join-Path $folder 'new.exe'
    if (-not $there -or -not $there.Enabled -or -not [IO.File]::Exists($copy)) { Stop-Early "$Agent has not been added here" }
    $checked = $false
    try { Copy-Checked $new; $checked = $true; if (Stop-Its $there.SID.Value) { throw "a program that $account runs could not be stopped" }; [IO.File]::Replace($new, $copy, [NullString]::Value) }
    catch {
        $why = $_.Exception.Message
        # The checked one is all there is, should Windows have taken the old one away and not put it in its place.
        try { if (-not $checked -or [IO.File]::Exists($copy)) { [IO.File]::Delete($new) } else { [IO.File]::Move($new, $copy) } } catch { $why += " $($_.Exception.Message)" }
        Write-Output "Not updated: $why. A connection that was open may have ended. Look at which version is in ${folder}, and run this again"
        exit 1
    }
    Write-Output "Updated: $Agent uses that version from its next connection. The one that was open has ended."
    exit 0
}
if ($Key -cnotmatch '^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}( [A-Za-z0-9@._-]+)?\z') { Stop-Early 'the key has to be one line that begins with "ssh-ed25519", from the .pub file on the other machine' }
$address = $null
if (-not [Net.IPAddress]::TryParse($From, [ref]$address) -or $address.ToString() -ne $From) { Stop-Early '-From has to be the one address that the other machine comes from' }
if ($there -and -not $there.Enabled) { Stop-Early "$Agent was taken away, but Windows still has the folder of its account. Restart the computer, and run this with -Remove first" }
if ($there -or (Test-Path -LiteralPath $folder)) { Stop-Early "$Agent has been added already. Run this with -Remove first" }
if (-not [IO.File]::Exists($mine)) { Stop-Early "there is no $mine. Add $Agent in Undertab first, under Settings, and choose its sites there" }
$settings = "$env:ProgramData\ssh\sshd_config"
$service = Get-Service sshd -ErrorAction SilentlyContinue
if (-not $service -or $service.Status -ne 'Running' -or -not [IO.File]::Exists($settings)) { Stop-Early 'the ssh server of Windows is not running' }
$open = [Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', 'Registry64').OpenSubKey('SOFTWARE\OpenSSH')
$shell = if ($open) { $open.GetValue('DefaultShell') }
$option = if ($open) { $open.GetValue('DefaultShellCommandOption') }
if (($shell -and $shell -ne "$env:SystemRoot\System32\cmd.exe") -or ($option -and $option -ne '/c')) { Stop-Early "the ssh server is set to start $shell $option, and this only knows how to write the line for the cmd.exe of Windows" }
# Nothing in the settings may decide something else for this account.
$said = @([IO.File]::ReadAllLines($settings) | ForEach-Object { $_.Trim() -replace '\s+', ' ' } | Where-Object { $_ -match '^"?(AuthorizedKeys|Match|Include|ForceCommand|AllowUsers|AllowGroups|DenyUsers|DenyGroups|PubkeyAuthentication|StrictModes)' }) -join '|'
# Newer versions of Windows only let in administrators and those in a group made for it. Then the account goes in that group.
$group = $null
if ($said -match '(^|\|)AllowGroups administrators "openssh users"(\||\z)') {
    $group = Get-LocalGroup -Name 'OpenSSH Users' -ErrorAction SilentlyContinue
    if (-not $group) { Stop-Early "$settings only lets in a group that is not there: OpenSSH Users" }
    $said = (@($said -split '\|') | Where-Object { $_ -ne 'AllowGroups administrators "openssh users"' }) -join '|'
}
if ($said -notmatch '^AuthorizedKeysFile \.ssh/authorized_keys(\|Match Group administrators\|AuthorizedKeysFile __PROGRAMDATA__/ssh/administrators_authorized_keys)?\z') { Stop-Early "$settings has been changed as to who may come in or where keys are kept: $said" }
$port = Join-Path $state 'port'
foreach ($path in $port, $folder) { if ($path -match '["%^&|<>!\r\n]' -or $path -match '[^\x20-\x7e]') { Stop-Early "the path $path cannot be written in the list of keys" } }

try {
    [void][IO.Directory]::CreateDirectory($folder)
    $copy = Join-Path $folder 'undertab.exe'
    Copy-Checked $copy

    $random = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
    # Nobody gets to know it. The account is only used with the ssh key.
    $password = New-Object Security.SecureString
    foreach ($c in ('aA1!' + [Convert]::ToBase64String($random)).ToCharArray()) { $password.AppendChar($c) }
    $user = New-LocalUser -Name $account -Password $password -Description $mark -PasswordNeverExpires -UserMayNotChangePassword -AccountNeverExpires
    $sid = $user.SID.Value
    if ($group) { Add-LocalGroupMember -SID $group.SID -Member $user }
    if (-not (Test-Path -LiteralPath $hidden)) { New-Item -Path $hidden -Force | Out-Null }
    New-ItemProperty -LiteralPath $hidden -Name $account -Value 0 -PropertyType DWord -Force | Out-Null
    Set-Rights $folder @("*S-1-5-32-544:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F", "*${sid}:(OI)(CI)RX")

    Add-Type -Namespace Undertab -Name Profiles -MemberDefinition '[DllImport("userenv.dll", CharSet = CharSet.Unicode)] public static extern int CreateProfile(string sid, string name, System.Text.StringBuilder path, uint length);'
    $where = New-Object Text.StringBuilder 260
    if ([Undertab.Profiles]::CreateProfile($sid, $account, $where, 260)) { throw 'Windows did not make a folder for the account' }
    $its = $where.ToString()

    # The browser's program writes its port here each time it starts. Only the files right in it, and only to read.
    icacls.exe $state /grant "*${sid}:(OI)(NP)R" /q | Out-Null
    if ($LASTEXITCODE) { throw "the account could not be let in to read $state" }

    $keys = Join-Path $its 'AppData\Roaming\undertab'
    [void][IO.Directory]::CreateDirectory($keys)
    $its_key = Join-Path $keys "$Agent.key"
    [IO.File]::WriteAllText($its_key, '')
    Set-Rights $its_key @("*S-1-5-32-544:F", "*S-1-5-18:F", "*${sid}:R")
    [IO.File]::WriteAllBytes($its_key, [IO.File]::ReadAllBytes($mine))

    $ssh = Join-Path $its '.ssh'
    [void][IO.Directory]::CreateDirectory($ssh)
    Set-Rights $ssh @("*S-1-5-32-544:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F", "*${sid}:(OI)(CI)RX")
    $line = "restrict,from=`"$From`",command=`"set \`"UNDERTAB_PORT_FILE=$port\`"&& \`"$copy\`" --agent $Agent mcp`" ssh-ed25519 $(($Key -split ' ')[1]) $account`n"
    [IO.File]::WriteAllText((Join-Path $ssh 'authorized_keys'), $line, (New-Object Text.UTF8Encoding $false))
    # Last, so that whatever goes wrong before this leaves the key where it was.
    [IO.File]::Delete($mine)
} catch {
    $why = $_.Exception.Message
    $left = @(Remove-All)
    if ($left) { Write-Output "$why. Run this with -Remove. Left: $($left -join ', ')"; exit 1 }
    if ($later) { Write-Output "$why. $Agent was not added. The account $account is shut, and Windows keeps its folder until the computer is started again. Run this with -Remove after that"; exit 1 }
    Stop-Early $why
}
Write-Output "Added: from $From, that key can start Undertab for the agent $Agent as the account $account, which is not an administrator, and nothing else. It may do what you have chosen for $Agent in Undertab. To take it away, run this with -Remove."
exit 0
