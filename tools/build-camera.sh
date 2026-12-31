#!/usr/bin/env bash
# Optional regeneration. The website ships a checked, self-contained .wasm.
set -euo pipefail
cd "$(dirname "$0")/.."
project="$PWD"
export BLOOD_CACHE_DIR="$PWD/.studio/shore-cache"
export XDG_CACHE_HOME="$PWD/.studio/shore-xdg"
mkdir -p -m 700 "$BLOOD_CACHE_DIR" "$PWD/.studio/qa"
compiler="${BLOOD_BIN:-$project/.studio/bloodshot/.toolchain/blood-0.0.23-f3fc22cb0/bin/blood}"
linker="$project/.studio/opt/wasi-sdk-35.0-arm64-macos/bin/wasm-ld"
if [[ -x "$linker" ]]; then export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$linker}"; fi
cd tools/shore-camera
"$compiler" build shore --target wasm32-unknown-unknown --emit cdylib --opt z -o ../../.studio/qa/live.wasm
cd "$project"
node tools/check-water.mjs .studio/qa/live.wasm
install -m 644 .studio/qa/live.wasm public/media/shore.wasm
