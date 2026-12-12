'use strict';

const { readFileSync } = require('node:fs');
const { validateJiraEstimateMapping } = require('../models/lib/jiraEstimateMapping');
const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
const { validJiraResolutionTimestamp } = require('../models/lib/jiraSyncTextFields');
const { normalizeScrumTransfer } = require('../models/lib/scrumTransfer');

function compareJiraSprintReport(document, expected) {
  const sprintId = expected?.sprintId;
  if (!Array.isArray(document?.issues) || (typeof sprintId !== 'string' && !Number.isSafeInteger(sprintId)) ||
      !/^[1-9]\d{0,15}$/.test(sprintId)) {
    throw new Error('Provide a Jira issue export and an expected report with a numeric sprintId.');
  }
  const mapping = validateJiraEstimateMapping(document);
  const estimate = mapping ? { sourceId: 'jira-estimate', unit: mapping.estimateUnit, mapping } : null;
  const { transfer } = jiraScrumPlanning(document, { estimate });
  if (transfer) normalizeScrumTransfer(transfer);
  const sprint = transfer?.sprints.find(row => row.provenance?.recordId === String(sprintId));
  if (!sprint || sprint.state !== 'closed') throw new Error('The Jira export did not reconstruct the selected closed sprint.');

  return ['start', 'close'].map(boundary => {
    const wanted = expected[boundary];
    if (!validJiraResolutionTimestamp(wanted?.at) || !wanted.issues || Array.isArray(wanted.issues) ||
        typeof wanted.issues !== 'object') {
      throw new Error('Provide a timestamp with a timezone and an issue map for each sprint boundary.');
    }
    const snapshot = sprint[boundary + 'Snapshot'];
    if (!snapshot) throw new Error('The selected sprint has no ' + boundary + ' snapshot.');
    const cards = new Map(snapshot.cards.map(card => [card.cardId, card]));
    const keys = Object.keys(wanted.issues);
    const missing = keys.filter(key => !cards.has(key));
    const extra = [...cards.keys()].filter(key => !Object.hasOwn(wanted.issues, key));
    const different = keys.filter(key => {
      const row = wanted.issues[key];
      const estimateProvided = row && Object.hasOwn(row, 'estimate');
      if (typeof row?.done !== 'boolean' || (estimateProvided && row.estimate !== null &&
          (!Number.isFinite(row.estimate) || row.estimate < 0))) {
        throw new Error('Expected issue entries need a boolean done value and may provide a nonnegative estimate or null.');
      }
      const card = cards.get(key);
      return card && (card.done !== row.done || (estimateProvided && card.estimate !== row.estimate));
    });
    return { boundary, timestampMatches: Date.parse(wanted.at) === new Date(snapshot.at).getTime(), missing, extra, different };
  });
}

module.exports = { compareJiraSprintReport };

if (require.main === module) {
  try {
    const [exportPath, reportPath] = process.argv.slice(2);
    if (!exportPath || !reportPath || process.argv.length !== 4) {
      throw new Error('Usage: node releases/compare-jira-sprint-report.cjs JIRA_EXPORT.json EXPECTED_REPORT.json');
    }
    const read = file => JSON.parse(readFileSync(file, 'utf8'));
    const result = compareJiraSprintReport(read(exportPath), read(reportPath));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.some(row => !row.timestampMatches || row.missing.length ||
      row.extra.length || row.different.length) ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
