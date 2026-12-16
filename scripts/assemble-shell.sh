#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
import base64

parts = []
for i in range(4):
    p = Path(f"scripts/ws_b64_{i}.txt")
    if not p.exists():
        raise SystemExit(f"missing {p}")
    parts.append(p.read_text().strip())
data = base64.b64decode("".join(parts))
out = Path("src/components/layout/WorkspaceShell.tsx")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(data)
print(f"[assemble-shell] Wrote {out} ({len(data)} bytes)")

# Harden TaskDetailDrawer: null-safe tags.join (blank screen after drawer load)
tdd = Path("src/components/tasks/TaskDetailDrawer.tsx")
if tdd.exists():
    text = tdd.read_text()
    old = "setTagsInput(data.task.tags.join(', '));"
    new = "setTagsInput((data.task.tags ?? []).join(', '));"
    if old in text:
        tdd.write_text(text.replace(old, new, 1))
        print("[assemble-shell] Patched TaskDetailDrawer tags null-safety")
    elif new in text:
        print("[assemble-shell] TaskDetailDrawer tags already safe")
    else:
        print("[assemble-shell] WARNING: tags.join pattern not found")
PY
