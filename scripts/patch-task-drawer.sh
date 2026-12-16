#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
tdd = Path("src/components/tasks/TaskDetailDrawer.tsx")
if not tdd.exists():
    raise SystemExit(0)
text = tdd.read_text()
changed = False
old = "setTagsInput(data.task.tags.join(', '));"
new = "setTagsInput((data.task.tags ?? []).join(', '));"
if old in text:
    text = text.replace(old, new, 1)
    changed = True
    print("[patch] TaskDetailDrawer tags null-safety")
old_m = (
    "    return team\n"
    "      .filter((m) => m.isActive)\n"
    "      .filter(\n"
    "        (m) =>\n"
    "          m.fullName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),\n"
    "      )\n"
    "      .slice(0, 6);"
)
new_m = (
    "    return team\n"
    "      .filter((m) => m.isActive)\n"
    "      .filter((m) => {\n"
    "        const name = (m.fullName || '').toLowerCase();\n"
    "        const email = (m.email || '').toLowerCase();\n"
    "        return name.includes(q) || email.includes(q);\n"
    "      })\n"
    "      .slice(0, 6);"
)
if old_m in text:
    text = text.replace(old_m, new_m)
    changed = True
    print("[patch] TaskDetailDrawer mention filter")
if changed:
    tdd.write_text(text)
else:
    print("[patch] TaskDetailDrawer already safe")
PY
