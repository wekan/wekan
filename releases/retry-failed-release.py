#!/usr/bin/env python3
"""Retry failed jobs of the original release, preserving successful jobs."""
import json
import os
import re
import subprocess
import sys
import time


def gh(*args):
    return subprocess.check_output(['gh', *args], text=True).strip()


def gh_pages(text):
    """The pages `gh api --paginate` prints, as a list with one entry per page.

    Without --slurp, gh prints the pages back to back ([...][...]), which one
    json.loads cannot read. --slurp would wrap them in one array, but it exists
    only from GitHub CLI 2.48 on, and an older gh stopped the release with
    "unknown flag: --slurp". So the pages are read one after another here.
    """
    decoder = json.JSONDecoder()
    text = text.strip()
    pages, i = [], 0
    while i < len(text):
        page, i = decoder.raw_decode(text, i)
        pages.append(page)
        while i < len(text) and text[i].isspace():
            i += 1
    return pages


def attempt_jobs(run_id, attempt, repo):
    """Read the specific attempt, including the step where a job stopped."""
    try:
        pages = gh_pages(gh('api', '--paginate',
                            f'repos/{repo}/actions/runs/{run_id}/attempts/{attempt}/jobs?per_page=30'))
    except (subprocess.CalledProcessError, ValueError, OSError):
        return []
    return [job for page in pages if isinstance(page, dict) for job in page.get('jobs', [])]


def failed_jobs(run_id, attempt, repo):
    return [job.get('name', '?') for job in attempt_jobs(run_id, attempt, repo)
            if job.get('conclusion') not in (None, 'success', 'skipped')]


def cancelled_snap_waiter(run_id, attempt, repo):
    # v13.91 was cancelled while only the riscv64 waiter was still running.
    # Never restart a broader cancellation or interrupt a Store upload.
    cancelled = [job for job in attempt_jobs(run_id, attempt, repo)
                 if job.get('conclusion') == 'cancelled']
    if len(cancelled) != 1:
        return None
    job = cancelled[0]
    match = re.fullmatch(r'snap-launchpad \((armhf|ppc64el|s390x|riscv64)\)', job.get('name', ''))
    if match and any(step.get('name') == f'Build the {match[1]} snap on Launchpad'
                     and step.get('conclusion') == 'cancelled' for step in job.get('steps', [])):
        return job.get('id')
    return None


def warn_cancelled_release(run_id, repo):
    url = f'https://github.com/{repo}/actions/runs/{run_id}'
    message = (f'Full release run {run_id} was cancelled. Recovery will check published assets. '
               f'For missing native bundles or base Snaps, inspect the original build jobs: {url}')
    print(f'::warning::{message}')
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary, 'a', encoding='utf-8') as output:
            output.write(message + '\n')


def wait_for_rerun(run_id, attempt, repo, poll=30, max_errors=10, sleep=time.sleep):
    """Wait until the rerun (an attempt after `attempt`) of run `run_id` ends.

    This used to be `gh run watch --exit-status`, which ends with status 1 on
    the first failed API call: one HTTP 502 from GitHub while it listed the
    jobs stopped the recovery, and with it every missing build. So the run is
    polled here, an API error is retried up to `max_errors` times in a row,
    and only the run's own conclusion decides. Until GitHub has started the
    new attempt, the run still shows the old attempt's failure, so that is
    not taken as the answer either.
    """
    errors = 0
    while True:
        try:
            state = json.loads(gh('run', 'view', str(run_id), '--repo', repo,
                                  '--json', 'attempt,status,conclusion'))
        except (subprocess.CalledProcessError, ValueError) as error:
            errors += 1
            if errors >= max_errors:
                raise ValueError(f'GitHub did not answer about run {run_id} '
                                 f'{errors} times in a row: {error}') from error
            print(f'::warning::Could not read run {run_id} ({error}); trying again.')
            sleep(poll)
            continue
        errors = 0
        if state.get('attempt', 0) > attempt and state.get('status') == 'completed':
            if state.get('conclusion') == 'cancelled':
                warn_cancelled_release(run_id, repo)
                return
            if state.get('conclusion') != 'success':
                failed = failed_jobs(run_id, state['attempt'], repo)
                named = f' Failed again: {", ".join(failed)}.' if failed else ''
                raise ValueError(f'The rerun of the full release ended {state.get("conclusion")}.{named} '
                                 'A rerun builds the TAGGED commit, so a fault in that code fails every '
                                 'rerun and is fixed by the next release; the missing assets are planned '
                                 'and built after this anyway.')
            print('The failed jobs of the full release succeeded on rerun.')
            return
        sleep(poll)


def recover(version, repo):
    version = version.removeprefix('v')
    if not re.fullmatch(r'\d+\.\d{2}', version):
        raise ValueError('Expected a WeKan release version, e.g. 11.92')
    pages = gh_pages(gh('api', '--paginate',
                          f'repos/{repo}/actions/workflows/release-all.yml/runs?event=workflow_dispatch&per_page=100'))
    candidates = [run for page in pages for run in page['workflow_runs']
                  if (run['display_title'] == f'Release v{version}' or
                      (run.get('head_commit') or {}).get('message', '').split('\n')[0]
                      in {f'Prepare v{version} release', f'Bump versions for v{version}'})]
    if not candidates:
        print(f'No named full-release run found for v{version}; checking published assets next.')
        return
    # A newer matching dispatch may have failed while an older run still
    # owns the builds. Reuse an active run before considering any rerun.
    run = next((candidate for candidate in candidates if candidate['status'] != 'completed'), candidates[0])
    if run['status'] != 'completed':
        # The previous recovery may already have started a full-release rerun.
        # Let that attempt finish before planning assets or starting another build.
        print(f"Waiting for active full-release run {run['id']} before checking missing assets.")
        wait_for_rerun(run['id'], run.get('run_attempt', 1) - 1, repo)
        return
    if run['conclusion'] == 'cancelled':
        attempt = run.get('run_attempt', 1)
        job_id = cancelled_snap_waiter(run['id'], attempt, repo)
        if not job_id:
            warn_cancelled_release(run['id'], repo)
            return
        print(f'Retrying cancelled Launchpad waiter {job_id} for v{version}.')
        subprocess.run(['gh', 'run', 'rerun', '--job', str(job_id), '--repo', repo], check=True)
        wait_for_rerun(run['id'], attempt, repo)
        return
    if run['conclusion'] == 'success':
        print('Original release jobs succeeded; checking for missing published assets.')
        return
    # Do not rerun successful bump/tag/build/publish jobs. GitHub retries failed
    # jobs and dependent jobs only; follow that attempt before planning assets.
    subprocess.run(['gh', 'run', 'rerun', str(run['id']), '--failed', '--repo', repo], check=True)
    wait_for_rerun(run['id'], run.get('run_attempt', 1), repo)


if __name__ == '__main__':
    try:
        recover(sys.argv[1], os.environ.get('GITHUB_REPOSITORY', 'wekan/wekan'))
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print('::error::Release recovery failed: ' + str(error), file=sys.stderr)
        sys.exit(1)
