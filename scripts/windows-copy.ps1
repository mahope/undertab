# Over ssh, Windows starts a program of an administrator with full rights. Undertab lies in a folder where any program of the
# user can write, so this keeps a copy of undertab.exe where only an administrator can, for agents that come in over ssh with
# the access they have already. It makes no account, no key and no setting. As administrator:
#   windows-copy.ps1 -Sum <sha256 of undertab.exe>    puts the copy there, or a new one after an update
#   windows-copy.ps1 -Remove                          takes it away again, also a connection that is open
# The other machine then starts:  "C:\Program Files\undertab-remote\undertab.exe" --agent NAME mcp
param([string]$Sum, [switch]$Remove)
$ErrorActionPreference = 'Stop'
function Stop-Early([string]$why) { Write-Output "Nothing was changed: $why"; exit 2 }
if (-not (New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Stop-Early 'open PowerShell as administrator, and try again' }
$folder = Join-Path $env:ProgramFiles 'undertab-remote'
$copy = Join-Path $folder 'undertab.exe'
$new = Join-Path $folder 'new.exe'
function Stop-Copy { for ($n = 0; $n -lt 20; $n++) { $on = @(Get-CimInstance Win32_Process -Filter "Name='undertab.exe'" | Where-Object { $_.ExecutablePath -eq $copy }); if (-not $on) { return }; $on | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 250 } }

if ($Remove) {
    if (-not (Test-Path -LiteralPath $folder)) { Stop-Early 'there is no copy' }
    Stop-Copy
    Remove-Item -LiteralPath $folder -Recurse -Force
    Write-Output 'Removed: the copy, and any connection that used it.'
    exit 0
}
if ($Sum -notmatch '^[0-9a-fA-F]{64}\z') { Stop-Early '-Sum has to be the sha256 of undertab.exe' }
$program = Join-Path $env:LOCALAPPDATA 'Undertab\undertab-windows\undertab.exe'
if (-not [IO.File]::Exists($program)) { Stop-Early "there is no $program" }
$was = Test-Path -LiteralPath $folder
try {
    if (-not $was) { [void][IO.Directory]::CreateDirectory($folder) }
    # Closed to everybody else before anything is in it. Users may read and run.
    icacls.exe $folder /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' /q | Out-Null
    if ($LASTEXITCODE) { throw "the rights on $folder could not be set" }
    # Copied first and looked at afterwards, where nobody else can change it.
    [IO.File]::Copy($program, $new, $true)
    $stream = [IO.File]::OpenRead($new)
    try { $is = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)).Replace('-', '') } finally { $stream.Dispose() }
    if ($is -ne $Sum) { throw 'undertab.exe is not the version that this is for' }
    Stop-Copy
    if ([IO.File]::Exists($copy)) { [IO.File]::Delete($copy) }
    [IO.File]::Move($new, $copy)
} catch {
    $why = $_.Exception.Message
    try { if ($was) { [IO.File]::Delete($new) } else { Remove-Item -LiteralPath $folder -Recurse -Force } } catch { Write-Output "$why. Run this with -Remove."; exit 1 }
    Stop-Early $why
}
Write-Output "Copied to $copy. Only an administrator can change it."
exit 0
