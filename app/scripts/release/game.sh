#!/usr/bin/env bash
# Build against the Linux release baseline without installing host packages.
set -euo pipefail

mode=${1:-}
scratch=${2:-}
if [[ -z $scratch || ( $mode = build && $# != 2 ) || ( $mode = check && $# != 3 ) || ( $mode != build && $mode != check ) ]]; then
  echo "Usage: $0 build NEW_SYSROOT_DIRECTORY | check SYSROOT_DIRECTORY PACKAGED_BINARY" >&2
  exit 2
fi

if [[ $mode == check ]]; then
  binary=$(realpath -e -- "$3")
  scratch=$(realpath -e -- "$scratch")
  multiarch=$(cat -- "$scratch/multiarch")
  lib="$scratch/sysroot/usr/lib/$multiarch"
  libs="$lib:$scratch/sysroot/lib/$multiarch:$lib/pulseaudio"
  test -x "$binary"
  home=$(mktemp -d "$scratch/check.XXXXXXXX")
  trap 'rm -rf -- "$home"' EXIT
  cd "$home"
  # Exercise the actual staged binary without a display socket, GPU or Vulkan driver.
  env -i HOME="$home" XDG_RUNTIME_DIR="$home" PATH=/usr/bin:/bin LD_LIBRARY_PATH="$libs" \
    timeout 30 "$binary" --self-test
  exit
fi

compiler=${CXX:-g++-12}
case $("$compiler" -dumpmachine) in
  x86_64-*) multiarch=x86_64-linux-gnu; architecture=amd64 ;;
  aarch64-*) multiarch=aarch64-linux-gnu; architecture=arm64 ;;
  *) echo "Unsupported Linux game compiler target." >&2; exit 1 ;;
esac
mkdir -- "$scratch"
scratch=$(realpath -e -- "$scratch")
mkdir "$scratch/debs" "$scratch/sysroot"
printf '%s\n' "$multiarch" > "$scratch/multiarch"

docker run --rm --platform "linux/$architecture" -v "$scratch/debs:/debs" ubuntu:22.04 bash -ec '
   apt-get -qq update
   apt-get -qy --download-only --no-install-recommends install \
     libsdl2-dev libvulkan-dev glslang-tools libfreetype6-dev libfontconfig1-dev >/dev/null
   cp /var/cache/apt/archives/*.deb /debs/
'
for file in "$scratch/debs/"*.deb; do
  case "${file##*/}" in
    libc6_*|libc6-dev_*|libc-bin_*|libc-dev-bin_*|linux-libc-dev_*|libgcc-s1_*|libstdc++6_*) ;;
    *) dpkg-deb -x "$file" "$scratch/sysroot" ;;
  esac
done

usr="$scratch/sysroot/usr"
lib="$usr/lib/$multiarch"
export PKG_CONFIG_SYSROOT_DIR="$scratch/sysroot"
export PKG_CONFIG_LIBDIR="$lib/pkgconfig:$usr/share/pkgconfig"
export PKG_CONFIG_PATH=
export PKG_CONFIG_ALLOW_SYSTEM_CFLAGS=1 PKG_CONFIG_ALLOW_SYSTEM_LIBS=1
pkg_config=${PKG_CONFIG:-pkg-config}
modules=(sdl2 vulkan freetype2 fontconfig)
"$pkg_config" --atleast-version=2.0.20 sdl2

# Only the extracted shader compiler should use the sysroot's runtime libs.
cat > "$scratch/glslang" <<'SH'
#!/bin/sh
set -eu
root=$(dirname -- "$0")
multiarch=$(cat -- "$root/multiarch")
export LD_LIBRARY_PATH="$root/sysroot/usr/lib/$multiarch:$root/sysroot/lib/$multiarch"
exec "$root/sysroot/usr/bin/glslangValidator" "$@"
SH
chmod +x "$scratch/glslang"

make -f native/Makefile game CXX="$compiler" PKG_CONFIG="$pkg_config" \
  GLSLANG_VALIDATOR="$scratch/glslang" \
  GAME_CFLAGS="$("$pkg_config" --cflags "${modules[@]}") -I$usr/include -I$usr/include/$multiarch" \
  GAME_LIBS="$("$pkg_config" --libs "${modules[@]}") -Wl,-rpath-link,$lib:$lib/pulseaudio:$scratch/sysroot/lib/$multiarch"
