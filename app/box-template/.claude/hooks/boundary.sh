#!/usr/bin/env bash
# boundary.sh — PreToolUse hook: an ccode-box may write ONLY inside itself and its scratch folder
# (/tmp/ccode-box/<escaped box path>, also in $ACODE_BOX_SCRATCH). Runs before ccode's auto-allow, so it
# holds even when "Allow everything" is on. Reads anywhere stay allowed.
input="$(cat)"
box="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
box="$(realpath -m -- "$box")"
scratch="/tmp/ccode-box/$(printf '%s' "$box" | sed 's/[^a-zA-Z0-9]/-/g')"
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
echo "ccode-box boundary: writes are allowed only inside $box and $scratch (blocked: $real)" >&2
exit 2
