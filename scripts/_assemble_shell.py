from pathlib import Path
import base64

N = 9
parts = []
for i in range(N):
    p = Path(f"scripts/ws_b64_{i}.txt")
    if not p.exists():
        raise SystemExit(f"missing {p}")
    parts.append(p.read_text().strip())
data = base64.b64decode("".join(parts))
out = Path("src/components/layout/WorkspaceShell.tsx")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(data)
print(f"[assemble-shell] Wrote {out} ({len(data)} bytes)")

tdd = Path("src/components/tasks/TaskDetailDrawer.tsx")
if tdd.exists():
    text = tdd.read_text()
    old = "setTagsInput(data.task.tags.join(', '));"
    new = "setTagsInput((data.task.tags ?? []).join(', '));"
    if old in text:
        text = text.replace(old, new, 1)
        print("[assemble-shell] Patched TaskDetailDrawer tags null-safety")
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
        print("[assemble-shell] Patched TaskDetailDrawer mention filter")
    tdd.write_text(text)
