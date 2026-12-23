# Repeating a self-hosted API import

In **Add Board → Import**, choose the API source, enter the connection
details and list the available projects or boards. Select multiple entries
to import them together. The results link to each successful board. A failed
project can be selected again. File and ZIP imports create independent
copies and do not have this connection to the original project.

## When to repeat an import

Use the same WeKan account, server address and project selection. WeKan
looks for an active board you imported and still administer. The completed
or kept import record identifies its owner. After the 30-day recovery
record expires, WeKan checks the original import activity. If several boards
qualify, resolve the duplicate boards before retrying. For an interrupted
run, first choose whether to keep or discard it in **Admin Panel →
Problems → Recovery**.

A repeat import matches remote IDs, adds new cards and fills gaps. It can
restore a missing description, due date, label, member, custom field,
parent, dependency, comment or supported file. It leaves local card titles,
list placement and populated values in place. A locally removed record can
return if it still exists upstream. Older imports without identifiers may
need manual reconciliation. This does not reconstruct every child record,
time log or planning change. For updates to existing values use
[List Sync](Sync.md). Match each list to its source column or status to
avoid overlapping scopes.

## Interrupted transfers

The progress display shows retries. Use **Pause**, **Resume**, **Retry**
or **Cancel** while importing. A running transfer can retry a timed-out
read. Cancellation keeps completed records. Starting another import
requests the project again and skips matched items. A partially written
file has no persistent checkpoint after cancellation or a server restart.

The streaming paths for Deck, Redmine and Vikunja retry interrupted reads
from the received byte count. If the server ignores the range request,
WeKan verifies the prefix before accepting more bytes. Storage limits,
permissions, available space, network timeouts and the source server still
apply. Other adapters can have buffered downloads and separate size limits.
Exporting a ZIP does not imply it contains every attachment. Refer to the
individual format pages below.

## What was checked in Docker

| Source | Live checks |
| --- | --- |
| [Redmine](Redmine/README.md), [Deck](Nextcloud-Deck/README.md), [Vikunja](Vikunja/README.md) | Two projects, bulk ZIP, repeated Sync and repeat import, including a stored file compared byte for byte |
| [Focalboard](Focalboard/README.md), [Fizzy](Fizzy/README.md), [Taiga](Taiga/README.md) | Two boards or projects, bulk ZIP, repeated Sync and repeat import |
| [Plane](Plane/README.md) | Two projects, WeKan JSON bulk backup, repeated Sync and repeat import |
| [OpenProject](OpenProject/README.md) | Two projects, bulk ZIP, status-filtered Sync, repeat import and direct creation of a work package read back through the API |
| [Gitea](Gitea/README.md), [Forgejo](Forgejo/README.md), [GitLab](GitLab/README.md) | Two Sync runs on a private repository, one issue and comment, bulk ZIP containing the issue title |
| [Tasks.org](Tasks-org/README.md) | Nextcloud CalDAV task creation, duplicate rejection, API read-back and repeated Sync |
| [Kanboard](Kanboard/README.md), [Planka](Planka/README.md) | See the separate transfer, recovery and file tests on each page |

In a separate test, all 78 bulk export formats returned two selected boards
without skipped entries. Excel produced two worksheets. The Vikunja lookup
also returned 103 distinct real projects across three pages, excluding a
virtual project repeated on each page. The Redmine test removed the WeKan
attachment record and verified that reimport restored the bytes and
preserved a local title edit.

These checks cover representative data. Bulk ZIP checks inspect WeKan output. They do not prove that the original application
can ingest the entire archive. Jira and YouTrack setup screens alone do
not establish API compatibility. Hosted-only services need separate accounts.

## Reproducing the browser checks

Use disposable services and a separate WeKan database. Start WeKan with
API access enabled. If the services run on loopback, set
`API_IMPORT_ALLOWED_PRIVATE_HOSTS=127.0.0.1` and
`LIST_SYNC_ALLOWED_PRIVATE_HOSTS=127.0.0.1` on this test server only.

The optional [Playwright spec](../../../../../tests/playwright/specs/self-hosted-import.e2e.js)
reads `BULK_FIXTURES/<service>.json` on the test machine. Keep these files
private and outside version control. Provide the API form fields and an
`ids` array of two project or board IDs as strings. Give each a card.
Use a text attachment named `test.txt` with the exact contents `test data`
(no newline) on the first board for Deck, Redmine and Vikunja. Use local
file storage readable by the test runner. For repository tests supply
`projectKey` instead of `ids` and create an issue named `Example issue`
with one comment.

```sh
export BULK_FIXTURES="$PWD/.tools/tmp/my-test-services"
export BULK_SERVICES=redmineapi,deck,vikunjaapi,focalboardapi,taiga,fizzyapi,openproject,planeapi,gitea,forgejo,gitlab
./build.sh --playwright-spec self-hosted-import.e2e.js chromium
```

Set `BULK_WRITES=openproject,tasksorgcaldav` only for disposable targets.
Those tests write to the first OpenProject project and to the specified
CalDAV task collection. The CalDAV file takes the collection URL, username
and password in the `token` field. Remove test credentials after testing.
