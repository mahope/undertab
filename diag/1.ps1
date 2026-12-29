$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
$u = "$env:LOCALAPPDATA\Undertab\undertab-windows"; $k = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\undertab.host'
$p = try { ([IO.File]::ReadAllText((Get-Item $k).GetValue('')) | ConvertFrom-Json).path } catch { '' }
"1 registreret sti er den ventede: $($p -eq "$u\undertab.exe")"
"2 version: $(try { [IO.File]::ReadAllText("$u\VERSION.txt").Trim() } catch { 'findes ikke' })   programmets sum: $(try { (Get-FileHash "$u\undertab.exe").Hash.ToLower() } catch { 'findes ikke' })"
"3 forrige version: $(try { [IO.File]::ReadAllText("$u\previous\VERSION.txt").Trim() } catch { 'findes ikke' })   afbrudt opdatering: $(Test-Path "$u\update-moves.txt")"
"4 port-fil: $(Test-Path "$env:LOCALAPPDATA\undertab\port")   kører undertab.exe: $(@(Get-Process undertab -ErrorAction SilentlyContinue).Count)   kører Vivaldi: $([bool](Get-Process vivaldi -ErrorAction SilentlyContinue))"
"5 helper findes som agentnøgle: $(Test-Path "$env:APPDATA\undertab\helper.key")   konto undertab-helper findes: $([bool](Get-LocalUser undertab-helper -ErrorAction SilentlyContinue))   mappe: $(Test-Path "$env:ProgramFiles\undertab-helper")"
$o = Get-ItemProperty HKLM:\SOFTWARE\OpenSSH -ErrorAction SilentlyContinue
"6 DefaultShell: $(if ($o.DefaultShell) { $o.DefaultShell } else { 'cmd (standard)' })   DefaultShellCommandOption: $(if ($o.DefaultShellCommandOption) { $o.DefaultShellCommandOption } else { 'standard' })"
"7 sshd_config, hvem og hvor: $(@([IO.File]::ReadAllLines("$env:ProgramData\ssh\sshd_config") | ForEach-Object { $_.Trim() -replace '\s+', ' ' } | Where-Object { $_ -match '^(AuthorizedKeysFile|AuthorizedKeysCommand|Match|Include|ForceCommand|AllowGroups|PubkeyAuthentication|StrictModes)' }) -join ' | ')   regler med brugernavne: $(@([IO.File]::ReadAllLines("$env:ProgramData\ssh\sshd_config") | Where-Object { $_ -match '^\s*(AllowUsers|DenyUsers|DenyGroups)' }).Count)"
"8 administrator her: $((New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))   skærmen er låst: $([bool](Get-Process LogonUI -ErrorAction SilentlyContinue))   other kører: $([bool](Get-Process other* -ErrorAction SilentlyContinue))   other-kommando: $([bool](Get-Command other -ErrorAction SilentlyContinue))"
"9 kun læst, intet ændret"
exit
