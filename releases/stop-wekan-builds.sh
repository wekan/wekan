#!/usr/bin/env bash
# Cancel active GitHub Actions builds in the WeKan repository.
set -euo pipefail

repo=wekan/wekan
endpoint="repos/$repo/actions/runs"
command -v gh >/dev/null || { echo "Install the GitHub CLI (gh) first." >&2; exit 1; }

# Include concurrency queues and runs waiting for approval, as well as running jobs.
# Fetch the complete list before attempting any cancellation.
runs=$(
    for status in requested pending queued waiting in_progress; do
        gh api --hostname github.com --method GET --paginate "$endpoint" \
            -f status="$status" -F per_page=100 \
            --jq '.workflow_runs[] | [.id, (.path | split("@")[0])] | @tsv' || exit 1
    done
)

ids=()
while IFS=$'\t' read -r id workflow; do
    case "${workflow#.github/workflows/}" in
        release-all.yml|release-all-missing.yml|release.yml|AppImage.yml|Flatpak.yml|\
        android.yml|bsd.yml|bun.yml|bun-single-file.yml|docker-publish.yml|docker-variant.yml|\
        dockerimage.yml|mac.yml|meteor-spk.yml|musl.yml|sandstorm.yml|single-file.yml|windows.yml)
            ids+=("$id")
            ;;
    esac
done <<< "$(printf '%s\n' "$runs" | sort -u)"

if [ "${#ids[@]}" -eq 0 ]; then
    echo "No active WeKan build runs found."
    exit 0
fi

failed=0
for id in "${ids[@]}"; do
    if gh api --hostname github.com --method POST "$endpoint/$id/cancel"; then
        echo "Cancellation requested: https://github.com/$repo/actions/runs/$id"
    else
        echo "Could not cancel WeKan build run $id." >&2
        failed=1
    fi
done
exit "$failed"
