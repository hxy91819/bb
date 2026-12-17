#!/usr/bin/env bash
set -euo pipefail

case "$GITHUB_EVENT_NAME" in
  pull_request) echo affected ;;
  push) echo integration ;;
  schedule)
    for event in schedule workflow_dispatch; do
      if previous=$(gh run list --workflow ci.yml --event "$event" --status success \
        --commit "$GITHUB_SHA" --limit 1 --json headSha --jq '.[0].headSha // empty') &&
        [[ -n "$previous" && "$previous" == "$GITHUB_SHA" ]]; then
        echo integration
        exit 0
      fi
    done
    echo full
    ;;
  *) echo full ;;
esac
