#!/bin/bash
# Slukker Undertab for agenten helper: ingen nye forbindelser, dem her afbrydes, og pc’en bliver spurgt, om noget kører endnu.
# Rører kun processer, der er startet med --agent helper mcp. Browseren, andre agenter og andre ssh-forbindelser røres ikke.
#   0 = bevist stoppet     1 = ikke bevist
set -uo pipefail
mappe="${UNDERTAB_FAR:-$HOME/.config/undertab-far}"
kald="\"%LOCALAPPDATA%\\Undertab\\undertab-windows\\undertab.exe\" --agent helper mcp"
touch "$mappe/STOP" && rm -f "$mappe/kortlov" || { echo "IKKE BEVIST: kunne ikke slukke her."; exit 1; }
# Vores ssh kendes på hele sit sidste argument, også hvis scriptet, der startede den, er dræbt.
vores() { local f a; for f in /proc/[0-9]*/cmdline; do a=(); mapfile -d "" -t a 2>/dev/null < "$f" || continue; [ ${#a[@]} -gt 1 ] && [ "${a[-1]}" = "$kald" ] && { f=${f#/proc/}; echo "${f%/cmdline}"; }; done 2>/dev/null; }
exec 9>> "$mappe/laas"; laas=nej her=ja
for n in $(seq 40); do
  [ $laas = ja ] || { flock -n 9 && laas=ja; }
  pids=$(vores)
  # Med låsen i hånden kan ingen starte. Er der så heller ingen tilbage, er det slut her.
  if [ $laas = ja ] && [ -z "$pids" ]; then her=nej; break; fi
  for p in $pids; do if [ "$n" -gt 10 ]; then kill -9 "$p"; else kill "$p"; fi 2>/dev/null; done
  sleep 0.25
done
# Først når pc’en to gange med et sekund imellem ikke har noget. En kommandolinje, der ikke kan læses, tæller som en, der kører.
ps='& { $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; try { $tom = 0; for ($n = 0; $n -lt 30; $n++) { $p = @(Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq "undertab.exe" -and -not $_.CommandLine) -or ($_.Name -in "undertab.exe", "cmd.exe" -and $_.CommandLine -match "--agent\s+helper\s+mcp[\s\x22]*$") }); if ($p) { $tom = 0; foreach ($x in $p) { if ($x.CommandLine) { Stop-Process -Id $x.ProcessId -Force -ErrorAction SilentlyContinue } }; Start-Sleep -Milliseconds 250 } else { $tom++; if ($tom -eq 2) { "INTET KOERER"; exit 0 }; Start-Sleep -Seconds 1 } }; "KOERER ENDNU"; exit 1 } catch { "FEJL"; exit 1 } }'
ud=$(printf "%s\n" "$ps" | timeout 60 ssh -F /dev/null -T -i "${UNDERTAB_NOEGLE:-$HOME/.ssh/none}" -o IdentitiesOnly=yes -o IdentityAgent=none \
  -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${UNDERTAB_KENDTE:-$HOME/.ssh/known_hosts}" -o ConnectTimeout=10 \
  "${UNDERTAB_PC:-nobody@127.0.0.1}" "powershell -NoProfile -NonInteractive -Command -" 2>/dev/null); kode=$?
if [ $her = nej ] && [ $kode = 0 ] && [ "$(tr -d "\r" <<< "$ud")" = "INTET KOERER" ]; then echo "STOPPET: intet kører på pc’en for helper, og her er slukket."; exit 0; fi
[ $her = nej ] || echo "Der kører stadig en forbindelse her på helper."
echo "IKKE BEVIST (kode $kode): her er slukket for nye, men det er ikke bekræftet, at alt er stoppet. Kør igen, eller fjern agenten helper i Undertab. (Stop-knappen dér stopper alle agenter.)"
exit 1
