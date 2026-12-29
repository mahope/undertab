#!/bin/bash
# Starter det installerede Undertab på pc’en for agenten helper, gennem den ssh-adgang, der er i forvejen, og som the user. Ændrer intet på pc’en. Én forbindelse ad gangen. Sluk: stop.sh. Tænd igen: fjern filen STOP.
set -euo pipefail
mappe="${UNDERTAB_FAR:-$HOME/.config/undertab-far}"
[ -d "$mappe" ] || { echo "Undertab er ikke sat op her." >&2; exit 4; }
# Låsen følger med ssh og slippes, når den slutter, også hvis den bliver dræbt.
exec 9> "$mappe/laas"; flock -n 9 || { echo "Undertab er i brug her i forvejen." >&2; exit 5; }
# Efter låsen, så stop.sh kan være sikker på, at ingen er på vej.
[ ! -e "$mappe/STOP" ] || { echo "Undertab er slukket her (filen STOP findes)." >&2; exit 3; }
echo $$ > "$mappe/pid"
exec ssh -F /dev/null -T -i "${UNDERTAB_NOEGLE:-$HOME/.ssh/none}" -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${UNDERTAB_KENDTE:-$HOME/.ssh/known_hosts}" -o ClearAllForwardings=yes \
  -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 \
  "${UNDERTAB_PC:-nobody@127.0.0.1}" "\"%LOCALAPPDATA%\\Undertab\\undertab-windows\\undertab.exe\" --agent helper mcp"
