$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
$u = "$env:LOCALAPPDATA\Undertab\undertab-windows"; $k = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\undertab.host'
$p = try { ([IO.File]::ReadAllText((Get-Item $k).GetValue('')) | ConvertFrom-Json).path } catch { '' }
"1 registreret sti er den ventede: $($p -eq "$u\undertab.exe")"
"2 version: $(try { [IO.File]::ReadAllText("$u\VERSION.txt").Trim() } catch { 'findes ikke' })   programmets sum: $(try { (Get-FileHash "$u\undertab.exe").Hash.ToLower() } catch { 'findes ikke' })"
"3 forrige version: $(try { [IO.File]::ReadAllText("$u\previous\VERSION.txt").Trim() } catch { 'findes ikke' })   afbrudt opdatering: $(Test-Path "$u\update-moves.txt")"
"4 port-fil: $(Test-Path "$env:LOCALAPPDATA\undertab\port")   kører undertab.exe: $(@(Get-Process undertab -ErrorAction SilentlyContinue).Count)   kører Vivaldi: $([bool](Get-Process vivaldi -ErrorAction SilentlyContinue))"
"5 administrator her: $((New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))   skærmen er låst: $([bool](Get-Process LogonUI -ErrorAction SilentlyContinue))   other kører: $([bool](Get-Process other* -ErrorAction SilentlyContinue))   other-kommando: $([bool](Get-Command other -ErrorAction SilentlyContinue))"
$mig = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value; function Fuld($f) { [bool]((Get-Acl $f -ErrorAction SilentlyContinue).Access | Where-Object { $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -match 'FullControl' -and $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -eq $mig }) }
"6 hans bruger har fuld adgang til undertab.exe: $(Fuld "$u\undertab.exe")   udvidelsen: $(Fuld "$u\extension\manifest.json")"
"7 kun læst, intet ændret"
exit
