#!/bin/sh
# Clanker-Code for Linux and macOS. Run sh install.sh from a downloaded copy,
# or pipe the published script to sh. See README.md for optional settings.
set -eu

REPO="${CLANKER_REPO:-${CCODE_REPO:-${ACODE_REPO:-Gyerchak/Clanker-Code}}}"
HOME_DIR="${CLANKER_HOME:-${CCODE_HOME:-${ACODE_HOME:-$HOME/.local/share/clanker}}}"
BIN_DIR="${CLANKER_BIN:-${CCODE_BIN:-${ACODE_BIN:-$HOME/.local/bin}}}"
HARNESS="${CLANKER_HARNESS:-${CCODE_HARNESS:-${ACODE_HARNESS:-none}}}"
ENGINE="${CLANKER_BROWSER:-${CCODE_BROWSER:-${ACODE_BROWSER:-auto}}}"

bold() { printf '%s\n' "$*"; }
warn() { printf '%s\n' "$*" >&2; }
fail() { warn "Clanker-Code setup failed. $*"; exit 1; }
case "$HARNESS" in none|codex|claude|opencode|dsh) ;; *) fail "CLANKER_HARNESS must be none, codex, claude, opencode or dsh." ;; esac
case "$ENGINE" in auto|none|chromium|firefox) ;; *) fail "CLANKER_BROWSER must be auto, none, chromium or firefox." ;; esac

bold "1/4  Checking Node.js and npm"
NODE=""
for candidate in "${CLANKER_NODE:-${CCODE_NODE:-${ACODE_NODE:-}}}" "$(command -v node || true)" "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin/node /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
  [ -f "$candidate" ] && [ -x "$candidate" ] || continue
  if "$candidate" -e 'const [m,n]=process.versions.node.split(".").map(Number);process.exit(m>26||m===26&&n>=4?0:1)' 2>/dev/null; then
    NODE="$candidate"
    break
  fi
done
[ -n "$NODE" ] || fail "Install Node.js 26.4 or newer with npm from https://nodejs.org/en/download and rerun setup."
PATH="$(dirname "$NODE"):$PATH"
export PATH
npm --version >/dev/null 2>&1 || fail "Install npm alongside Node.js and rerun setup."
bold "     Node $("$NODE" --version) · npm $(npm --version)"

# Resolve custom locations before entering the staging folder.
mkdir -p "$HOME_DIR" "$BIN_DIR"
HOME_DIR="$(cd "$HOME_DIR" && pwd -P)"
BIN_DIR="$(cd "$BIN_DIR" && pwd -P)"
app="$HOME_DIR/app"
if [ -L "$app" ] || { [ -e "$app" ] && ! "$NODE" -e 'process.exit(require(process.argv[1]).name==="clanker-code"?0:1)' "$app/package.json" 2>/dev/null; }; then
  fail "Another app occupies $app. Choose an empty CLANKER_HOME."
fi
commands="clanker clanker-connect clanker-web"
if [ "$(uname -s)" = Linux ]; then commands="$commands clanker-app clanker-window clanker-box clanker-game"; fi
for cmd in $commands; do
  target="$BIN_DIR/$cmd"
  if [ -e "$target" ] || [ -L "$target" ]; then
    [ -L "$target" ] && [ "$(readlink "$target")" = "$app/bin/$cmd" ] ||
      fail "$target belongs to another installation. Choose a separate CLANKER_BIN or move that command first."
  fi
done

# Use a unique staging area on the same filesystem as the installed app.
stage="$(mktemp -d "$HOME_DIR/.install.XXXXXXXX")"
cleanup() {
  if [ -d "$stage/previous" ] && [ ! -e "$app" ]; then
    mv "$stage/previous" "$app" || { warn "Previous version retained in $stage/previous"; return; }
  fi
  rm -rf "$stage"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
case "$0" in
  sh|bash|dash|zsh|-sh|-bash|*/sh|*/bash|*/dash|*/zsh) here="" ;;
  *) here="$(cd "$(dirname "$0")" 2>/dev/null && pwd -P || true)" ;;
esac
bold "2/4  Preparing Clanker-Code"
if [ -n "$here" ] && [ -f "$here/app/package.json" ]; then
  source_dir="$here/app"
else
  url="https://codeload.github.com/$REPO/tar.gz/refs/heads/main"
  if command -v curl >/dev/null 2>&1; then curl -fsSL --retry 2 "$url" -o "$stage/code.tar.gz"
  elif command -v wget >/dev/null 2>&1; then wget -qO "$stage/code.tar.gz" "$url"
  else fail "Install curl or wget, or run the installer from an extracted ZIP."; fi
  tar -xzf "$stage/code.tar.gz" -C "$stage"
  set -- "$stage"/*/app
  source_dir=$1
fi
[ -f "$source_dir/package-lock.json" ] || fail "The download is missing app/package-lock.json."
mkdir "$stage/new"
# Avoid copying another machine's node_modules or stale builds from a checkout.
for item in bin scripts src web phone native agents voice box-template test docs tools skills package.json package-lock.json LICENSE NOTICE OPENCODE-LICENSE README.md jsconfig.json; do
  if [ -e "$source_dir/$item" ]; then cp -R "$source_dir/$item" "$stage/new/"; fi
done
for cmd in $commands; do chmod +x "$stage/new/bin/$cmd"; done
chmod +x "$stage/new/box-template/box/scripts/clanker-box.sh" "$stage/new/box-template/box/scripts/tools/"*.sh
bold "3/4  Installing dependencies and verifying the build"
(
  cd "$stage/new"
  npm ci --include=dev --include=optional --no-audit --no-fund --loglevel=error || fail "Could not install dependencies. Check npm and your network, then retry."
  npm run build --silent || fail "The application did not build. Check the error above."
  test -s dist/index.js && test -s dist/web/app.js && test -s dist/live.json || fail "Missing application files."
  "$NODE" -e 'if (require("./dist/live.json").version !== require("./package.json").version) process.exit(1)'
  "$NODE" scripts/start.mjs --version
)
if [ -d "$app" ]; then mv "$app" "$stage/previous"; fi
mv "$stage/new" "$app"
for cmd in $commands; do
  [ -L "$BIN_DIR/$cmd" ] || ln -s "$app/bin/$cmd" "$BIN_DIR/$cmd"
done
bold "4/4  Configuring commands"
bold "     Installed $BIN_DIR/clanker"
case ":$PATH:" in
  *":$BIN_DIR:"*) START=clanker ;;
  *) START="\"$BIN_DIR/clanker\""; warn "For the short command, add this line to your shell profile and open a new terminal:"
     printf 'export PATH="%s:$PATH"\n' "$BIN_DIR" >&2 ;;
esac
have_chromium() { for b in chromium chromium-browser google-chrome-stable google-chrome brave brave-browser microsoft-edge-stable microsoft-edge vivaldi-stable vivaldi ungoogled-chromium; do command -v "$b" >/dev/null 2>&1 && return 0; done; [ -d "/Applications/Google Chrome.app" ] || [ -d "/Applications/Chromium.app" ] || [ -d "/Applications/Brave Browser.app" ] || [ -d "/Applications/Microsoft Edge.app" ] || [ -d "/Applications/Vivaldi.app" ]; }
have_firefox() { for b in firefox firefox-esr librewolf firefox-developer-edition floorp zen-browser; do command -v "$b" >/dev/null 2>&1 && return 0; done; [ -d "/Applications/Firefox.app" ] || [ -d "/Applications/LibreWolf.app" ]; }
if [ "$ENGINE" = auto ]; then
  if have_chromium; then ENGINE=chromium
  elif have_firefox; then ENGINE=firefox
  else ENGINE=none; warn "No supported browser found. You can still use clanker in the terminal."; fi
fi
if { [ "$ENGINE" = chromium ] && ! have_chromium; } || { [ "$ENGINE" = firefox ] && ! have_firefox; }; then
  warn "No matching browser found. Use clanker-web --no-window or install your chosen browser."
  ENGINE=none
fi
if [ "$ENGINE" != none ]; then
  CONF="${XDG_CONFIG_HOME:-$HOME/.config}/clanker-code"
  mkdir -p "$CONF"
  [ -f "$CONF/web.json" ] || printf '{ "engine": "%s" }\n' "$ENGINE" > "$CONF/web.json"
  if [ "$(uname)" = "Linux" ]; then
    # A launcher entry, so it starts like any app (menu, dock, search).
    APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
    mkdir -p "$APPS"
    cp "$HOME_DIR/app/web/icon.svg" "${XDG_DATA_HOME:-$HOME/.local/share}/icons/clanker-code.svg" 2>/dev/null || { mkdir -p "${XDG_DATA_HOME:-$HOME/.local/share}/icons"; cp "$HOME_DIR/app/web/icon.svg" "${XDG_DATA_HOME:-$HOME/.local/share}/icons/clanker-code.svg"; }
    cat > "$APPS/clanker-code-web.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Clanker-Code
Comment=Every coding agent in one app (Claude Code, opencode, DeepSeek Harness, Codex)
Exec="$BIN_DIR/clanker-web" %F
Icon=${XDG_DATA_HOME:-$HOME/.local/share}/icons/clanker-code.svg
Terminal=false
Categories=Development;
StartupWMClass=clanker-code
DESKTOP
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" >/dev/null 2>&1 || true
  elif [ "$(uname)" = "Darwin" ]; then
    # A small app bundle in ~/Applications that runs clanker-web.
    APP="$HOME/Applications/Clanker-Code.app/Contents/MacOS"
    mkdir -p "$APP"
    # Finder starts apps with a bare PATH: the app knows where node (e.g. Homebrew's) and clanker-web are.
    printf '#!/bin/sh\nexport CLANKER_NODE="%s"\nexport PATH="%s:/opt/homebrew/bin:/usr/local/bin:$PATH"\nexec "%s/clanker-web" "$HOME"\n' "$NODE" "$(dirname "$NODE")" "$BIN_DIR" > "$APP/Clanker-Code"
    chmod +x "$APP/Clanker-Code"
    printf '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleExecutable</key><string>Clanker-Code</string><key>CFBundleName</key><string>Clanker-Code</string><key>CFBundleIdentifier</key><string>dev.clanker-code.web</string></dict></plist>\n' > "$HOME/Applications/Clanker-Code.app/Contents/Info.plist"
  fi
  bold "Web app: clanker-web  (engine: $ENGINE; change it with clanker-web --engine chromium|firefox)"
fi

# Global npm installation is opt-in. Preserve working versions and never log in.
set --
case "$HARNESS" in
  codex)
    command -v codex >/dev/null 2>&1 || set -- "$@" @openai/codex
    command -v codex-acp >/dev/null 2>&1 || set -- "$@" @agentclientprotocol/codex-acp ;;
  claude) command -v claude >/dev/null 2>&1 || set -- @anthropic-ai/claude-code ;;
  opencode) command -v opencode >/dev/null 2>&1 || set -- opencode-ai ;;
  dsh) command -v dsh >/dev/null 2>&1 || set -- @deepseek-ai/dsh ;;
esac
if [ "$#" -gt 0 ]; then
  bold "Installing the requested harness with npm ($*)"
  npm install -g --registry=https://registry.npmjs.org/ --no-audit --no-fund "$@" || {
    warn "Clanker-Code is installed. The optional harness install failed. Retry with npm install -g $*"
    exit 1
  }
fi
bold "Check your installation with $START --doctor"
bold "Open a project folder and run $START"
case "$HARNESS" in
  codex) bold "Sign in with codex login, then select Codex in /models." ;;
  claude) bold "Sign in with claude auth login, then select Claude Code in /models." ;;
  opencode) bold "Sign in with opencode auth login, then select OpenCode in /models." ;;
  dsh) bold "Open /connect to set up DeepSeek, then select it in /models." ;;
  none) bold "Choose an agent in /models. Use /login or /connect to sign in." ;;
esac
