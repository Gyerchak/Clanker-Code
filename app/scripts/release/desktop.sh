#!/usr/bin/env bash
# Build the GTK launcher against Ubuntu 22.04 without changing the host's
# installed packages. Use the runner's compiler and a temporary header tree.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/debs" "$tmp/sysroot" dist
docker run --rm -v "$tmp/debs:/debs" ubuntu:22.04 bash -ec '
  apt-get -qq update
  apt-get -qy --download-only --no-install-recommends install libgtk-3-dev libvte-2.91-dev >/dev/null
  cp /var/cache/apt/archives/*.deb /debs/
'
for file in "$tmp"/debs/*.deb; do
  case "${file##*/}" in
    *-dev_*|libvte-2.91-0_*|libgtk-3-0_*|libglib2.0-0_*|libpango-1.0-0_*|libgdk-pixbuf-2.0-0_*|libcairo2_*|libatk1.0-0_*)
      dpkg-deb -x "$file" "$tmp/sysroot" ;;
  esac
done
# Only headers and the libraries linked directly by the app are required.
usr="$tmp/sysroot/usr"
lib="$usr/lib/$("${CXX:-g++-12}" -print-multiarch)"
"${CXX:-g++-12}" -std=c++23 -O2 native/desktop.cpp -o dist/clanker-app \
  -I"$usr/include/gtk-3.0" -I"$usr/include/vte-2.91" -I"$usr/include/glib-2.0" -I"$lib/glib-2.0/include" \
  -I"$usr/include/pango-1.0" -I"$usr/include/harfbuzz" -I"$usr/include/cairo" \
  -I"$usr/include/gdk-pixbuf-2.0" -I"$usr/include/atk-1.0" -I"$usr/include" \
  -L"$lib" -Wl,--allow-shlib-undefined -lvte-2.91 -lgtk-3 -lgdk-3 -lgio-2.0 -lgobject-2.0 -lglib-2.0 -lpango-1.0
