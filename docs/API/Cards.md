# Disclaimer

This page tries to be as up to date as possible. If you see something wrong here, feel free to update the page and help other people like you, that greatly depends on our APIs. If you don't feel comfortable doing this kind of changes, please contact us by creating an [issue](https://github.com/wekan/wekan/issues/new).

# Retrieve cards by swimlane id

| API URL / Code Link | Requires Admin Auth | HTTP Method |
| :--- | :--- | :--- |
| [/api/boards/:boardId/swimlanes/:swimlaneId/cards](https://github.com/wekan/wekan/blob/c115046a7c86b30ab5deb8762d3ef7a5ea3f4f90/models/cards.js#L487) | `yes` | `GET` |

```shell
curl -H "Authorization: Bearer t7iYB86mXoLfP_XsMegxF41oKT7iiA9lDYiKVtXcctl" \
     -X GET \
     http://localhost:3000/api/boards/YRgy7Ku6uLFv2pYwZ/swimlanes/PgTuf6sFJsaxto5dC/cards
```
## Result example

```shell
[
  {
    "_id": "AzEeHS7KAGeYZCcak",
    "boardId": "YRgy7Ku6uLFv2pYwZ",
    "title": "Create Auth Code",
    "description": "Create Auth Code for application.",
    "listId": "RPRtDTQMKpShpgqoj",
    "dueAt": "2026-11-30T12:00:00.000Z",
    "assignees": ["Ji7nMxZPTcqBDhdNa"],
    "sort": 1,
    "modifiedAt": "2026-11-19T10:00:00.000Z",
    "dateLastActivity": "2026-11-19T10:00:00.000Z",
    "labelIds": ["fHTCkZ"],
    "members": ["Ji7nMxZPTcqBDhdNa"],
    "customFields": [{ "_id": "jN7WWYvD8ywjgcpbM", "value": "Customer A" }]
  },
...
]
```

Only active (not archived) cards, in their sort order. A field the card does
not have is left out.

# Retrieve cards by list id

| API URL / Code Link | Requires Admin Auth | HTTP Method |
| :--- | :--- | :--- |
| /api/boards/:boardId/lists/:listId/cards | `no` - a board member | `GET` |

```shell
curl -H "Authorization: Bearer t7iYB86mXoLfP_XsMegxF41oKT7iiA9lDYiKVtXcctl" \
     -X GET \
     http://localhost:3000/api/boards/YRgy7Ku6uLFv2pYwZ/lists/RPRtDTQMKpShpgqoj/cards
```

The same fields as by swimlane, with `swimlaneId` in place of `listId`.

## Fields for syncing

Both card lists carry what a client needs to keep a copy of a board without
a `GET` per card ([#6928](https://github.com/wekan/wekan/issues/6928)):

- `modifiedAt` and `dateLastActivity` - a card whose values did not change
  since the last sync can be skipped;
- `labelIds` - the board's label ids, as in `GET /api/boards/:boardId`;
- `members` - user ids;
- `customFields` - `[{ "_id": "<custom field id>", "value": ... }]`. The value
  of an **admin-only** custom field is `null` unless the caller is an admin of
  the board, exactly as in the single-card `GET`.

Checklists, comments and attachments are still only in the single-card `GET`.

# Add Card to List-Board-Swimlane

| API URL / Code Link | Requires Admin Auth | HTTP Method |
| :--- | :--- | :--- |
| [/api/boards/:boardId/lists/:listId/cards](https://github.com/wekan/wekan/blob/c115046a7c86b30ab5deb8762d3ef7a5ea3f4f90/models/cards.js#L487) | `yes` | `POST` |

```shell
curl -H "Authorization: Bearer t7iYB86mXoLfP_XsMegxF41oKT7iiA9lDYiKVtXcctl" \
     -H "Content-type:application/json" \
     -X POST \
     http://localhost:3000/api/boards/YRgy7Ku6uLFv2pYwZ/lists/PgTuf6sFJsaxto5dC/cards \
     -d '{ "title": "Card title text", "description": "Card description text", "authorId": "The appropriate existing userId", "swimlaneId": "The destination swimlaneId" }'
```
## Result example
The new card's ID is returned in the format:
```json
{
    "_id": "W9m9YxQKT6zZrKzRW"
}
```

# Update a card
You can change (any of) the card's title, list, and description.

| API URL / Code Link | Requires Admin Auth | HTTP Method |
| :--- | :--- | :--- |
| [/api/boards/:boardId/lists/:fromListId/cards/:cardId](https://github.com/wekan/wekan/blob/c115046a7c86b30ab5deb8762d3ef7a5ea3f4f90/models/cards.js#L520) | `yes` | `PUT` |

```shell
curl -H "Authorization: Bearer t7iYB86mXoLfP_XsMegxF41oKT7iiA9lDYiKVtXcctl" \
     -H "Content-type:application/json" \
     -X PUT \
     http://localhost:3000/api/boards/YRgy7Ku6uLFv2pYwZ/lists/PgTuf6sFJsaxto5dC/cards/ssrNX9CvXvPxuC5DE \
     -d '{ "title": "New title text", "listId": "New destination listId", "description": "New description text" }'
```
## Result example
The card's ID is returned in the format:
```json
{
    "_id": "W9m9YxQKT6zZrKzRW"
}
```
# Delete a card

| API URL / Code Link | Requires Admin Auth | HTTP Method |
| :--- | :--- | :--- |
| [/api/boards/:boardId/lists/:listId/cards/:cardId](https://github.com/wekan/wekan/blob/c115046a7c86b30ab5deb8762d3ef7a5ea3f4f90/models/cards.js#L554) | `yes` | `DELETE` |

```shell
curl -H "Authorization: Bearer t7iYB86mXoLfP_XsMegxF41oKT7iiA9lDYiKVtXcctl" \
     -H "Content-type:application/json" \
     -X DELETE \
     http://localhost:3000/api/boards/YRgy7Ku6uLFv2pYwZ/lists/PgTuf6sFJsaxto5dC/cards/ssrNX9CvXvPxuC5DE \
     -d '{ "authorId": "the appropriate existing userId"}'
```
## Result example
The card's ID is returned in the format:
```json
{
    "_id": "W9m9YxQKT6zZrKzRW"
}
```

# In Wekan code

If you believe that code is the best documentation, be our guest: [models/cards.js](../../models/cards.js "Card API code")
## Synchronize the cards on a board

`GET /api/boards/:boardId/cards` returns the active cards in one array. Each
entry includes both placement IDs, `createdAt` and `userId`, plus the fields
returned by the list-scoped card endpoint.

Add `?modifiedSince=2026-11-30T12:00:00.000Z` to receive
`{ "cards": [...], "removedIds": [...] }`. The timestamp is inclusive.
`removedIds` lists cards that are no longer active on this board after an
archive, deletion or cross-board move. This delta relies on the board's retained
activity history. Do a full refresh if the previous sync predates that history.

These GET responses and the existing list and swimlane card collections
return an `ETag`. Send its value in `If-None-Match` on a subsequent request to
the same URL to receive HTTP 304 when the response is unchanged.

## Per-assignee effort

A board with per-assignee estimates enabled includes `assigneeEffort` in card
and card-list responses. It contains the board's `unit` (`hours` or `days`),
an `assignees` array with `userId`, `estimated` and `remaining`, and `totals`
with the two sums. A day represents eight hours.

Send `PUT /api/boards/:boardId/cards/:cardId/assignee-effort/:assigneeId`
with `{"estimated":15,"remaining":4}` in the board's unit, or
`{"clear":true}` to clear the row. The person must be assigned to the card.
The board chooses which users with card write access can save an entry.

## Update cards in bulk

Send `PUT /api/boards/:boardId/cards/bulk` with 1 to 500 card updates. Get
each card's `revision` from `GET /api/cards/:cardId`. Use the same names
in `fields` as for single-card updates. Use `customFields` to update
values of fields already attached to the card. Other values are preserved.

```json
{
  "cards": [
    {
      "cardId": "card-id",
      "revision": "123456789",
      "fields": { "title": "New title" },
      "customFields": [{ "_id": "custom-field-id", "value": "New value" }]
    }
  ]
}
```

With `api.py`, save the request body as `updates.json` and run

```sh
python3 api.py request PUT /api/boards/BOARDID/cards/bulk --json-file updates.json
```

Read the `results` array even when the response is HTTP 200. Its entries
follow request order and report each card's `status` and `updated` flag.
A stale revision returns 412 and a missing revision returns 428 for that
entry. Successful cards are updated independently and appear in activity.

### Required fields when moving into a list

If the destination has an entry rule, a single-card update can supply the
required dates or custom field values in the same revision-protected request.
A refusal returns HTTP 422 with `code: "list-entry-requirements"` and a
`missingFields` array. The card stays in its current list. Bulk updates report
the same status and missing fields on the affected card's result.
