#!/usr/bin/env bash
# Restores src/App.tsx from last known-good commit and applies My Tasks prop fix.
set -euo pipefail
cd "$(dirname "$0")/.."

GOOD_SHA="61dd82a45ac13ecde08c9892ecc43f1a602070c5"

echo "[restore-app] Downloading App.tsx from ${GOOD_SHA}..."
curl -fsSL \
  "https://raw.githubusercontent.com/Brightwell-Dlamini/Project-Manager/${GOOD_SHA}/src/App.tsx" \
  -o src/App.tsx

python3 << 'PY'
from pathlib import Path
path = Path('src/App.tsx')
text = path.read_text()

old = """<MyTasksView profile={profile} tasks={myTasks} onOpenTask={(projId, taskId) => { setActiveProjectId(projId); setSection('project_detail'); setSelectedTaskId(taskId); }} refreshSignal={refreshSignal} />"""
new = """<MyTasksView profile={profile} team={team} onSelectTask={(taskId, projectId) => { setActiveProjectId(projectId); setSection('project_detail'); setSelectedTaskId(taskId); }} refreshSignal={refreshSignal} />"""

if old in text:
    text = text.replace(old, new)
    path.write_text(text)
    print(f'[restore-app] Patched MyTasksView props ({len(text)} bytes)')
elif 'onSelectTask={(taskId, projectId)' in text and 'team={team}' in text:
    print(f'[restore-app] Already patched ({len(text)} bytes)')
else:
    print(f'[restore-app] Downloaded App.tsx ({len(text)} bytes); MyTasksView pattern not found, left as-is')
PY
