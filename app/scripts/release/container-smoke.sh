#!/bin/sh
# Exercise the release entry point, bundled harness CLI and writable mounts offline.
set -eu
image=${1:?Usage: container-smoke.sh IMAGE}
run_image() {
    docker run --rm --network none "$@"
}
run_image "$image" --version
run_image "$image" --doctor
# Doctor checks file presence. Load the renderer too, without opening a session.
run_image -w /opt/clanker-code --entrypoint node "$image" \
    --experimental-ffi --no-warnings --input-type=module -e '
    import { dlopen } from "node:ffi"
    const { default: library } = await import("@opentui/core-linux-" + process.arch)
    const { lib } = dlopen(library)
    lib.getSymbol("ot_context_abi_version")
    lib.close()
'
run_image --entrypoint sh "$image" -ec '
    test "$(id -u)" -ne 0
    test "$PWD" = /workspace
    test -s /opt/clanker-code/OPENCODE-LICENSE
    test -x /opt/clanker-code/bin/clanker-game
    node --version
    opencode --version
    opencode acp --help >/dev/null 2>&1
'
scratch=$(mktemp -d)
trap 'rm -r -- "$scratch"' EXIT
mkdir "$scratch/project" "$scratch/home"
run_image --user "$(id -u):$(id -g)" --entrypoint sh \
    --mount "type=bind,source=$scratch/project,target=/workspace" \
    --mount "type=bind,source=$scratch/home,target=/home/agent" \
    "$image" -ec 'echo project > check; echo settings > "$HOME/check"'
test "$(cat "$scratch/project/check")" = project
test "$(cat "$scratch/home/check")" = settings

# Exercise full app startup. Hide the harness and keep the one-time URL private.
run_image --init --tmpfs /usr/local/bin:ro --entrypoint sh "$image" -ec '
    clanker-web --no-window --port 39876 > /tmp/launch.log &
    pid=$!
    for attempt in $(seq 1 120); do
        if grep -q "^Clanker-Code web:" /tmp/launch.log; then
            curl -fsS http://127.0.0.1:39876/ -o /tmp/page.html
            grep -q "Clanker-Code" /tmp/page.html
            kill -TERM "$pid"
            wait "$pid"
            exit 0
        fi
        kill -0 "$pid" || break
        sleep 0.25
    done
    echo "Headless startup failed" >&2
    exit 1
'
