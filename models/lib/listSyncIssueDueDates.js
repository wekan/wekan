function addIssueDueDates(type, raw, tasks, syncField = 'dueDate') {
  const jira = type === 'jira';
  const issues = jira ? raw.issues : raw._embedded.elements;
  const dates = new Map();
  for (const issue of issues) {
    // OpenProject milestones expose "date" instead of "dueDate", including null.
    const fields = jira ? issue.fields : issue;
    const field = jira ? 'duedate' : syncField === 'dueDate' && Object.hasOwn(issue, 'date') ? 'date' : syncField;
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
