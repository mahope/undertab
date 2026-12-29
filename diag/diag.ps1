# The steps of an update over ssh, from 0.0.5 to 0.0.6 and back. Only for a machine that is thrown away.
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
$O = "$env:SystemRoot\System32\OpenSSH"; $T = 'C:\t'; [void](mkdir $T)
if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) { Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null }
Start-Service sshd
cmd /c "$O\ssh-keygen.exe -q -t ed25519 -N `"`" -C made@up -f $T\k 2>&1"
$a = "$env:ProgramData\ssh\administrators_authorized_keys"; Copy-Item $T\k.pub $a
icacls.exe $a /inheritance:r /grant '*S-1-5-18:F' /grant '*S-1-5-32-544:F' | Out-Null
$root = "$env:LOCALAPPDATA\Undertab"; [void](mkdir $root -Force); Copy-Item old "$root\undertab-windows" -Recurse
& "$root\undertab-windows\undertab.exe" install --browser vivaldi
$opt = "-F NUL -i $T\k -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$T\kh -o StrictHostKeyChecking=accept-new"
function Over($file) { cmd /c "$O\ssh.exe $opt -T $env:USERNAME@127.0.0.1 `"powershell -NoProfile -Command -`" < $file 2>&1"; "code $LASTEXITCODE" }
$w = [Diagnostics.Stopwatch]::StartNew()
'== read'; Over diag\1.ps1; "seconds $([int]$w.Elapsed.TotalSeconds)"
'== the folder'; cmd /c "$O\ssh.exe $opt $env:USERNAME@127.0.0.1 `"mkdir AppData\Local\Temp\undertab-006`" 2>&1"
'== a wrong package'; Set-Content $T\bad.zip 'no'; cmd /c "$O\scp.exe $opt $T\bad.zip $env:USERNAME@127.0.0.1:AppData/Local/Temp/undertab-006/pakke.zip 2>&1"; Over diag\2.ps1
'== the update'; Add-Type -AssemblyName System.IO.Compression.FileSystem
$text = [IO.File]::ReadAllText("$pwd\diag\2.ps1"); [IO.Compression.ZipFile]::CreateFromDirectory("$pwd\ready", "$T\p.zip")
# The artifact comes unpacked here, so its zip is another one with the same files.
[IO.File]::WriteAllText("$T\2.ps1", $text.Replace('db4243315e191e46d5e1ca0eb63cfc8ef56ef7cb7b9faa47f8cf63eb3121988e', (Get-FileHash $T\p.zip).Hash))
cmd /c "$O\scp.exe $opt $T\p.zip $env:USERNAME@127.0.0.1:AppData/Local/Temp/undertab-006/pakke.zip 2>&1"; 
'== cut short in the middle, and then the update'
$u = "$root\undertab-windows"; [void](mkdir "$u\previous"); [IO.File]::WriteAllText("$u\update-moves.txt", "begun`nundertab.exe|previous\undertab.exe`n"); Move-Item "$u\undertab.exe" "$u\previous\undertab.exe"
Over diag\1.ps1
$w.Restart(); Over $T\2.ps1; "seconds $([int]$w.Elapsed.TotalSeconds)"
'== read'; Over diag\1.ps1
'== once more'; Over $T\2.ps1
'== who owns it, and whether the user without full rights can write'
foreach ($f in "undertab.exe", "extension\manifest.json", "previous", "FILES.txt") { $acl = Get-Acl "$root\undertab-windows\$f"; "$f owner=$($acl.Owner) inherited=$(-not $acl.AreAccessRulesProtected) $(($acl.Access | ForEach-Object { "$($_.IdentityReference):$($_.FileSystemRights)" }) -join ', ')" }
"parent $(((Get-Acl $root).Access | ForEach-Object { "$($_.IdentityReference):$($_.FileSystemRights)" }) -join ', ')"
'== doctor'; cmd /c "$O\ssh.exe $opt -T $env:USERNAME@127.0.0.1 `"AppData\Local\Undertab\undertab-windows\undertab.exe doctor`" 2>&1"; "code $LASTEXITCODE"
'== back'; cmd /c "$O\ssh.exe $opt -T $env:USERNAME@127.0.0.1 `"powershell -NoProfile -ExecutionPolicy Bypass -File AppData\Local\Undertab\undertab-windows\update.ps1 -Back`" 2>&1"
'== read'; Over diag\1.ps1
exit 0
