#!/bin/bash
# Local weekly refresh: fetch from Karnataka RERA, rebuild docs/data.js, push only if the data changed.
# Run from anywhere. Exits non-zero on any failure and leaves the published site untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

git pull --ff-only -q origin main
cp docs/data.js /tmp/rera_data_before.js

python3 scripts/discover.py
python3 scripts/fetch_builders.py --force
python3 scripts/build_data.py

N=$(python3 -c "import json; print(len(json.load(open('data/projects_all.json'))))")
echo "projects: $N"
if [ "$N" -lt 250 ]; then
  echo "Refusing to publish: only $N projects (expected >= 250)"
  git checkout -- docs/data.js
  exit 1
fi

strip() { sed -E 's/"generated": "[^"]*"//' "$1"; }
if diff -q <(strip /tmp/rera_data_before.js) <(strip docs/data.js) >/dev/null; then
  echo "No change in data; keeping the published version."
  git checkout -- docs/data.js
else
  git add docs/data.js
  git commit -q -m "Refresh RERA data $(date +%F)"
  git push -q origin main
  echo "Published refresh $(date +%F)"
fi
