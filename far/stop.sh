#!/bin/bash
# Slukker Undertab for agenten helper: ingen nye forbindelser, den åbne afbrydes, og pc’en bliver spurgt, om noget kører endnu.
# Rører kun processer, der er startet med --agent helper mcp. Browseren, andre agenter og andre ssh-forbindelser røres ikke.
#   0 = bevist stoppet     1 = ikke bevist
set -uo pipefail
mappe="${UNDERTAB_FAR:-$HOME/.config/undertab-far}"
touch "$mappe/STOP" || { echo "IKKE BEVIST: kunne ikke slukke her."; exit 1; }
exec 9>> "$mappe/laas"; fri=nej
for _ in $(seq 20); do
  if flock -n 9; then fri=ja; break; fi
  pid=$(cat "$mappe/pid" 2>/dev/null || true)
  if [[ "$pid" =~ ^[0-9]+$ ]] && tr "\0" " " < "/proc/$pid/cmdline" 2>/dev/null | grep -q -- "--agent helper mcp"; then kill "$pid" 2>/dev/null; fi
  sleep 0.5
done
# En kommandolinje, der ikke kan læses, tæller som en, der kører.
ps='& { $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; try { for ($n = 0; $n -lt 20; $n++) { $p = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "undertab.exe" -and (-not $_.CommandLine -or $_.CommandLine -match "--agent\s+helper\s+mcp\s*$") }); if (-not $p) { "INTET KOERER"; exit 0 }; foreach ($x in $p) { if ($x.CommandLine) { Stop-Process -Id $x.ProcessId -Force -ErrorAction SilentlyContinue } }; Start-Sleep -Milliseconds 250 }; "KOERER ENDNU: $($p.Count)"; exit 1 } catch { "FEJL"; exit 1 } }'
ud=$(printf "%s\n" "$ps" | timeout 60 ssh -F /dev/null -T -i "${UNDERTAB_NOEGLE:-$HOME/.ssh/none}" -o IdentitiesOnly=yes -o IdentityAgent=none \
  -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${UNDERTAB_KENDTE:-$HOME/.ssh/known_hosts}" -o ConnectTimeout=10 \
  "${UNDERTAB_PC:-nobody@127.0.0.1}" "powershell -NoProfile -NonInteractive -Command -" 2>/dev/null); kode=$?
if [ $fri = ja ] && [ $kode = 0 ] && [ "$(tr -d "\r" <<< "$ud")" = "INTET KOERER" ]; then echo "STOPPET: intet kører på pc’en for helper, og her er slukket."; exit 0; fi
echo "IKKE BEVIST (kode $kode): her er slukket, men pc’en har ikke bekræftet det. Tryk Stop i Undertab, eller kør igen."
exit 1
