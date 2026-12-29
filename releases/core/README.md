# WeKan Core

The shared JavaScript lives next to the models that use it. The portable
catalogs in [models/lib/core](../../models/lib/core) contain data and existing
translation keys. A native client can generate its tables at build time.
Permissions are always checked on the server.

| Area | Source and consumers |
| --- | --- |
| Security | `securityCore.js` and `listChangeAccess.js` check whole-list changes. Exporters use the board scope and custom field checks described below. |
| Card fields | `card-settings.cjs` combines Card Settings, field order, board defaults, `card-sections.json` and `card-data.json`. |
| Import and export | `importEntities.js` decodes XML and HTML. `exportPreferences.js` resolves locale. Seven board-wide export entry points use `server/lib/boardExportAccess.js`. Chart exports additionally scope Scrum data to the viewer. |
| Compatibility APIs | `server/compatApi/core.js` batches reads for GitHub, Gitea, Jira and Trello. Each adapter chooses its lists, response mapping and error handling. |
| Dates | `transferDates.js` distinguishes a missing date, an invalid value and a CSV blank. `listSyncIssueDueDates.js` validates zoned timestamps. Schemas and exports use `date-formats.json`. |
| Board repair | `server/lib/repairBoardData.js` selects or creates the first active swimlane. |
| Validation | `inputValidation.js` checks object keys and required or optional strings. `validation.json` supplies the extra rule part and timezone limits. |
| Rules | `rules.json` supplies trigger and action presets and the editable Blockly fields. |
| Settings | `drag-settings.json` defines board drag options. `notification-settings.json` supplies delivery defaults. |
| Activity | `activity-groups.json` groups activity for muted notifications and webhook selection. |
| UI | `client/lib/containerSwimlane.js` resolves the current row in Blaze. `client/lib/editorSubmit.js` handles editor shortcuts. |

## Regenerate native tables

From the WeKan root with the development dependencies installed, run
`node releases/core/card-settings.cjs` to print the catalog. The generator
reads literal boolean defaults from the board schema with Babel. A row can
override a default explicitly. An unresolved default stops generation.
A path beginning with `@` denotes a related collection. A dotted path
denotes nested card data. The field table describes display data only.

WeLite and WeNe use their own checked-in tables at runtime. In each checkout
regenerate the tables and check for drift with the following commands,
substituting the path to WeKan when the repositories are elsewhere.

```sh
# WeLite
python3 -I releases/gencardst.py ../../..
python3 -I releases/gencardst.py ../../.. --check
# WeNe
node tools/card_fields.cjs ../../.. > src/SQLiteVB/fields.inc
node tools/card_fields.cjs ../../.. --check
```

## Audit repeated code

Run `node releases/core/duplicates.cjs` from the WeKan root. It compares
the token sequences of block bodies in tracked JavaScript files under
client, server, models and imports. It skips tests, minified code and
vendor and generated directories. Functions must span at least five lines
and contain at least 40 body tokens. Results give file and line numbers.
Review the surrounding scope and test the behavior before combining copies.
Groups can overlap and do not estimate bytes or memory saved.

Run `node --test tests/sharedCore.test.cjs` for the cross-module checks.
