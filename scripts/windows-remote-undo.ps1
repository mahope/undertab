# Takes away what windows-remote.ps1 made for an agent, or was about to make, and proves it. For when adding went wrong or
# nobody knows how it went: the adding may still be running here after the connection to it was lost.
# It has to lie in the same folder as windows-remote.ps1 and windows-remote-check.ps1, where only an administrator can write.
#   windows-remote-undo.ps1 -Agent helper     "Nothing is open" and 0, or "Not proven" with why and 1
# Afterwards windows-remote.ps1 has another name there, so that nothing that was on its way can start it.
param([Parameter(Mandatory = $true)][string]$Agent)
$ErrorActionPreference = 'Stop'
if ($Agent -cnotmatch '^[a-z0-9][a-z0-9-]{0,10}\z') { Write-Output 'Not proven: that is not the name of an agent'; exit 1 }
$first = Join-Path $PSScriptRoot 'windows-remote.ps1'
$script = Join-Path $PSScriptRoot 'windows-remote-taken.ps1'
$check = Join-Path $PSScriptRoot 'windows-remote-check.ps1'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$why = @()

# First nobody can start it any more. Then whoever had started it is stopped. In the other order one could slip through.
for ($n = 0; [IO.File]::Exists($first) -and $n -lt 40; $n++) {
    try { if ([IO.File]::Exists($script)) { [IO.File]::Delete($script) }; [IO.File]::Move($first, $script) } catch { Start-Sleep -Milliseconds 250 }
}
if ([IO.File]::Exists($first)) { $why += 'windows-remote.ps1 could not be put away' }
if (-not [IO.File]::Exists($script)) { $why += 'windows-remote.ps1 is not here' }

# A command line that cannot be read may be the one. One that is just ending has none either, so it is looked at again.
$running = @('not looked at')
for ($n = 0; $running -and $n -lt 40; $n++) {
    if ($n) { Start-Sleep -Milliseconds 250 }
    try {
        $running = @(Get-CimInstance Win32_Process | Where-Object {
            $_.ProcessId -ne $PID -and $(if ($_.CommandLine) { $_.CommandLine -match 'windows-remote\.ps1' -and $_.CommandLine -match "-Agent\s+[`"']?$Agent([`"'\s]|\z)" } else { $_.Name -in 'powershell.exe', 'pwsh.exe', 'cmd.exe' })
        })
    } catch { $running = @('could not be read'); continue }
    foreach ($p in $running) { if ($p.CommandLine) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } }
}
if ($running) { $why += 'the adding may still be running' } else { Write-Output 'No adding is running, and none can start.' }

# Its own process, so that whatever goes wrong in it is seen here.
if ([IO.File]::Exists($script)) {
    # Right after the adding was stopped, Windows may still hold the folder of the account. Then the account is shut but there,
    # and a little later the same command takes it too.
    for ($n = 0; $n -lt 4; $n++) {
        if ($n) { Start-Sleep -Seconds 3 }
        $said = @(& $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Agent $Agent -Remove)
        $code = $LASTEXITCODE
        if ($code -ne 1 -and "$said" -notmatch '^Shut: ') { break }
    }
    Write-Output $said
    # 2 is that there was nothing to take away. Whether that is so, the check says.
    if ($code -ne 0 -and $code -ne 2) { $why += "taking it away ended with $code" }
}
$said = @(& $powershell -NoProfile -ExecutionPolicy Bypass -File $check -Agent $Agent)
$code = $LASTEXITCODE
Write-Output $said
if ($code -ne 0 -or "$($said -join ' ')" -notmatch '^Shut: ') { $why += 'the check does not say that it is shut' }

if ($why) { Write-Output "Not proven: $($why -join ', ')"; exit 1 }
Write-Output "Nothing is open for $Agent"
exit 0
