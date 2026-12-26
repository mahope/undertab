& {
    $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"
    function Stands($why) { Write-Host "`nSTOP: $why" -ForegroundColor Red }
    $summer = @{ "FILES.txt" = "e4a9fc3b7d96d35db739b17ecca932a7e7f344cff9ce1f5af75355a9c7832303"; "update.ps1" = "244282b9d7af0409c4c79ead69e4c85b508ecc174c0990cb80f5bc0d4fabe062" }
    $ny = Join-Path $env:TEMP ("undertab-" + [Guid]::NewGuid().ToString("N"))
    try {
        $hentet = (New-Object -ComObject Shell.Application).Namespace("shell:Downloads").Self.Path
        $zip = Get-ChildItem -Path $hentet -Filter "undertab-windows-ready*.zip" | Sort-Object LastWriteTime | Select-Object -Last 1
        if (-not $zip) { Stands "Pakken ligger ikke i $hentet. Hent den først. Intet er ændret."; return }
        Unblock-File -LiteralPath $zip.FullName
        Expand-Archive -LiteralPath $zip.FullName -DestinationPath $ny
        foreach ($navn in $summer.Keys) {
            $fil = Join-Path $ny $navn
            if (-not (Test-Path -LiteralPath $fil) -or (Get-FileHash -LiteralPath $fil).Hash -ne $summer[$navn]) { Stands "$navn er ikke den fil, der blev prøvet. Slet $($zip.Name), og hent den igen. Intet er ændret."; return }
        }
        $script = Join-Path $ny "update.ps1"
        $set = (powershell -NoProfile -ExecutionPolicy Bypass -File $script -Check) -join "`n"
        if ($LASTEXITCODE -ne 0 -and $set -notmatch "was cut short") { Write-Host $set; Stands "Kontrollen sagde nej. Intet er ændret. Send teksten ovenfor videre."; return }
        $gjort = (powershell -NoProfile -ExecutionPolicy Bypass -File $script) -join "`n"; $kode = $LASTEXITCODE
        if ($gjort -match "this version is in already") { Write-Host "`nVersion 0.0.2 er allerede lagt ind. Tryk på genindlæs-pilen, hvis du ikke har gjort det." -ForegroundColor Green; return }
        if ($kode -eq 0 -and $gjort -match "Now in: undertab 0\.0\.2, b537097") { Write-Host "`nFÆRDIG: Undertab 0.0.2 er lagt ind. Tryk nu på genindlæs-pilen ved Undertab på vivaldi://extensions." -ForegroundColor Green; return }
        Write-Host $gjort
        if ($gjort -match "all is as it was|NOTHING WAS CHANGED") { Stands "Opdateringen kunne ikke gennemføres, og alt er, som det var. Send teksten ovenfor videre." }
        else { Stands "Opdateringen blev ikke færdig. Kør det samme stykke igen. Hjælper det ikke, så send teksten ovenfor videre." }
    } catch { Stands "$($_.Exception.Message) Send teksten videre." }
    finally { if (Test-Path -LiteralPath $ny) { Remove-Item -LiteralPath $ny -Recurse -Force -ErrorAction SilentlyContinue } }
}
