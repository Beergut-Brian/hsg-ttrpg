#!/usr/bin/env bash
# S2b QA: everything the short-link run claims, in one command. Exits non-zero on the first failure.
#   Run from site/ (or anywhere: it changes to site/ itself):  bash scripts/qa-s2b.sh
#   QA_OUT=<folder> also saves each step's output there (unit.txt, lint.txt, build.txt, e2e-mock.txt, share-e2e.txt, secret-grep.txt).
# Needs only node_modules in site/ and Playwright's Chromium at /ms-playwright (or CHROMIUM_PATH). Nothing is written outside the job folder.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${QA_OUT:-}"
[ -n "$OUT" ] && mkdir -p "$OUT"
step() { # step <name> <command...>: run it, keep its output when QA_OUT is set, stop the script if it fails
  local name="$1"; shift
  echo "=== $name: $*"
  if [ -n "$OUT" ]; then "$@" 2>&1 | tee "$OUT/$name.txt"; [ "${PIPESTATUS[0]}" -eq 0 ]; else "$@"; fi
}

[ -d node_modules ] || step npm-ci npm ci --no-audit --no-fund
step lint npm run lint
step unit npm test
step build npm run build
# the mock-accounts suite builds its own copy (mock public env values, .next-mock) and runs every spec on desktop-1440 and phone-390, S2a's sync tests included
step e2e-mock npm run test:e2e:mock
# old links and no-index run against the normal build (accounts off), the way the live site runs
step share-e2e npx playwright test tests/e2e/builder-share.spec.ts tests/e2e/no-index.spec.ts
secret_grep() {
  # the env name must appear nowhere in app/ or the built client chunks; a real-looking secret key (sb_secret_ plus 20 more characters) must not either.
  # (supabase-js itself holds the bare prefix "sb_secret_" to warn about keys in a browser, so the prefix alone is not a finding)
  if grep -rEn "SUPABASE_SECRET_KEY|sb_secret_[A-Za-z0-9_-]{20,}" app proxy.ts .next/static .next-mock/static; then echo "server secret found in client code"; return 1; fi
  echo "no server secret env name or key in app/, proxy.ts or the built client chunks"
}
step secret-grep secret_grep
echo "QA S2b: all steps passed"
