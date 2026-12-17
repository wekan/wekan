import { distinctTaskListTitles } from './taskListTitles.js';
function timestamp(value) {
  if (!/^\d{1,15}$/.test(String(value ?? ''))) return undefined;
  const date = new Date(Number(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export function addClickUpSyncDates(data, tasks, fields = []) {
  if (!fields.includes('startDate') && !fields.includes('dueDate')) return tasks;
  const byId = new Map(data.tasks.map(task => [task.id, task]));
  return tasks.map(task => {
    const dates = {};
    for (const [field, remote] of [['startDate', 'start_date'], ['dueDate', 'due_date']]) {
      if (!fields.includes(field)) continue;
      const raw = byId.get(task.externalId)?.[remote];
      if (raw === undefined) continue;
      const date = raw === null ? '' : (typeof raw === 'string' || typeof raw === 'number') && timestamp(raw);
      if (raw !== null && !date) throw new Error(`ClickUp returned an invalid ${field === 'startDate' ? 'start' : 'due'} date.`);
      dates[field] = date;
    }
    return { ...task, ...dates };
  });
}

function customFieldValue(field) {
  const { value, type } = field;
  if (type === 'date') return { value: timestamp(value), hint: 'date' };
  if (type === 'drop_down' || type === 'labels') {
    const options = Array.isArray(field.type_config?.options) ? field.type_config.options : [];
    const optionFor = id => options.find(option => option?.id === id)
      || options.find(option => option?.orderindex !== undefined && String(option.orderindex) === String(id));
    if (type === 'drop_down') return { value: optionFor(value)?.name, hint: 'dropdown' };
    const labels = Array.isArray(value) ? value.map(id => optionFor(id)?.label) : [];
    return {
      value: labels.length && labels.every(label => typeof label === 'string') ? labels : undefined,
      hint: 'dropdownMultiSelect',
    };
  }
  if (['number', 'currency', 'emoji'].includes(type)) {
    const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
    return { value: Number.isFinite(numeric) ? numeric : undefined };
  }
  if (typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return { value };
  return {};
}

function customFieldsFor(task, index, unsupported) {
  const values = new Map();
  const types = new Map();
  const fields = Array.isArray(task.custom_fields) ? task.custom_fields : [];
  for (const [fieldIndex, field] of fields.entries()) {
    if (field?.value == null || field.value === '' || (Array.isArray(field.value) && !field.value.length)) continue;
    const name = typeof field.name === 'string' ? field.name.trim() : '';
    const { value, hint } = customFieldValue(field);
    if (!name || value === undefined || values.has(name)) {
      unsupported.push({
        path: `/tasks/${index}/custom_fields/${fieldIndex}`,
        reason: values.has(name) ? 'Duplicate ClickUp custom field name' : 'ClickUp custom field value cannot be imported',
      });
      continue;
    }
    values.set(name, value);
    if (hint) types.set(name, hint);
  }
  return { custom_fields: Object.fromEntries(values), custom_field_types: Object.fromEntries(types) };
}

function importedComments(task) {
  if (!Array.isArray(task.comments)) return [];
  return task.comments.filter(comment => typeof comment?.comment_text === 'string' && comment.comment_text.trim())
    .map(comment => ({
      ref: String(comment.id),
      text: comment.comment_text,
      author: comment.user?.email || comment.user?.username,
      date: timestamp(comment.date),
      ...(comment.parent ? { reply_to: String(comment.parent) } : {}),
    }));
}

function importedAttachments(task, index, unsupported) {
  const attachments = Array.isArray(task.attachments) ? task.attachments : [];
  return attachments.flatMap((file, fileIndex) => {
    const url = file?.url;
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      unsupported.push({
        path: `/tasks/${index}/attachments/${fileIndex}`,
        reason: 'ClickUp attachment has no usable download address',
      });
      return [];
    }
    // The common downloader validates the address and each redirect.
    // ClickUp credentials are used for the task lookup only.
    return [{ name: typeof file.title === 'string' && file.title.trim() ? file.title : 'attachment', url }];
  });
}

export const isClickUpStatusId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export function clickUpStatusChoices(list) {
  const statuses = list.statuses;
  if (!Array.isArray(statuses) || statuses.length > 1000) return null;
  const choices = new Map();
  for (const status of statuses) {
    if (!isClickUpStatusId(status?.id) || typeof status.status !== 'string' || !status.status.trim() || choices.has(status.id)) {
      return null;
    }
    choices.set(status.id, status.status.trim());
  }
  return choices;
}

export function parseClickUpApi({ list, tasks }, fields, { forSync = false } = {}) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const namesByStatus = new Map();
  const catalog = Array.isArray(list.statuses) ? list.statuses : [];
  for (const status of [...catalog, ...tasks.map(task => task.status)]) {
    if (typeof status?.id === 'string' && status.id && typeof status.status === 'string' &&
        status.status.trim() && !namesByStatus.has(status.id)) {
      namesByStatus.set(status.id, status.status.trim());
    }
  }
  const statusTitles = distinctTaskListTitles(namesByStatus);
  const choices = clickUpStatusChoices(list);
  const hints = new Map();
  const columns = new Set();
  const unsupported = [];
  const cards = tasks.map((task, index) => {
    const start = timestamp(task.start_date);
    const due = timestamp(task.due_date);
    const column = statusTitles.get(task.status?.id) || task.status?.status || 'Tasks';
    columns.add(column);
    // Whole-list reads include shared tasks. Never suggest a status filter
    // that would exclude another card in the same imported column.
    const id = task.status?.id;
    const target = choices?.has(id) && task.list?.id != null && String(task.list.id) === String(list.id) ? id : null;
    if (!hints.has(column)) hints.set(column, target);
    else if (hints.get(column) !== target) hints.set(column, null);
    return {
      ref: task.id,
      externalId: task.id,
      title: task.name,
      column_name: column,
      description: include('description') ? (task.markdown_description || task.description || '') : '',
      ...(include('subtasks') && (task.parent === null || (typeof task.parent === 'string' && task.parent))
        ? { parent_ref: task.parent } : {}),
      ...(include('labels') && Array.isArray(task.tags) ? { tags: task.tags.map(tag => tag?.name).filter(Boolean) } : {}),
      ...(include('people') && Array.isArray(task.assignees) ? {
        owner_username: task.assignees[0]?.email || task.assignees[0]?.username,
      } : {}),
      ...(include('attachments') ? { attachments: importedAttachments(task, index, unsupported) } : {}),
      ...(include('comments') ? { comments: importedComments(task) } : {}),
      ...(include('custom-fields') ? customFieldsFor(task, index, unsupported) : {}),
      ...(include('dates') ? {
        // Sync adds only selected dates via addClickUpSyncDates.
        ...(!forSync && (start || task.start_date === null) ? { startDate: start ?? '' } : {}),
        ...(!forSync && (due || task.due_date === null) ? { dueDate: due ?? '' } : {}),
        date_creation: timestamp(task.date_created), date_due: due,
        date_started: start, date_end: timestamp(task.date_closed),
      } : {}),
    };
  });
  const importStatusIds = Object.fromEntries([...hints].filter(([, id]) => id));
  return { importStatusIds, board: { name: list.name }, columns: [...columns].map(title => ({ title })), tasks: cards, unsupported };
}
