#!/bin/bash
# Local weekly refresh: fetch from Karnataka RERA, rebuild docs/data.js, push only if the data changed.
# Fetch passes repeat (cache keeps the best page per project) until quarterly-filing coverage is
# at least what is already published. Refuses to publish a thinner dataset. Non-zero exit on failure.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

git pull --ff-only -q origin main
cp docs/data.js /tmp/rera_data_before.js

cover() { python3 - "$1" <<'PY'
import sys, json
s = open(sys.argv[1]).read()
P = json.loads(s[s.index('{'):].rstrip().rstrip(';'))['projects']
print(len(P), sum(1 for p in P if p['quarters']))
PY
}
read -r BEFORE_N BEFORE_Q < <(cover /tmp/rera_data_before.js)
echo "published: $BEFORE_N projects, $BEFORE_Q with quarterly filings"

python3 scripts/discover.py
for pass in 1 2 3 4; do
  python3 scripts/fetch_builders.py --force
  python3 scripts/build_data.py
  read -r N Q < <(cover docs/data.js)
  echo "pass $pass: $N projects, $Q with quarterly filings"
  [ "$N" -ge "$BEFORE_N" ] && [ "$Q" -ge "$BEFORE_Q" ] && break
done

if [ "$N" -lt 250 ] || [ "$N" -lt "$BEFORE_N" ] || [ "$Q" -lt "$BEFORE_Q" ]; then
  echo "Refusing to publish: $N projects / $Q with filings vs published $BEFORE_N / $BEFORE_Q"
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
