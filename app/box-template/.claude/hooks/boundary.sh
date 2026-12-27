#!/usr/bin/env bash
# A Clanker-Box can write inside this box or its private scratch directory.
# Compute the path from the registered ID, as the launcher does. Older
# boxes without an ID still use the escaped absolute path.
input="$(cat)"
box="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
box="$(realpath -m -- "$box")"
scratch="/tmp/clanker-box/$(printf '%s' "$box" | sed 's/[^a-zA-Z0-9]/-/g')"
if [ -f "$box/box/id" ] && [ ! -L "$box/box/id" ]; then
  read -r candidate < "$box/box/id" || true
  if [[ "${candidate:-}" =~ ^[0-9a-f]{32}$ ]]; then
    tmp="$(realpath -m -- "${TMPDIR:-/tmp}")" || exit 2
    scratch="$tmp/clanker-box/$candidate"
  fi
fi
path="$(printf '%s' "$input" | python3 -I -c '
import json, sys
i = json.load(sys.stdin).get("tool_input", {})
print(i.get("file_path") or i.get("notebook_path") or "")')"
[ -z "$path" ] && exit 0
case "$path" in /*) ;; *) path="$box/$path" ;; esac
real="$(realpath -m -- "$path")"
case "$real" in
  "$box"|"$box"/*|"$scratch"|"$scratch"/*) exit 0 ;;
esac
echo "clanker-box boundary: writes are allowed only inside $box and $scratch (blocked: $real)" >&2
exit 2
