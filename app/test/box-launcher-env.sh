#!/usr/bin/env bash
# Run with bash test/box-launcher-env.sh. Only fake programs are started by the box launcher.
set -euo pipefail

source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT

export HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/config" XDG_STATE_HOME="$scratch/state"
export XDG_DATA_HOME="$scratch/data" XDG_CACHE_HOME="$scratch/cache" XDG_RUNTIME_DIR="$scratch/runtime"
export TMPDIR="$scratch/tmp"
box="$scratch/Test Box"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME" \
  "$XDG_RUNTIME_DIR" "$TMPDIR" \
  "$box/box/bin" "$box/box/scripts"
cd "$scratch"

id=0123456789abcdef0123456789abcdef
printf '%s\n' "$id" > "$box/box/id"
cp "$source_dir/box-template/box/scripts/clanker-box.sh" "$box/box/scripts/"
cat > "$box/box/bin/clanker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
for key in ACODE_MAIN_CONFIG ACODE_SHARED_STATE ACODE_BOX_ID ACODE_BOX_DIR ACODE_BOX_SCRATCH ACODE_STUDIO; do
  if printenv "$key" >/dev/null; then
    echo "child received $key" >&2
    exit 1
  fi
done
[[ "$CLANKER_MAIN_CONFIG" == "$EXPECTED_CONFIG" ]]
[[ "$CLANKER_SHARED_STATE" == "$EXPECTED_SHARED" ]]
[[ "$CLANKER_BOX_ID" == "$EXPECTED_ID" ]]
if [[ "${0##*/}" != clanker-app ]]; then
  [[ "$CLANKER_BOX_DIR" == "$EXPECTED_BOX" ]]
  [[ "$CLANKER_BOX_SCRATCH" == "$TMPDIR/clanker-box/$EXPECTED_ID" ]]
  [[ "$CLANKER_STUDIO" == "$EXPECTED_BOX/box/bin/../tools/studio.mjs" ]]
  [[ "$PWD" == "$EXPECTED_BOX" ]]
fi
MOCK
chmod +x "$box/box/bin/clanker"
ln -s clanker "$box/box/bin/clanker-web"
ln -s clanker "$box/box/bin/clanker-app"

export EXPECTED_CONFIG="$scratch/legacy-config/clanker-code/config.json"
export EXPECTED_SHARED="$scratch/legacy-state" EXPECTED_ID="$id" EXPECTED_BOX="$box"
unset CLANKER_MAIN_CONFIG CLANKER_SHARED_STATE CCODE_MAIN_CONFIG CCODE_SHARED_STATE
export ACODE_MAIN_CONFIG="$EXPECTED_CONFIG" ACODE_SHARED_STATE="$EXPECTED_SHARED"
export ACODE_BOX_ID=stale ACODE_BOX_DIR=stale ACODE_BOX_SCRATCH=stale ACODE_STUDIO=stale
for mode in run web app; do
  bash "$box/box/scripts/clanker-box.sh" "$mode"
done

export CLANKER_MAIN_CONFIG="$XDG_CONFIG_HOME/clanker-code/config.json"
export CLANKER_SHARED_STATE="$XDG_STATE_HOME/clanker-code"
export EXPECTED_CONFIG="$CLANKER_MAIN_CONFIG" EXPECTED_SHARED="$CLANKER_SHARED_STATE"
bash "$box/box/scripts/clanker-box.sh" run

printf 'Box launcher environment checks passed\n'
