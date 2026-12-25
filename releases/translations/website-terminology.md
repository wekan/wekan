# Translating wekan.fi documentation

Maintain shared labels in `imports/i18n/data`. Use `imports/i18n/docs/<locale>.json`
for documentation prose and context-specific meanings. Each entry maps one
complete English text node to plain text. Collapse whitespace and keep links
as separate nodes. Use the rendered page URL including its trailing slash
for a local translation, or `*` for all guides. For example, “Press” on
`/docs/` links to press coverage. Elsewhere it can be a keyboard instruction.

The browser looks up the page, then the documentation glossary, then the
shared catalog. Unmatched text stays in English. To check a change, run
`python3 releases/translations/sync-website.py` from WeKan, build wekan.fi
and run its website translation tests. Release All performs the same copy.

## Finnish terms

| English | Finnish | Meaning in WeKan |
| --- | --- | --- |
| board | taulu | A collection of work items |
| list | lista | A column shared by all swimlanes on a board |
| swimlane | uimarata | A horizontal grouping of cards |
| card | kortti | An individual work item |
| label | tunniste | A tag used for grouping and filtering |
| WIP limit | keskeneräisen työn raja | Maximum number of started, unfinished items |
| cycle time | työn läpimenoaika | From starting work to finishing it |
| lead time | toimitusaika | From the request to delivery |
| throughput | valmistuneita tehtäviä aikayksikössä | Number of completed items per unit of time |

Check the [WeKan chart definitions](https://wekan.fi/docs/Features/Board-Header/Board-Views/Charts/)
for each metric's exact endpoints. Compare the [Kanban Guide](https://kanbanguides.org/the-kanban-guide/)
and its [translations](https://kanbanguides.org/the-kanban-guide/translations/)
with [Lapland UAS material on Kanban](https://www.tequ.fi/fi/lesson/1-2-tuotekehityksen-prosessi-ja-ketteria-tuotekehitysmenetelmia/).
For examples of labels in context, see [Kanboard](https://github.com/kanboard/kanboard/blob/main/app/Locale/fi_FI/translations.php)
and [Nextcloud Deck](https://github.com/nextcloud/deck/blob/main/l10n/fi.json).
Prefer the existing WeKan label for a control. Check technical vocabulary
in [TEPA](https://termipankki.fi/tepa/fi/) and [Microsoft Terminology](https://learn.microsoft.com/en-us/globalization/reference/microsoft-terminology).
