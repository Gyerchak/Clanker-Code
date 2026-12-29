# Sourced by the terminal and browser launchers. Keep each candidate intact
# when the runtime or the user's home directory contains spaces.
NODE=""
first_node=""
for candidate in "${CLANKER_NODE:-${CCODE_NODE:-${ACODE_NODE:-}}}" "$(command -v node 2>/dev/null || true)" "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin/node /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
  [ -f "$candidate" ] && [ -x "$candidate" ] || continue
  [ -n "$first_node" ] || first_node="$candidate"
  if "$candidate" -e 'const [m,n]=process.versions.node.split(".").map(Number);process.exit(m>26||m===26&&n>=4?0:1)' 2>/dev/null; then
    NODE="$candidate"
    break
  fi
done
if [ -z "$NODE" ]; then
  if [ "${1:-}" = --doctor ] && [ -n "$first_node" ]; then
    exec "$first_node" "$DIR/scripts/doctor.mjs"
  fi
  echo "Clanker-Code needs Node.js 26.4 or newer. Install it from https://nodejs.org/en/download or set CLANKER_NODE to a compatible executable." >&2
  exit 1
fi
PATH="$(dirname "$NODE"):$PATH"
export PATH
case "${1:-}" in
  --doctor) exec "$NODE" "$DIR/scripts/doctor.mjs" ;;
esac
