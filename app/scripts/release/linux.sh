#!/usr/bin/env bash
# Package the release staging directory, including its bundled Node runtime.
set -euo pipefail

if [[ $# != 4 || ! $2 =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ || ! $3 =~ ^(x64|arm64)$ ]]; then
  echo "Usage: $0 DIRECTORY VERSION {x64|arm64} OUTDIR" >&2
  exit 2
fi
stage=$(realpath -e -- "$1")
version=$2
arch=$3
out=$(realpath -m -- "$4")
if [[ $out/ == "$stage/"* ]]; then
  echo 'Put OUTDIR outside the staging directory.' >&2
  exit 2
fi

commands=(clanker clanker-web clanker-connect clanker-window clanker-box clanker-game)
if [[ -e $stage/bin/clanker-app ]]; then commands+=(clanker-app); fi
for file in runtime/node "${commands[@]/#/bin/}"; do
  if [[ ! -f $stage/$file || ! -x $stage/$file ]]; then
    echo "Missing staged executable: $file" >&2
    exit 1
  fi
done

# Pin the official nFPM release by host CPU. The target CPU is independent.
case $(uname -m) in
  x86_64) host=x86_64; digest=494554fc9105c0bcea5c5e8e6cb9b4ac155ff5b22f27501c9e9e8d8803ca1c15 ;;
  aarch64|arm64) host=arm64; digest=c8fbda66464c76d0dff238ac6edbca5d818c14b333a10611f7dd9a492b7cefde ;;
  *) echo 'Unsupported nFPM host CPU' >&2; exit 1 ;;
esac
mkdir -p -- "$out"
work=$(mktemp -d "$out/.nfpm.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
if [[ -n ${NFPM_ARCHIVE:-} ]]; then
  cp -- "$NFPM_ARCHIVE" "$work/tool.tar.gz"
else
  curl -fsSL --retry 3 "https://github.com/goreleaser/nfpm/releases/download/v2.49.2/nfpm_2.49.2_Linux_$host.tar.gz" -o "$work/tool.tar.gz"
fi
cd "$work"
echo "$digest  tool.tar.gz" | sha256sum --check
tar -xzf tool.tar.gz nfpm

# A tree preserves dotfiles, nested symlinks and executable modes.
# Normalize permissions on a private copy even when the stage came from mktemp.
cp -a --reflink=auto -- "$stage" payload
chmod -R u=rwX,go=rX payload
cat > nfpm.yaml <<YAML
name: clanker-code
version: "$version"
release: "1"
arch: ${arch/x64/amd64}
platform: linux
description: Clanker-Code terminal for coding agents and Studio workflows
maintainer: Gyerchak <Gyerchak@users.noreply.github.com>
homepage: https://github.com/Gyerchak/Clanker-Code
license: MIT
section: devel
archlinux:
  packager: Gyerchak
rpm:
  buildhost: localhost
overrides:
  deb:
    depends: [bash, "libc6 (>= 2.35)", libstdc++6, libatomic1]
    suggests: [libgtk-3-0, libvte-2.91-0, libsdl2-2.0-0, libvulkan1, libfreetype6, libfontconfig1, fonts-dejavu-core]
  rpm:
    depends: [bash, "glibc >= 2.35", libstdc++, libatomic]
    suggests: [gtk3, vte291, SDL2, vulkan-loader, freetype, fontconfig, dejavu-sans-fonts]
  archlinux:
    depends: [bash, "glibc>=2.35", libstdc++, libatomic]
    suggests: [gtk3, vte3, sdl2-compat, vulkan-icd-loader, freetype2, fontconfig, ttf-dejavu]
contents:
  - src: payload/
    dst: /opt/clanker-code
    type: tree
YAML
for command in "${commands[@]}"; do
  cat >> nfpm.yaml <<YAML
  - src: /opt/clanker-code/bin/$command
    dst: /usr/bin/$command
    type: symlink
YAML
done

base=clanker-code-linux-$arch
./nfpm package -p deb -t "$base.deb"
./nfpm package -p rpm -t "$base.rpm"
./nfpm package -p archlinux -t "$base.pkg.tar.zst"
mv -- "$base".{deb,rpm,pkg.tar.zst} "$out/"
