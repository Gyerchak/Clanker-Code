#!/usr/bin/env bash
set -euo pipefail
# clanker-box.sh — runs this clanker-box: Clanker-Code in this folder, with its own session state.
#
#   clanker-box.sh [run]        start clanker here, in this terminal (what the .desktop launcher runs)
#   clanker-box.sh run continue  take over from a running instance of this box
#   clanker-box.sh run [continue] -- <clanker args>   pass arguments to clanker (e.g. -- -r <session> -p "prompt")
#   clanker-box.sh doctor       check the setup
#   clanker-box.sh app          open this box in the native desktop client
#
# Everything the box needs lives in this folder; every path is recomputed on start, so the folder can
# be moved or renamed. Created by `clanker-box` (see ~/Clanker-Code/bin/clanker-box).

BOX_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
BOX_NAME="$(basename "$BOX_DIR")"
ESCAPED="$(printf '%s' "$BOX_DIR" | sed 's/[^a-zA-Z0-9]/-/g')"
SESSIONS_DIR="$BOX_DIR/sessions"      # Clanker-Code state and per-harness sessions
CFG_DIR="$BOX_DIR/cfg"                # the box's own clanker settings, used only when cfg/own-settings exists
OWN_MARKER="$CFG_DIR/own-settings"    # created/removed by clanker: Settings → "Box: own settings"
SCRATCH_DIR="/tmp/clanker-box/$ESCAPED"   # the box's scratch space (writes allowed here too)
LOCKFILE="${TMPDIR:-/tmp}/clanker-box$ESCAPED.lock"
ORIG_XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-}"
main_config="${CLANKER_MAIN_CONFIG:-${CCODE_MAIN_CONFIG:-${ACODE_MAIN_CONFIG:-}}}"
if [ -n "$main_config" ]; then
  ORIG_XDG_CONFIG_HOME="$(dirname "$(dirname "$main_config")")"
fi
# Retain a working path for already-open windows after the v6 rename.
moved_over() {
  local root=$1 previous
  [ -e "$root/clanker-code" ] && return 0
  for previous in agent-code open-claude-code opencode-claude; do
    [ -d "$root/$previous" ] && [ ! -L "$root/$previous" ] || continue
    mv -T -- "$root/$previous" "$root/clanker-code" || return 1
    ln -s clanker-code "$root/$previous"
    return 0
  done
  return 0
}
moved_over "${XDG_CONFIG_HOME:-$HOME/.config}"
moved_over "${XDG_STATE_HOME:-$HOME/.local/state}"
moved_over "$CFG_DIR"
moved_over "$SESSIONS_DIR/state"
main_config="${main_config:-${ORIG_XDG_CONFIG_HOME:-$HOME/.config}/clanker-code/config.json}"
LAUNCH_LOG="$SESSIONS_DIR/state/launcher.log"

log() { mkdir -p "$(dirname "$LAUNCH_LOG")"; printf '[%s] %s\n' "$(date '+%F %T')" "$*" >> "$LAUNCH_LOG" 2>/dev/null || true; }

# Opened from the .desktop launcher the window would vanish on an error: keep it open and say why.
on_exit() {
  local status=$?
  [ -n "${LOCK_TAKEN:-}" ] && rm -f "$LOCKFILE"
  log "exit $status"
  if [ "$status" -ne 0 ] && { : </dev/tty; } 2>/dev/null; then
    echo
    echo "clanker-box stopped (exit $status). Details: $LAUNCH_LOG"
    read -r -p "Press Enter to close…" _ </dev/tty || true
  fi
}
trap on_exit EXIT
trap 'log "error at line $LINENO: $BASH_COMMAND"' ERR

clanker_bin=""
for c in "$BOX_DIR/box/bin/clanker" "$(command -v clanker 2>/dev/null || true)" "$HOME/.local/bin/clanker" "$HOME/Clanker-Code/bin/clanker"; do
  [ -n "$c" ] && [ -x "$c" ] && { clanker_bin="$c"; break; }
done

prepare_env() {
  mkdir -p "$SESSIONS_DIR/state" "$CFG_DIR"
  mkdir -p -m 700 "$SCRATCH_DIR"
}

set_box_paths() {
  unset CLANKER_BOX_ID CCODE_BOX_ID ACODE_BOX_ID
  local candidate
  if [ -f "$BOX_DIR/box/id" ] && [ ! -L "$BOX_DIR/box/id" ]; then
    read -r candidate < "$BOX_DIR/box/id" || true
    if [[ "${candidate:-}" =~ ^[0-9a-f]{32}$ ]]; then
      export CLANKER_BOX_ID="$candidate" ACODE_BOX_ID="$candidate"
      SCRATCH_DIR="${TMPDIR:-/tmp}/clanker-box/$candidate"
      LOCKFILE="$SESSIONS_DIR/state/launcher-$candidate.lock"
    fi
  fi
}

doctor() {
  set_box_paths
  echo "clanker-box — $BOX_DIR"
  [ -n "$clanker_bin" ] && echo "  ✓ clanker: $clanker_bin" || { echo "  ✗ clanker not found (~/Clanker-Code/bin/clanker)"; exit 1; }
  command -v node >/dev/null 2>&1 && echo "  ✓ node $(node --version)" || echo "  ✗ node missing (clanker needs Node ≥ 26)"
  local instructions=AGENTS.md
  if [ ! -f "$BOX_DIR/AGENTS.md" ] && [ -f "$BOX_DIR/CLAUDE.md" ]; then instructions=CLAUDE.md; fi
  for f in "$instructions" memory/MEMORY.md; do
    [ -f "$BOX_DIR/$f" ] && echo "  ✓ $f" || echo "  ✗ $f missing"
  done
  for d in knowladge memory Projekt work; do
    [ -d "$BOX_DIR/$d" ] && echo "  ✓ $d/ ($(find "$BOX_DIR/$d" -type f 2>/dev/null | wc -l) files)" || echo "  ✗ $d/ missing"
  done
  echo "  · harness sessions: $SESSIONS_DIR/harnesses (DeepSeek Harness, OpenCode, Codex)"
  if [ -e "$SESSIONS_DIR/claude" ]; then echo "  · Claude sessions: $SESSIONS_DIR/claude"; fi
  if [ -f "$OWN_MARKER" ]; then echo "  · settings:        own ($CFG_DIR/clanker-code/config.json)"; else echo "  · settings:        clanker's ($main_config)"; fi
  echo "  · scratch:         $SCRATCH_DIR"
  echo "Health check done."
}

MODE="${1:-run}"
ARG2="${2:-}"
# Everything after "--" goes to clanker.
clanker_args=()
for ((i = 1; i <= $#; i++)); do
  if [ "${!i}" = "--" ]; then clanker_args=("${@:i+1}"); break; fi
done
[ "$ARG2" = "--" ] && ARG2=""

case "$MODE" in
  doctor) doctor; exit 0 ;;
  run|launch|web|app) ;;
  *) echo "usage: clanker-box.sh [run [continue] | app | web | doctor]" >&2; exit 2 ;;
esac

if [ -z "$clanker_bin" ]; then
  echo "clanker not found — expected ~/Clanker-Code/bin/clanker (or box/bin/clanker)." >&2
  exit 1
fi

# Inherited launches (for example opening another box from /box) keep the
# same machine-wide registry even when their parent has isolated XDG state.
export CLANKER_SHARED_STATE="${CLANKER_SHARED_STATE:-${CCODE_SHARED_STATE:-${ACODE_SHARED_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/clanker-code}}}"
export ACODE_SHARED_STATE="$CLANKER_SHARED_STATE"
resolved_bin="$(python3 -I -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$clanker_bin" 2>/dev/null || printf '%s' "$clanker_bin")"
creator="$(dirname "$resolved_bin")/clanker-box"
if [ -x "$creator" ]; then
  "$creator" --desktop "$BOX_DIR" >/dev/null 2>&1 || log "could not refresh the box registry and desktop launcher"
fi
set_box_paths
mkdir -p "$SESSIONS_DIR/state"

# Let the PTY child run this script in regular mode and own the lock and restart loop.
if [ "$MODE" = app ]; then
  exec "$(dirname "$clanker_bin")/clanker-app" --box "$BOX_DIR" "${clanker_args[@]}"
fi

# Several windows per box work like a browser's: a second start opens a new window with a new tab (Clanker-Code
# shares the tabs between them, apart from the main Clanker-Code's). `run continue` still takes over the first one.
if [ -f "$LOCKFILE" ]; then
  LOCK_PID="$(cat "$LOCKFILE" 2>/dev/null || true)"
  if [ -n "$LOCK_PID" ] && kill -0 "$LOCK_PID" 2>/dev/null && [ "$LOCK_PID" != "$$" ]; then
    if [ "$ARG2" = "continue" ]; then
      kill "$LOCK_PID" 2>/dev/null || true
      sleep 1
      rm -f "$LOCKFILE"
    else
      log "another window of $BOX_NAME is open (PID $LOCK_PID): opening a second one"
    fi
  else
    rm -f "$LOCKFILE"
  fi
fi
[ -f "$LOCKFILE" ] || { echo $$ > "$LOCKFILE"; LOCK_TAKEN=1; }
log "start (clanker: $clanker_bin)"

prepare_env

# Settings: clanker's own by default; the box's copy when "Box: own settings" is on (checked on every start).
use_settings() {
  if [ -f "$OWN_MARKER" ]; then
    mkdir -p "$CFG_DIR/clanker-code"
    local cfg="$CFG_DIR/clanker-code/config.json"
    # First time: the box's defaults (box/settings.json) plus clanker's providers.
    [ -f "$cfg" ] || python3 -I - "$BOX_DIR/box/settings.json" "$main_config" "$cfg" <<'PY' || log "could not create own settings"
import json, sys
defaults_file, main_file, out = sys.argv[1:]
def read(path):
    try:
        return json.load(open(path))
    except Exception:
        return None
main = read(main_file) or {}
settings = read(defaults_file)
if settings is None:
    settings = {k: v for k, v in main.items() if not k.startswith("session") and k not in ("tabs", "promptHistory", "recentModels", "stash", "codeModeSessions", "harnessTitles")}
if "model" in main:
    settings.setdefault("model", main["model"])
for key in ("providers", "providersImported", "mcpImported"):
    if key in main:
        settings[key] = main[key]
json.dump(settings, open(out, "w"), indent=2)
PY
    export XDG_CONFIG_HOME="$CFG_DIR"
    log "settings: own ($cfg)"
  else
    if [ -n "$ORIG_XDG_CONFIG_HOME" ]; then export XDG_CONFIG_HOME="$ORIG_XDG_CONFIG_HOME"; else unset XDG_CONFIG_HOME; fi
    log "settings: clanker ($main_config)"
  fi
}

export XDG_STATE_HOME="$SESSIONS_DIR/state"
export CLANKER_BOX_DIR="$BOX_DIR"
export CLANKER_STUDIO="$(dirname "$resolved_bin")/../tools/studio.mjs"
export CLANKER_BOX_SCRATCH="$SCRATCH_DIR"
export CLANKER_MAIN_CONFIG="$main_config"
# A box can carry its own older launcher in box/bin.
export ACODE_BOX_DIR="$CLANKER_BOX_DIR" ACODE_STUDIO="$CLANKER_STUDIO"
export ACODE_BOX_SCRATCH="$CLANKER_BOX_SCRATCH" ACODE_MAIN_CONFIG="$CLANKER_MAIN_CONFIG"

cd "$BOX_DIR"
# The box in the web app (clanker-web): the same box settings, sessions and memory, in a browser window.
if [ "$MODE" = web ]; then
  use_settings
  exec "$(dirname "$clanker_bin")/clanker-web" "$BOX_DIR" --user main "${clanker_args[@]}"
fi
printf '\033]0;%s\007\033]2;%s\007' "$BOX_NAME" "$BOX_NAME"

# plain clanker reopens the box's last tabs (else the most recent session); exit code 75 = restart
# (clanker asks for it after switching the box's settings).
while :; do
  use_settings
  set +e
  trap - ERR   # clanker's own exit codes are not launcher errors
  if { : </dev/tty; } 2>/dev/null; then
    "$clanker_bin" "${clanker_args[@]}" "$BOX_DIR" </dev/tty
  else
    "$clanker_bin" "${clanker_args[@]}" "$BOX_DIR"
  fi
  status=$?
  set -e
  trap 'log "error at line $LINENO: $BASH_COMMAND"' ERR
  # A restart reopens the box normally (the passed arguments were for the first start only).
  [ "$status" -eq 75 ] && { log "restart"; clanker_args=(); continue; }
  exit "$status"
done
