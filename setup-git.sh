#!/bin/bash
# Apple Silicon fallback when the Blood source archive endpoint is unavailable.
# Called by studio.sh after verifying the pinned Bloodshot checkout.
set -euo pipefail
cd "$(dirname "$0")/.studio"
[[ "$(uname -sm)" == "Darwin arm64" ]] || { echo "The Git fallback is for Apple Silicon." >&2; exit 1; }
ROOT="$PWD/bloodshot"
studio=99a90b43d3615a7c3502bd553970fe701d9d5d73
blood=f3fc22cb0beab5bef698feaf274a7d472deb61af
expected=f211878a859e2c230a952092a10b07979783afc18d68ab321f4ea927c3e34355
[[ "$(git -C "$ROOT" rev-parse HEAD)" == "$studio" && "$(cat "$ROOT/scripts/BLOOD_SHA")" == "$blood" ]]
dest="$ROOT/.toolchain/blood-0.0.23-f3fc22cb0"
if [[ -e "$dest" || -L "$dest" ]]; then
    [[ -x "$dest/bin/blood" && -s "$dest/bin/std-store/sysroot.k2" && "$(cat "$dest/.sha256")" == "$expected" ]] || {
        echo "Move the incomplete toolchain aside before trying the Git fallback." >&2
        exit 1
    }
    exit 0
fi
mkdir -p "$ROOT/.toolchain"
scratch=$(mktemp -d "$ROOT/.toolchain/git-stage.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
if [[ ! -e blood-arm64.tar.gz ]]; then
    curl -fSL --proto '=https' --tlsv1.2 -o "$scratch/compiler.tar.gz" \
        https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-macos-arm64.tar.gz
    printf '%s  %s\n' "$expected" "$scratch/compiler.tar.gz" | shasum -a 256 -c -
    mv "$scratch/compiler.tar.gz" blood-arm64.tar.gz
fi
printf '%s  blood-arm64.tar.gz\n' "$expected" | shasum -a 256 -c -
src="$PWD/blood-src"
if [[ ! -e "$src" ]]; then
    git init --quiet "$scratch/source"
    git -C "$scratch/source" fetch --depth=1 --no-tags https://github.com/anomalyco/blood.git "$blood"
    src="$scratch/source"
fi
# Extract only the pinned tree. Local edits in a source checkout stay out.
mkdir -p "$scratch/parts" "$scratch/ready/bin"
git -C "$src" archive "$blood" pkg | tar -xf - -C "$scratch/parts"
tar -xzf blood-arm64.tar.gz -C "$scratch/ready/bin"
chmod +x "$scratch/ready/bin/blood"
# Reuse the engine's package selection from the pinned Git object.
git -C "$ROOT" show "$studio:scripts/install-toolchain.sh" \
    | sed -n '/^TOP_DIRS=/,/^download() {/p' | sed '$d' > "$scratch/selector.sh"
source "$scratch/selector.sh"
stage_packages_from_src "$scratch/parts" "$scratch/ready/pkg"
has_packages "$scratch/ready"
[[ -x "$scratch/ready/bin/blood" && -s "$scratch/ready/bin/std-store/sysroot.k2" ]]
printf '%s\n' "$expected" > "$scratch/ready/.sha256"
mv "$scratch/ready" "$dest"
