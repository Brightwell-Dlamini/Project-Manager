#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p src/components/layout
cat scripts/ws_head.txt scripts/ws_tail.txt > src/components/layout/WorkspaceShell.tsx
echo "[assemble-ws] Wrote WorkspaceShell.tsx ($(wc -c < src/components/layout/WorkspaceShell.tsx) bytes)"
bash scripts/patch-task-drawer.sh
