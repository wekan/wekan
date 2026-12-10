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
        dockerimage.yml|mac.yml|meteor-spk.yml|musl.yml|nextcloud.yml|sandstorm-store.yml|sandstorm.yml|single-file.yml|snap-store.yml|ucs.yml|windows.yml)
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
        echo "Cancellation requested for $repo run $id."
    elif [[ "${1:-}" == --wait ]] &&
        [[ "$(gh api --hostname github.com --method GET "$endpoint/$id" --jq .status)" == completed ]]; then
        echo "$repo run $id already finished."
    else
        echo "Could not cancel build run $id." >&2
        failed=1
    fi
done

if [[ "${1:-}" == --wait && "$failed" == 0 ]]; then
    # Cancellation is asynchronous. Wait for the runs we found to stop before
    # handing control back to the launcher. A run can finish during the request.
    deadline=$((SECONDS + 180))
    while [ "${#ids[@]}" -gt 0 ]; do
        remaining=()
        for id in "${ids[@]}"; do
            status="$(gh api --hostname github.com --method GET "$endpoint/$id" --jq .status)"
            if [[ "$status" != completed ]]; then
                remaining+=("$id")
            fi
        done
        if [ -z "${remaining[0]:-}" ]; then
            break
        fi
        if [ "$SECONDS" -ge "$deadline" ]; then
            echo "Timed out waiting for $repo build runs to stop: ${remaining[*]}" >&2
            exit 1
        fi
        ids=("${remaining[@]}")
        sleep 5
    done
fi
exit "$failed"
