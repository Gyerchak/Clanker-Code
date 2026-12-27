#!/usr/bin/env bash
# x64 integration test. First run needs official images and distro repositories.
# Provide NFPM_ARCHIVE so both builds reuse the same pinned nFPM tarball.
set -euo pipefail
: "${NFPM_ARCHIVE:?Set NFPM_ARCHIVE to the official nFPM archive}"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
stage=$work/fixture
mkdir -p "$stage"/{bin,runtime,node_modules/.bin}
chmod 700 "$stage"
printf '#!/bin/sh\necho fixture\n' > "$stage/runtime/node"
chmod 755 "$stage/runtime/node"
for name in clanker clanker-connect clanker-web clanker-window clanker-box clanker-game; do
  cp "$stage/runtime/node" "$stage/bin/$name"
done
ln -s ../../bin/clanker "$stage/node_modules/.bin/test"
package=$(dirname "$0")/linux.sh
"$package" "$stage" 1.2.3 arm64 "$work/out"
cp "$stage/runtime/node" "$stage/bin/clanker-app"
"$package" "$stage" 1.2.3 x64 "$work/out"

# Inspect the cross-built metadata, then install and remove the native fixture.
smoke() {
  docker run --pull=never --rm --network=none -v "$work/out:/packages:ro" \
    "$1" sh -ec '
      cd /packages
      case "$1" in
        deb)
          test "$(dpkg-deb -f *arm64.deb Architecture)" = arm64
          dpkg -i *x64.deb ;;
        rpm)
          test "$(rpm -qp --qf "%{ARCH}" *arm64.rpm)" = aarch64
          rpm -i *x64.rpm ;;
        arch)
          pacman -Qip *arm64.pkg.tar.zst | grep -q aarch64
          pacman -U --noconfirm *x64.pkg.tar.zst ;;
      esac
      for name in clanker clanker-app clanker-web clanker-connect clanker-window clanker-box clanker-game; do
        test "$(readlink -f "/usr/bin/$name")" = "/opt/clanker-code/bin/$name"
        test "$("/usr/bin/$name")" = fixture
      done
      test -x /opt/clanker-code/runtime/node
      test -x /opt/clanker-code/node_modules/.bin/test
      case "$1" in
        deb) dpkg -r clanker-code ;;
        rpm) rpm -e clanker-code ;;
        arch) pacman -R --noconfirm clanker-code ;;
      esac
      test ! -L /usr/bin/clanker
      test ! -L /usr/bin/clanker-game
      test ! -e /opt/clanker-code
    ' sh "$2"
}
# Cache base images with Node runtime dependencies for offline installation tests.
debian=$(docker build -q - <<EOF
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*
EOF
)
fedora=$(docker build -q - <<EOF
FROM fedora:43
RUN dnf install -y libatomic && dnf clean all
EOF
)
docker image inspect archlinux:base >/dev/null 2>&1 || docker pull archlinux:base
smoke "$debian" deb
smoke "$fedora" rpm
smoke archlinux:base arch
