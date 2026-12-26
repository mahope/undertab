& {
    $ErrorActionPreference = "Stop"
    function Stands($why) { Write-Host "`nSTOP: $why" -ForegroundColor Red }
    $undertab = "$env:LOCALAPPDATA\Undertab\undertab-windows\undertab.exe"; $fil = "$env:APPDATA\undertab\proeve.key"; $gammel = "$fil.old"
    $kaldt = $false; $ok = $false
    try {
        if (-not (Test-Path -LiteralPath $undertab) -or (& $undertab --version) -ne "0.0.2") { Stands "Version 0.0.2 er ikke lagt ind. Kør første stykke først. Nøglen er ikke rørt."; return }
        if (-not ((& $undertab doctor) -match "^ok +extension")) { Stands "Udvidelsen svarer ikke. Åbn Vivaldi, tryk på genindlæs-pilen ved Undertab, og kør det her igen. Nøglen er ikke rørt."; return }
        # Findes begge filer, er den nye nøgle gemt, og kun oprydningen mangler.
        if ((Test-Path -LiteralPath $fil) -and -not (Test-Path -LiteralPath $gammel)) { Move-Item -LiteralPath $fil -Destination $gammel }
        $kaldt = $true
        Write-Host "`nÅbn Undertab-ikonet i Vivaldi, og tryk på »Giv den en ny nøgle«. Det venter i op til fem minutter." -ForegroundColor Yellow
        $null = & $undertab --agent proeve list
        $ok = $LASTEXITCODE -eq 0
    } catch { Stands "$($_.Exception.Message) Send teksten videre." }
    finally {
        if ($ok) {
            if (Test-Path -LiteralPath $gammel) { Remove-Item -LiteralPath $gammel -Force -ErrorAction SilentlyContinue }
            Get-ChildItem -Path (New-Object -ComObject Shell.Application).Namespace("shell:Downloads").Self.Path -Filter "undertab-windows-ready*.zip" | Remove-Item -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $gammel) { Stands "Nøglen er skiftet, men den gamle fil kunne ikke slettes: $gammel" } else { Write-Host "`nFÆRDIG: proeve har en ny nøgle, og den gamle virker ikke mere." -ForegroundColor Green }
        } elseif ($kaldt) {
            if (Test-Path -LiteralPath $fil) { Stands "Der ligger en nøgle, men kaldet lykkedes ikke. Kør det samme stykke igen." }
            elseif (Test-Path -LiteralPath $gammel) { Move-Item -LiteralPath $gammel -Destination $fil; Stands "Nøglen blev ikke skiftet. Den gamle er lagt på plads igen og virker stadig. Du kan køre stykket igen." }
            else { Stands "Agenten proeve blev ikke lukket ind. Du kan køre stykket igen." }
        }
    }
}
