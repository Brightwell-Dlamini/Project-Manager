#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p src/components/layout
cat scripts/ws_p0.txt scripts/ws_p1.txt scripts/ws_p2.txt scripts/ws_p3.txt scripts/ws_p4.txt scripts/ws_p5.txt scripts/ws_p6.txt scripts/ws_p7.txt > src/components/layout/WorkspaceShell.tsx
echo "[assemble-ws] Wrote WorkspaceShell.tsx ($(wc -c < src/components/layout/WorkspaceShell.tsx) bytes)"
cat scripts/sb_p0.txt scripts/sb_p1.txt > src/components/layout/WorkspaceSidebar.tsx
echo "[assemble-ws] Wrote WorkspaceSidebar.tsx ($(wc -c < src/components/layout/WorkspaceSidebar.tsx) bytes)"
bash scripts/patch-task-drawer.sh
