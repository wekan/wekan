# Board Sidebar / Board Settings / Outgoing Webhooks

## What it is

The main page of the `docs/Features/Board-Sidebar/Board-Settings/Outgoing-Webhooks` folder: it lists what the folder
holds.

## How to use it

Open a page:

- [Using WeKan from Java](Java.md)
- [Outgoing webhooks to Node-RED](Node-RED.md)
- [Outgoing requests through a proxy](Proxy.md)
- [Receiving webhooks](Receiving-Webhooks.md)
- [Webhooks and certificate authorities](WebHook-And-CA.md)
- [Webhook data](Webhook-data.md)

Folders:

- [Chat](Chat/README.md)
- [Discord](Discord/README.md)
- [Matrix](Matrix/README.md)

Files used by these pages:

- [example-input.txt](example-input.txt)
- [screenshot-outgoing-webhooks.png](screenshot-outgoing-webhooks.png)

This folder is part of [Board Sidebar / Board Settings](../README.md).

## Signing and filtering outgoing requests

Set a **Webhook signing key** on a webhook to sign each request. Use a unique,
random key per webhook and configure the same key on the receiver. The editor
keeps the existing key when the input is blank. Select **Remove the saved webhook
secret** to disable signing. Existing token-based receivers can continue using
`X-Wekan-Token`.

WeKan sends `X-Wekan-Timestamp` as Unix time in seconds and
`X-Wekan-Signature` as `sha256=<hex digest>`. The digest is HMAC-SHA256 of the
timestamp text, a literal period, and the exact request body bytes. Verify the
MAC with a constant-time comparison before parsing the body. Reject timestamps
outside an acceptable window (for example, five minutes in either direction)
and remember accepted request identifiers or signatures within that window to
reject replay. A fresh delivery attempt can have a new timestamp.

Select the date, member, custom-field or list filters to receive events that
match at least one selected field and also match the webhook's activity
selection. Members include assignees. The list filter matches a card move
between different lists. Leave all field filters clear to use the activity
selection alone. These filters select events. The payload settings still
control which properties a one-way webhook sends.

The board integrations REST endpoint accepts `signingSecret` and
`changedFields` on create and update. Pass `signingSecret: null` to remove the
key or `changedFields: []` to remove the field filter. Field values are
`dates`, `members`, `customFields`, and `listId`. Reads omit the signing key.
