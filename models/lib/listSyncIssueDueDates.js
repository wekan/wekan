function addIssueDueDates(type, raw, tasks, syncField = 'dueDate') {
  const jira = type === 'jira';
  const redmine = type === 'redmineapi';
  const issues = type === 'openproject' ? raw._embedded.elements : raw.issues;
  const dates = new Map();
  for (const issue of issues) {
    // OpenProject milestones expose "date" instead of "dueDate", including null.
    const fields = jira ? issue.fields : issue;
    let field = syncField;
    if (jira) field = 'duedate';
    else if (redmine) field = syncField === 'startDate' ? 'start_date' : 'due_date';
    else if (type === 'openproject' && syncField === 'dueDate' && Object.hasOwn(issue, 'date')) field = 'date';
    const date = fields?.[field];
    if (date === undefined) continue;
    if (date !== null) {
      const epoch = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
      if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== date) {
        throw new Error(`The issue tracker returned an invalid ${syncField === 'dueDate' ? 'due' : 'start'} date.`);
      }
    }
    dates.set(String(jira ? issue.key : issue.id), date ?? '');
  }
  return tasks.map(task => dates.has(String(task.externalId))
    ? { ...task, [syncField]: dates.get(String(task.externalId)) } : task);
}

module.exports = { addIssueDueDates };
