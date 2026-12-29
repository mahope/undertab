# Measures what keeps the folder of the account from being taken away. Only for a machine that is thrown away.
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
$O = "$env:SystemRoot\System32\OpenSSH"; $T = 'C:\t'; [void](mkdir $T)
if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) { Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null }
Start-Service sshd
cmd /c "$O\ssh.exe -V 2>&1"
cmd /c "$O\ssh-keygen.exe -q -t ed25519 -N `"`" -C made@up -f $T\k 2>&1"
Invoke-WebRequest https://live.sysinternals.com/handle64.exe -OutFile $T\handle64.exe -UseBasicParsing
"handle: $((Get-AuthenticodeSignature $T\handle64.exe).Status)"
$root = "$env:LOCALAPPDATA\Undertab"; [void](mkdir $root -Force); Copy-Item ready "$root\undertab-windows" -Recurse
[void](mkdir "$env:APPDATA\undertab" -Force); Set-Content "$root\port" '1'
$sum = (Get-FileHash "$root\undertab-windows\undertab.exe").Hash; $pub = (Get-Content $T\k.pub).Trim()
Set-Content $T\ping '{"jsonrpc":"2.0","id":1,"method":"ping"}'
$sshArgs = "-F NUL -i $T\k -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$T\kh -o StrictHostKeyChecking=accept-new -T undertab-helper@127.0.0.1"
function Look($what) {
    $sid = (Get-LocalUser undertab-helper -ErrorAction SilentlyContinue).SID.Value
    "--- $what"
    if (-not $sid) { 'no account'; return }
    "hives: $((cmd /c 'reg query HKU' | Select-String $sid) -join ' ') loaded: $((Get-CimInstance Win32_UserProfile | Where-Object { $_.SID -eq $sid }).Loaded)"
    Get-Process -IncludeUserName | Where-Object { $_.UserName -like '*undertab*' -or $_.Name -like 'sshd*' } | ForEach-Object { "proc $($_.Id) $($_.Name) $($_.UserName)" }
    & $T\handle64.exe -accepteula -nobanner -a $sid | Select-Object -First 25
    & $T\handle64.exe -accepteula -nobanner -a 'Users\undertab-helper' | Select-Object -First 25
}
Set-Content "$env:APPDATA\undertab\helper.key" 'made up'
$r = powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows-remote.ps1 -Agent helper -Key $pub -From 127.0.0.1 -Sum $sum
"add $LASTEXITCODE $r"
Look 'made, never used'
cmd /c "$O\ssh.exe $sshArgs < $T\ping 2>&1"
Start-Sleep 3
Look 'one connection that ended by itself'
$c = New-Object Diagnostics.ProcessStartInfo "$O\ssh.exe", $sshArgs; $c.UseShellExecute = $false; $c.RedirectStandardInput = $true
$q = [Diagnostics.Process]::Start($c); Start-Sleep 4
Look 'one that is open'
$r = powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows-remote.ps1 -Agent helper -Remove
"remove $LASTEXITCODE $r"; "the open one ended: $($q.HasExited)"
Look 'after remove'
$sid = (Get-LocalUser undertab-helper -ErrorAction SilentlyContinue).SID.Value
if ($sid) {
    cmd /c "reg unload HKU\$sid 2>&1"; cmd /c "reg unload HKU\${sid}_Classes 2>&1"
    Restart-Service sshd -Force; Start-Sleep 3
    Look 'after sshd was started again'
    $r = powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows-remote.ps1 -Agent helper -Remove
    "remove $LASTEXITCODE $r"
}
exit 0
