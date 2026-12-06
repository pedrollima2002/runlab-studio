#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

export RUNLAB_TEST_JWT_SECRET
RUNLAB_TEST_JWT_SECRET=$(node -p 'require("node:crypto").randomBytes(40).toString("hex")')
stack=(docker compose -f tests/account/compose.yml -p "runlab-accounts-$(node -p 'require("node:crypto").randomBytes(6).toString("hex")')")
trap '"${stack[@]}" down --volumes' EXIT
"${stack[@]}" up -d --wait db inbox
"${stack[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 < tests/account/bootstrap.sql
"${stack[@]}" up -d auth api

for attempt in {1..30}; do
  if curl --silent --fail --max-time 2 http://127.0.0.1:5921/health >/dev/null; then break; fi
  sleep 1
done
curl --silent --show-error --fail --max-time 2 http://127.0.0.1:5921/health >/dev/null
"${stack[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/202612050001_runlab_accounts.sql
"${stack[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/owner_isolation.sql
"${stack[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema';"

node tests/account/browser.mjs
