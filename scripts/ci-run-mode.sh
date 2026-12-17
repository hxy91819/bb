#!/usr/bin/env bash
set -euo pipefail

case "$GITHUB_EVENT_NAME" in
  pull_request) echo affected ;;
  push) echo integration ;;
  schedule)
    # Look for the original full run before later integration-only runs.
    if runs=$(gh run list --workflow ci.yml --commit "$GITHUB_SHA" --limit 100 \
      --json databaseId,headSha,event,conclusion | jq -r --arg sha "$GITHUB_SHA" '
        reverse[] | select(.headSha == $sha and .conclusion == "success" and
          (.event == "schedule" or .event == "workflow_dispatch")) | .databaseId'); then
      while read -r id; do
        [[ -n "$id" ]] || continue
        if gh run view "$id" --json jobs | jq -e '
          [.jobs[] | select(.name | startswith("Node Compatibility Smoke ("))] |
          length > 0 and all(.conclusion == "success")' >/dev/null; then
          echo integration
          exit 0
        fi
      done <<< "$runs"
    fi
    echo full ;;
  *) echo full ;;
esac
