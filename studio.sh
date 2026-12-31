#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export KRONOS_ROOT="$PWD"
export BLOOD_CACHE_DIR="$PWD/.studio/cache"
export BLOODSHOT_OIDN_PREFIX="$PWD/.studio/opt"
export BLOODSHOT_OIDN_LIB="$BLOODSHOT_OIDN_PREFIX/oidn/lib/libOpenImageDenoise.dylib"
export CLANG_MODULE_CACHE_PATH="$PWD/.studio/modules"
export XDG_CACHE_HOME="$PWD/.studio/xdg"
mkdir -p -m 700 "$BLOOD_CACHE_DIR"
# The engine, native compiler, renderer, and caches stay local to this project.
engine="$PWD/.studio/bloodshot"
revision=99a90b43d3615a7c3502bd553970fe701d9d5d73
if [[ ( "${1:-}" == setup || "${1:-}" == setup-git ) && ! -d "$engine/.git" ]]; then
    if [[ -e "$engine" ]]; then
        echo "A different directory already exists at $engine" >&2
        exit 1
    fi
    staging=$(mktemp -d "$PWD/.studio/engine.XXXXXXXX")
    git init --quiet "$staging"
    git -C "$staging" remote add origin https://github.com/anomalyco/bloodshot.git
    git -C "$staging" fetch --depth=1 origin "$revision"
    git -C "$staging" checkout --detach "$revision"
    mv "$staging" "$engine"
fi
if [[ ! -x "$engine/scripts/bloodshot" ]]; then
    echo 'Run bash studio.sh setup here first.' >&2
    exit 1
fi
cd "$engine"
if [[ "$(git rev-parse HEAD)" != "$revision" ]]; then
    echo "Expected Bloodshot $revision. Check the engine checkout in .studio." >&2
    exit 1
fi
case "${1:-help}" in
  setup-git)
    bash "$KRONOS_ROOT/setup-git.sh"
    exec ./scripts/bloodshot setup ;;
  setup) exec ./scripts/bloodshot setup ;;
  check)
    # macOS adds a binary SCHILY provenance value to pax headers. Request
    # the equivalent textual libarchive representation for the farm fixtures.
    if [[ "$(uname -s)" == Darwin ]]; then
        export TAR_WRITER_OPTIONS="${TAR_WRITER_OPTIONS:-xattrheader=LIBARCHIVE}"
    fi
    exec ./scripts/bloodshot "$@" ;;
  engine) shift; exec ./scripts/bloodshot "$@" ;;
  sync-film|build|verify)
    mkdir -p src/examples/flagship/kronos
    cp "$KRONOS_ROOT"/film/*.blood src/examples/flagship/kronos/
    if [ "$1" = sync-film ]; then exit 0; fi
    exec ./scripts/bloodshot "$1" kronos ;;
  object)
    ./target/kronos --export-glb target/afterlight-static.glb --at f0 --no-audio
    ./target/kronos --kinetic
    mkdir -p "$KRONOS_ROOT/masters"
    cp target/afterlight-kinetic.glb "$KRONOS_ROOT/masters/KRONOS - Mechanism.glb" ;;
  run)
    shift
    if [[ ! -x ./target/kronos ]]; then
        echo 'Build the film first with bash studio.sh verify.' >&2
        exit 1
    fi
    exec ./target/kronos "$@" ;;
  *) exec ./scripts/bloodshot "$@" ;;
esac
