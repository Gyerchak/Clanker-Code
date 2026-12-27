#!/usr/bin/env bash
# Publish only complete builds. An interrupted draft is recoverable; a
# published release and its tag are never replaced.
set -euo pipefail
out=${1:?expected asset directory}
tag=${2:?expected release tag}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ $(node -p 'require("./app/package.json").version') == "${tag#v}" ]]
test "$(git rev-parse "$tag^{commit}")" = "$(git rev-parse HEAD)"

assets=()
for arch in x64 arm64; do
  assets+=("clanker-code-windows-$arch.zip" "clanker-code-macos-$arch.tar.gz"
    "clanker-code-container-$arch.tar.gz" "clanker-code-linux-$arch".{tar.gz,deb,rpm,pkg.tar.zst})
done
(
  cd "$out"
  for filename in "${assets[@]}"; do
    if [[ ! -s "$filename" || -L "$filename" ]]; then echo "Missing file: $filename" >&2; exit 1; fi
  done
  sha256sum "${assets[@]}" > SHA256SUMS
  sha256sum --check SHA256SUMS
)
assets+=(SHA256SUMS)
notes=$(mktemp)
trap 'rm -f -- "$notes"' EXIT
{
  echo '[Installation commands for Linux, macOS and Windows](https://github.com/Gyerchak/Clanker-Code#install) · [Container guide](https://github.com/Gyerchak/Clanker-Code/blob/main/app/docs/container.md)'
  echo
  echo 'Choose x64 for Intel or AMD and arm64 for Apple silicon or ARM64. Portable downloads include the runtime. Extract the entire folder. Linux container archives include OpenCode. SHA256SUMS covers all 14 files.'
  echo
  awk -v tag="$tag" '/^## / { if (emit) exit; emit=($2==tag); next } emit {print}' CHANGELOG.md
} > "$notes"
if draft=$(gh release view "$tag" --json isDraft --jq .isDraft 2>/dev/null); then
  [[ $draft == true ]] || { echo "Release already published" >&2; exit 1; }
else
  gh release create "$tag" --draft --verify-tag --title "Clanker-Code $tag" --notes-file "$notes"
fi
gh release upload "$tag" "${assets[@]/#/$out/}" --clobber
test "$(gh release view "$tag" --json assets --jq '.assets | length')" -eq "${#assets[@]}"
gh release edit "$tag" --draft=false
