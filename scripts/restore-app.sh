#!/usr/bin/env bash
# Restores src/App.tsx from last known-good commit and applies compatibility patches.
set -euo pipefail
cd "$(dirname "$0")/.."

GOOD_SHA="61dd82a45ac13ecde08c9892ecc43f1a602070c5"

echo "[restore-app] Downloading App.tsx from ${GOOD_SHA}..."
curl -fsSL \
  "https://raw.githubusercontent.com/Brightwell-Dlamini/Project-Manager/${GOOD_SHA}/src/App.tsx" \
  -o src/App.tsx

python3 << 'PY'
from pathlib import Path
import re

path = Path('src/App.tsx')
text = path.read_text()

# --- 1. MyTasksView props ---
old_mt = (
    "<MyTasksView profile={profile} tasks={myTasks} "
    "onOpenTask={(projId, taskId) => { setActiveProjectId(projId); setSection('project_detail'); setSelectedTaskId(taskId); }} "
    "refreshSignal={refreshSignal} />"
)
new_mt = (
    "<MyTasksView profile={profile} team={team} "
    "onSelectTask={(taskId, projectId) => { setActiveProjectId(projectId); setSection('project_detail'); setSelectedTaskId(taskId); }} "
    "refreshSignal={refreshSignal} />"
)
if old_mt in text:
    text = text.replace(old_mt, new_mt)
    print('[restore-app] Patched MyTasksView props')
elif 'onSelectTask={(taskId, projectId)' in text:
    print('[restore-app] MyTasksView already patched')
else:
    print('[restore-app] WARNING: MyTasksView pattern not found')

# --- 2. TaskDetailDrawer props (wrong names crash when opening a task) ---
# Do NOT use [^>] — arrow functions contain "=>"
pat = re.compile(r'<TaskDetailDrawer[\s\S]*?/>')
new_tdd = (
    '<TaskDetailDrawer\n'
    '        taskId={selectedTaskId}\n'
    '        currentUser={profile}\n'
    '        team={team}\n'
    '        onClose={() => setSelectedTaskId(null)}\n'
    '        onTaskUpdated={() => setRefreshSignal((s) => s + 1)}\n'
    '        onTaskDeleted={(deletedId) => {\n'
    '          setSelectedTaskId(null);\n'
    '          setRefreshSignal((s) => s + 1);\n'
    '          setIncomingTaskEvent((prev) => ({\n'
    '            type: \'deleted\',\n'
    '            taskId: deletedId,\n'
    '            seq: (prev?.seq ?? 0) + 1,\n'
    '          }));\n'
    '        }}\n'
    '        realtimeTick={taskDrawerTick}\n'
    '      />'
)
m = pat.search(text)
if m:
    text = text[:m.start()] + new_tdd + text[m.end():]
    print('[restore-app] Patched TaskDetailDrawer props')
elif 'currentUser={profile}' in text and 'onTaskUpdated=' in text:
    print('[restore-app] TaskDetailDrawer already patched')
else:
    print('[restore-app] WARNING: TaskDetailDrawer pattern not found')

# --- 3. Open drawer on selectedTaskId (My Tasks sets project via onSelectTask) ---
if '{selectedTaskId && activeProjectId && (' in text:
    text = text.replace(
        '{selectedTaskId && activeProjectId && (',
        '{selectedTaskId && (',
    )
    print('[restore-app] Drawer opens on selectedTaskId alone')

path.write_text(text)
print(f'[restore-app] Wrote {path} ({len(text)} bytes)')
PY
