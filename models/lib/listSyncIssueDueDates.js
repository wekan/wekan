function isCalendarDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const epoch = Date.parse(date);
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === date;
}

// Compare validated timestamps without losing digits beyond milliseconds.
function sameTimestampInstant(actual, expected) {
  const fraction = value => (value.match(/\.(\d+)/)?.[1] || '').padEnd(9, '0');
  return Date.parse(actual) === Date.parse(expected) && fraction(actual) === fraction(expected);
}

function addIssueDueDates(type, raw, tasks, syncField = 'dueDate') {
  const jira = type === 'jira';
  const redmine = type === 'redmineapi';
  const issues = type === 'openproject' ? raw._embedded.elements : raw.issues;
  const dates = new Map();
  for (const issue of issues) {
    // OpenProject milestones expose "date" instead of "dueDate", including null.
    const fields = jira ? issue.fields : issue;
    let field = syncField;
    if (jira) {
      field = syncField === 'startDate' ? raw.jiraStartDateFieldId : 'duedate';
      if (syncField === 'startDate' && !/^customfield_[1-9]\d{0,15}$/.test(field || '')) continue;
    }
    else if (redmine) field = syncField === 'startDate' ? 'start_date' : 'due_date';
    else if (type === 'openproject' && Object.hasOwn(issue, 'date')) {
      if (syncField === 'startDate') {
        dates.set(String(issue.id), '');
        continue;
      }
      field = 'date';
    }
    const date = fields?.[field];
    if (date === undefined) continue;
    if (date !== null && !isCalendarDate(date)) {
      throw new Error(`The issue tracker returned an invalid ${syncField === 'dueDate' ? 'due' : 'start'} date.`);
    }
    dates.set(String(jira ? issue.key : issue.id), date ?? '');
  }
  return tasks.map(task => dates.has(String(task.externalId))
    ? { ...task, [syncField]: dates.get(String(task.externalId)),
      ...(jira && syncField === 'startDate' ? { startDateMapping: raw.jiraStartDateFieldId } : {}) } : task);
}

function asanaDate(task, field) {
  const time = task?.[`${field}_at`];
  const day = task?.[`${field}_on`];
  if (time != null) {
    if (typeof time === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|\+00:00)$/.test(time) &&
        isCalendarDate(time.slice(0, 10))) return new Date(time).toISOString();
  } else if (day != null) {
    if (isCalendarDate(day)) return `${day}T00:00:00.000Z`;
  } else {
    // A partial response does not tell us whether its missing half has a date.
    return time === null && day === null ? '' : undefined;
  }
  throw new Error(`Asana returned an invalid ${field} date.`);
}

function addAsanaSyncDates(raw, tasks, fields = []) {
  if (!fields.includes('startDate') && !fields.includes('dueDate')) return tasks;
  const byId = new Map(raw.data.map(task => [task?.gid, task]));
  return tasks.map(task => {
    const dates = {};
    for (const field of ['start', 'due']) {
      if (!fields.includes(`${field}Date`)) continue;
      const value = asanaDate(byId.get(task.externalId), field);
      if (value !== undefined) dates[`${field}Date`] = value;
    }
    return { ...task, ...dates };
  });
}

function todoistDate(value, label) {
  if (typeof value === 'string' && isCalendarDate(value.slice(0, 10))) {
    const day = value.slice(0, 10);
    if (value === day) return `${day}T00:00:00.000Z`;
    if (label === 'scheduled' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(value)) {
      // A floating time has no single UTC instant. Use its calendar date.
      if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return `${day}T00:00:00.000Z`;
      const epoch = Date.parse(value);
      if (Number.isFinite(epoch)) return new Date(epoch).toISOString();
    }
  }
  throw new Error(`Todoist returned an invalid ${label} date.`);
}

function addTodoistSyncDates(raw, tasks, fields = []) {
  if (!fields.includes('startDate') && !fields.includes('dueDate')) return tasks;
  const byId = new Map(raw.tasks.map(task => [task?.id, task]));
  return tasks.map(task => {
    const current = byId.get(task.externalId);
    // A project discussion is a synthetic card and has no dates.
    if (!current || current.deadline === undefined) return task;
    const dates = {};
    if (fields.includes('dueDate') && (current.deadline !== null || current.due !== undefined)) {
      dates.dueDate = current.deadline !== null ? todoistDate(current.deadline?.date, 'deadline')
        : current.due === null ? '' : todoistDate(current.due?.datetime ?? current.due?.date, 'scheduled');
    }
    if (fields.includes('startDate') && (current.deadline === null || current.due !== undefined)) {
      dates.startDate = current.deadline === null || current.due === null
        ? '' : todoistDate(current.due?.datetime ?? current.due?.date, 'scheduled');
    }
    return { ...task, ...dates };
  });
}

// Graph and Businessmap report instants. Reject calendar rollovers and
// zone-less values before Date.parse can interpret them as local time.
function zonedTimestamp(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? value : undefined;
}

module.exports = { isCalendarDate, zonedTimestamp, sameTimestampInstant, addIssueDueDates, addAsanaSyncDates, addTodoistSyncDates };
