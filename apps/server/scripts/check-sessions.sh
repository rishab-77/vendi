#!/usr/bin/env bash
# Run with the local development server already listening.
set -euo pipefail
root=http://127.0.0.1:3000
scratch=$(mktemp -d)
session=''
cleanup() {
  if [[ -n "$session" ]]; then
    curl -fsS -X POST -b "$scratch/cookie" "$root/sessions/$session/stop" || true
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT
call() {
  curl -fsS -b "$scratch/cookie" -H 'Content-Type: application/json' "$@"
}
field() { node -pe "JSON.parse(require('fs').readFileSync(0,'utf8'))[process.argv[1]]" "$1"; }
curl -fsS -c "$scratch/cookie" -H 'Content-Type: application/json' \
  -d '{"email":"rishab@example.com"}' "$root/auth/dev-login" >/dev/null
org=$(call -d "{\"name\":\"Session demo\",\"slug\":\"session-$(uuidgen | tr '[:upper:]' '[:lower:]')\"}" "$root/orgs" | field id)
projects="$root/orgs/$org/projects"
project=$(call -d '{"name":"Phase 4 fixture","githubRepoFullName":"rishab-77/vendi-test-app","githubRepoUrl":"https://github.com/rishab-77/vendi-test-app","previewPort":5173,"maxSessionDurationMin":10}' "$projects" | field id)
body="{\"projectId\":\"$project\"}"
call -d "$body" "$root/sessions" > "$scratch/start"
session=$(field id < "$scratch/start")
call "$root/sessions/$session" > "$scratch/state"
cat "$scratch/state"
echo
preview=$(field previewUrl < "$scratch/state")
curl -fsS --retry 5 --max-time 15 "$preview/" >/dev/null
read -r -p "Open $preview then press Return here to stop it. "
call -X POST "$root/sessions/$session/stop" > "$scratch/state"
test "$(field status < "$scratch/state")" = COMPLETED
session=''
echo 'Stop returned COMPLETED.'
# Break only the newly created fixture project, to exercise clone-failure cleanup.
call -X PATCH -d '{"defaultBranch":"phase4-deliberately-missing"}' "$projects/$project" >/dev/null
status=$(curl -sS -b "$scratch/cookie" -H 'Content-Type: application/json' -d "$body" -o "$scratch/error" -w '%{http_code}' "$root/sessions")
test "$status" = 502
failed=$(node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).error.match(/Session ([\\w-]+) failed during clone/)[1]" < "$scratch/error")
call "$root/sessions/$failed" > "$scratch/state"
test "$(field status < "$scratch/state")" = ERRORED
test "$(field endedAt < "$scratch/state")" != null
cat "$scratch/state"
echo
echo 'Check both sandbox IDs in E2B. Neither should still be running.'
