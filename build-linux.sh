#!/usr/bin/env bash
# Builds Moongazer for Linux. Produces target/release/moongazer.
set -euo pipefail
cd "$(dirname "$0")"

# The frontend imports tables generated from the pinned game data; they are
# not checked in upstream. Regenerate them so a rebuilt binary matches the
# source tree rather than whatever an earlier checkout left behind.
cargo xtask gen-data

# Auto sync reads the capture pack, which is generated rather than checked in.
# A fresh checkout has none, so build it once; later builds reuse it.
if [ ! -f apps/desktop/src-tauri/capture-pack/pack.json ]; then
  cargo xtask pack
fi

if [ -x apps/desktop/node_modules/.bin/vite ]; then
  (cd apps/desktop && ./node_modules/.bin/vite build)
else
  pnpm --dir apps/desktop build
fi

# Tauri's CLI enables custom-protocol for release builds. Plain cargo needs it
# explicitly, otherwise the binary keeps loading devUrl (localhost:5173).
cargo build --release -p moongazer --features custom-protocol
