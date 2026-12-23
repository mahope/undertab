# Links the host on Windows and runs the protocol tests against it.
#
# NOT YET RUN on Windows. The same objects have only been linked and tested under Wine on Linux.
#
# On Linux:   scripts/build-windows-objects.sh      (writes build/windows/)
# Copy the repository folder, including build/windows/, to the Windows machine. Then, in a
# Developer PowerShell for Visual Studio:
#             powershell -ExecutionPolicy Bypass -File scripts\windows-spike.ps1
#
# Needs LLVM (clang.exe and lld-link.exe), Visual Studio Build Tools with the C++ workload, a
# Windows SDK and Node 22 or newer. Changes nothing outside build\: no registry, no browser.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$parts = Join-Path $root 'build\windows'
$program = Join-Path $root 'build\blood-browser.exe'

if (-not (Test-Path (Join-Path $parts 'bootstrap.ps1'))) {
    throw 'build\windows is missing. Run scripts/build-windows-objects.sh on Linux first.'
}
foreach ($tool in 'clang.exe', 'node.exe') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is not on PATH" }
}

# Native tools may write to stderr without failing, so only exit codes count from here.
$ErrorActionPreference = 'Continue'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $parts 'bootstrap.ps1')
if ($LASTEXITCODE -ne 0) { Write-Output "FAILED: linking (exit $LASTEXITCODE)"; exit 1 }
Copy-Item -Force (Join-Path $parts 'blood0.exe') $program

$env:HOST_PROGRAM = $program
& node --test (Join-Path $root 'tests\host-protocol.test.mjs')
$result = $LASTEXITCODE

Write-Output ''
Write-Output "Windows: $([Environment]::OSVersion.Version)"
Write-Output "Clang:   $((& clang --version | Select-Object -First 1))"
Write-Output "Node:    $(& node --version)"
if ($result -eq 0) { Write-Output 'RESULT: all protocol tests passed' } else { Write-Output "RESULT: protocol tests failed (exit $result)" }
exit $result
