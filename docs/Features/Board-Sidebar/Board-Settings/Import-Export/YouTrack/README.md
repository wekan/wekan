# YouTrack

## What it is

WeKan imports YouTrack projects through the API and can sync issues into
WeKan lists using the same project connection.

## Read more

- [External tools](../External-Tools.md)
- [List Sync](../Sync.md)

## How to use it

### How to import

Open **All Boards → Add Board → Import**, select **YouTrack**, and enter
the installation URL and a permanent token. List the projects, choose one
that the token can read, and import it.

### How to import many boards at once

Import one project at a time. Return to the import page to select another
project.

### How to export

WeKan can export the imported board using its own board export formats.

### How to export all boards at once

Use **All Boards → Export all boards** to export in a WeKan-supported
format.

### REST API

The YouTrack adapter uses the API connection supplied in the import or Sync
form. It does not write to YouTrack.

## How the numbers are calculated

WeKan reads issues across the available result pages. List Sync uses an
issue’s database ID to update its existing card across renames.

## How it works in WeKan

### Format details

The adapter lists projects and reads their issues and supported details.

### What is kept

WeKan maps issue titles, descriptions, labels, dates, workflow states, and
unrestricted comments. Sync retains cards whose source issues become
unavailable to the configured token.

### What is not kept

Restricted issue comments are excluded from shared WeKan cards.

### How it is built and tested

The API adapter tests cover pagination, stable issue IDs, comments, and
workflow target selection. Live verification requires a YouTrack workspace
and credentials with suitable access.

## Commits

 - [Import and sync YouTrack projects through the API](https://github.com/wekan/wekan/commit/d21e974024bc30013256313a63d5e670db54f503)
