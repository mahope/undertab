#!/bin/bash
# Starter det installerede Undertab på pc’en for agenten helper, gennem den ssh-adgang, der er i forvejen, og som brugerens egen
# bruger. Ændrer intet på pc’en. Én forbindelse ad gangen. Sluk: stop.sh. Tænd igen: fjern filen STOP.
set -uo pipefail
mappe="${UNDERTAB_FAR:-$HOME/.config/undertab-far}"
kald="\"%LOCALAPPDATA%\\Undertab\\undertab-windows\\undertab.exe\" --agent helper mcp"
[ -d "$mappe" ] || { echo "Undertab er ikke sat op her." >&2; exit 4; }
# ssh lukker selv alle filer, den arver. Derfor holder dette script låsen, så længe ssh kører, og ssh er dets barn.
exec 9>> "$mappe/laas"; flock -n 9 || { echo "Undertab er i brug her i forvejen." >&2; exit 5; }
# Efter låsen, så stop.sh kan være sikker på, at ingen er på vej. Kun proev.py må starte, mens der er slukket, og kun kort.
if [ -e "$mappe/STOP" ]; then
  til=$(cat "$mappe/kortlov" 2>/dev/null)
  [[ "$til" =~ ^[0-9]{10}$ ]] && [ "$(date +%s)" -lt "$til" ] || { echo "Undertab er slukket her (filen STOP findes)." >&2; exit 3; }
fi
barn="" slut=""
trap 'slut=ja; [ -z "$barn" ] || kill "$barn" 2>/dev/null' TERM INT HUP
ssh -F /dev/null -T -i "${UNDERTAB_NOEGLE:-$HOME/.ssh/none}" -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${UNDERTAB_KENDTE:-$HOME/.ssh/known_hosts}" -o ClearAllForwardings=yes \
  -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 "${UNDERTAB_PC:-nobody@127.0.0.1}" "$kald" <&0 &
barn=$!; echo "$barn" > "$mappe/pid"
[ -z "$slut" ] || kill "$barn" 2>/dev/null
# Et signal afbryder ventetiden, ikke ssh. Der ventes, til ssh er væk, for først da må låsen slippes.
wait "$barn"; kode=$?
while kill -0 "$barn" 2>/dev/null; do wait "$barn"; kode=$?; done
exit "$kode"
