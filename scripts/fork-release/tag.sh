#!/usr/bin/env bash
set -euo pipefail
: "${GITHUB_SHA:?}" "${RELEASE_TAG:?}"
[[ "$RELEASE_TAG" =~ ^fork-v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-[1-9][0-9]{7}\.[1-9][0-9]*$ ]]
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
[[ "${1:-}" != --check ]] || exit 0
# A normal push is idempotent for the same SHA and rejects tag replacement.
git push origin "$GITHUB_SHA:refs/tags/$RELEASE_TAG"
