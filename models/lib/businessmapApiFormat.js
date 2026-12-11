import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';
import { importedColor } from './importedTaskPlan.js';
import { businessmapOrigin } from './apiImport/businessmapapi.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

function businessmapDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function placementNames(records) {
  const entries = Object.entries(records || {}).filter(([id, record]) =>
    /^[1-9]\d{0,14}$/.test(id) && typeof record?.name === 'string' && record.name.trim());
  const counts = new Map();
  for (const [, record] of entries) {
    const name = record.name.trim();
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return new Map(entries.map(([id, record]) => {
    const name = record.name.trim();
    return [id, counts.get(name) === 1 ? name : name + ' (' + id + ')'];
  }));
}

const plainMarkdown = value => htmlToText(value).replace(/[\\`*_[\]~<>]/g, '\\$&');

function businessmapChecklist(row, warnings, people) {
  if (!Array.isArray(row.subtasks)) return undefined;
  const items = [];
  const seen = new Set();
  for (const [index, subtask] of row.subtasks.entries()) {
    const title = typeof subtask?.description === 'string' ? htmlToText(subtask.description).trim() : '';
    if (!Number.isSafeInteger(subtask?.subtask_id) || subtask.subtask_id <= 0 ||
        seen.has(subtask.subtask_id) || !title) {
      warnings.push({ path: '/tasks/' + row.card_id + '/subtasks/' + index,
        reason: 'An invalid or repeated Businessmap subtask was skipped.' });
      continue;
    }
    seen.add(subtask.subtask_id);
    const due = businessmapDate(subtask.deadline);
    const finished = businessmapDate(subtask.finished_at);
    const validDates = (subtask.deadline == null || Boolean(due)) && (subtask.finished_at == null || Boolean(finished));
    const position = Number.isSafeInteger(subtask.position) && subtask.position >= 0
      ? subtask.position : Number.MAX_SAFE_INTEGER;
    const owner = subtask.owner_user_id;
    const ownerKey = people && Number.isSafeInteger(owner) && owner > 0 ? 'businessmap:' + owner : undefined;
    items.push({ position, validDates, hasDue: Object.hasOwn(subtask, 'deadline'),
      hasFinished: Object.hasOwn(subtask, 'finished_at'), externalId: String(subtask.subtask_id), item: { title, done: Boolean(finished), ...(due ? { due } : {}),
      ...(ownerKey ? { assignee: ownerKey, assigneeName: people.get(owner) } : {}) } });
  }
  return items.sort((a, b) => a.position - b.position);
}

function businessmapSubtaskFileLinks(row, origin, warnings) {
  const links = new Map();
  for (const subtask of Array.isArray(row.subtasks) ? row.subtasks : []) {
    if (!Array.isArray(subtask?.attachments)) continue;
    for (const file of subtask.attachments) {
      const path = file?.link;
      if (typeof path !== 'string' || !/^\/files\/[A-Za-z0-9_-]{1,250}$/.test(path)) {
        warnings.push({ path: '/tasks/' + row.card_id + '/subtasks/attachments',
          reason: 'A Businessmap subtask file link was skipped.' });
        continue;
      }
      if (!links.has(path)) {
        const name = typeof file.file_name === 'string' ? file.file_name.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '';
        const label = plainMarkdown(name || 'Attachment');
        links.set(path, '- [' + label + '](<' + origin + path + '>)');
      }
    }
  }
  return [...links.values()];
}

function businessmapCardFields(row, board) {
  const values = { 'Card ID': row.card_id };
  if (typeof row.custom_id === 'string' && row.custom_id.trim()) values['Custom Card ID'] = row.custom_id.trim();
  if (Number.isFinite(row.size)) values.Size = row.size;
  if (row.priority === null) values.Priority = 'average';
  else if (Number.isSafeInteger(row.priority) && row.priority >= 1 && row.priority <= 250) {
    values.Priority = ['critical', 'high', 'average', 'low'][Math.min(row.priority - 1, 3)];
  }
  const workflow = Number.isSafeInteger(row.workflow_id) && board.workflows?.[row.workflow_id]?.name;
  if (typeof workflow === 'string' && workflow.trim()) values['Workflow name'] = workflow.trim();
  return values;
}

const dependencyTypes = { predecessor: 'is-blocked-by', successor: 'blocks', relative: 'related-to' };

function businessmapLinks(row, cardIds, fields, warnings) {
  const wants = field => !fields?.length || fields.includes(field);
  if (!Array.isArray(row.linked_cards)) return {};
  const links = row.linked_cards;
  const path = '/tasks/' + row.card_id + '/linked_cards';
  const valid = link => Number.isSafeInteger(link?.card_id) && link.card_id > 0 &&
    link.card_id !== row.card_id && (Object.hasOwn(dependencyTypes, link.link_type) ||
      link.link_type === 'parent' || link.link_type === 'child');
  if (!links.every(valid)) {
    warnings.push({ path, reason: 'Businessmap relationships were only partly read.' });
    return {};
  }
  const parents = [...new Set(links.filter(link => link.link_type === 'parent').map(link => link.card_id))];
  const parent = parents[0];
  const parentKnown = parents.length <= 1 && (parent === undefined || cardIds.has(parent));
  if (wants('subtasks') && !parentKnown) {
    warnings.push({ path, reason: 'The Businessmap parent is outside this import or there is more than one parent.' });
  }
  const dependencies = [];
  if (wants('dependencies')) {
    const seen = new Set();
    for (const link of links) {
      if (!Object.hasOwn(dependencyTypes, link.link_type)) continue;
      const key = link.link_type + ':' + link.card_id;
      if (seen.has(key)) continue;
      seen.add(key);
      dependencies.push({ ref: String(link.card_id), type: dependencyTypes[link.link_type] });
    }
  }
  return {
    ...(wants('subtasks') && parentKnown ? { parent_ref: parent === undefined ? null : String(parent) } : {}),
    ...(wants('dependencies') ? { dependencies } : {}),
  };
}

export function parseBusinessmapApi(document, fields) {
  const { board, tasks: rows } = document || {};
  if (document?.businessmapApi !== true || !Number.isSafeInteger(board?.board_id) ||
      typeof board.name !== 'string' || !Array.isArray(rows)) throw new Error('Invalid Businessmap document');
  const attachmentOrigin = (!fields?.length || (fields.includes('attachments') && fields.includes('description')))
    ? businessmapOrigin(document.attachmentOrigin) : undefined;
  const includeChecklists = !fields?.length || fields.includes('checklists');
  const people = !fields?.length || fields.includes('people')
    ? new Map((Array.isArray(document.people) ? document.people : []).map(user => [user?.id, user?.name])) : null;
  const columns = placementNames(board.columns);
  const lanes = placementNames(board.lanes);
  const tags = new Map((Array.isArray(document.tags) ? document.tags : []).flatMap(tag =>
    Number.isSafeInteger(tag?.tag_id) && typeof tag.label === 'string' && tag.label.trim()
      ? [[tag.tag_id, { name: tag.label.trim(), ...(/^[a-f0-9]{6}$/i.test(tag.color) ? { color: '#' + tag.color.toLowerCase() } : {}) }]]
      : []));
  const warnings = document.archivedUnavailable ? [{
    path: '/tasks', reason: 'Businessmap did not allow reading archived cards.',
  }] : [];
  const ids = new Set();
  const positions = new Map();
  const cardIds = new Set(rows.map(row => row?.card_id));
  const tasks = rows.map(row => {
    if (!Number.isSafeInteger(row?.card_id) || row.card_id <= 0 || ids.has(row.card_id) ||
        row.board_id !== board.board_id || typeof row.title !== 'string' || !row.title.trim()) {
      throw new Error('Invalid Businessmap card');
    }
    ids.add(row.card_id);
    const id = String(row.card_id);
    const archived = row.archived === true;
    const column = columns.get(String(archived ? row.last_column_id : row.column_id)) || 'Imported';
    const lane = lanes.get(String(archived ? row.last_lane_id : row.lane_id)) || 'Default';
    if (!positions.has(column)) positions.set(column, new Map());
    const lanesInColumn = positions.get(column);
    if (!lanesInColumn.has(lane)) lanesInColumn.set(lane, new Map());
    lanesInColumn.get(lane).set(id, Number.isSafeInteger(row.position) && row.position >= 0
      ? row.position : Number.MAX_SAFE_INTEGER);
    const owner = people && Number.isSafeInteger(row.owner_user_id) && row.owner_user_id > 0
      ? 'businessmap:' + row.owner_user_id : undefined;
    const color = importedColor(row.color);
    const blocked = row.is_blocked === 1;
    const customFields = !fields?.length || fields.includes('custom-fields') ? businessmapCardFields(row, board) : {};
    const due = businessmapDate(row.deadline);
    const created = businessmapDate(row.created_at);
    const subtasks = includeChecklists ? businessmapChecklist(row, warnings, people) : undefined;
    const expectedSubtasks = Number.isSafeInteger(row.finished_subtask_count) && Number.isSafeInteger(row.unfinished_subtask_count)
      ? row.finished_subtask_count + row.unfinished_subtask_count : undefined;
    const completeSubtasks = subtasks && subtasks.length === row.subtasks.length && subtasks.every(subtask => subtask.validDates) &&
      (expectedSubtasks === undefined || subtasks.length === expectedSubtasks);
    if (!completeSubtasks && (subtasks || (includeChecklists && expectedSubtasks > 0))) warnings.push({
      path: '/tasks/' + id + '/subtasks', reason: 'Businessmap subtasks were only partly read.',
    });
    const complete = [4, 5].includes(row.section);
    const cardTags = Array.isArray(row.tag_ids) ? [...new Set(row.tag_ids)].map(id => tags.get(id)) : undefined;
    if (cardTags?.some(tag => !tag)) warnings.push({
      path: '/tasks/' + id + '/tag_ids', reason: 'One or more Businessmap tags were unavailable.',
    });
    const files = attachmentOrigin ? businessmapSubtaskFileLinks(row, attachmentOrigin, warnings) : [];
    const description = typeof row.description === 'string'
      ? plainMarkdown(row.description) : undefined;
    if (row.commentsUnavailable) warnings.push({
      path: '/tasks/' + id + '/comments', reason: 'Businessmap comments were unavailable or only partly read.',
    });
    const comments = Array.isArray(row.comments) ? row.comments.flatMap(comment =>
      Number.isSafeInteger(comment?.comment_id) && comment.comment_id > 0 ? [{
        externalId: 'businessmap:' + comment.comment_id,
        text: typeof comment.text === 'string' ? plainMarkdown(comment.text) : '',
        date: businessmapDate(comment.created_at),
      }] : []) : undefined;
    return {
      externalId: id, ref: id, title: row.title.trim(),
      ...businessmapLinks(row, cardIds, fields, warnings),
      column_name: column, swimlane_name: lane,
      ...(archived ? { archived: true } : {}),
      ...(owner ? { owner_id: owner, owner_name: people.get(row.owner_user_id) } : {}),
      ...(color ? { color } : {}),
      ...(blocked ? { blocked, blocked_reason: row.block_reason?.comment } : {}),
      ...(Object.keys(customFields).length ? { custom_fields: customFields } : {}),
      ...(comments ? { comments } : {}),
      ...(subtasks?.length ? { checklists: [{ title: 'Subtasks', items: subtasks.map(({ item }) => item) }] } : {}),
      ...(completeSubtasks ? { businessmapSubtasks: subtasks.map(({ externalId, item, hasDue, hasFinished }, sort) => ({
        externalId, title: item.title, sort,
        ...(hasFinished ? { isFinished: item.done } : {}),
        ...(hasDue ? { dueAt: item.due ?? null } : {}),
      })) } : {}),
      ...(cardTags?.every(Boolean) ? { tags: cardTags } : {}),
      ...(description !== undefined || files.length ? {
        description: files.length ? [description, files.join('\n')].filter(Boolean).join('\n\n') : description,
      } : {}),
      ...(due ? { date_due: due, dueDate: due } : row.deadline === null ? { dueDate: '' } : {}),
      ...(created ? { date_creation: created } : {}),
      ...([1, 2, 3, 4, 5].includes(row.section) ? { due_complete: complete, dueComplete: complete } : {}),
    };
  });
  const byId = new Map(tasks.map(task => [task.externalId, task]));
  const orderedTasks = [...positions.values()].flatMap(lanesInColumn =>
    [...lanesInColumn.values()].flatMap(items =>
      [...items].sort((a, b) => a[1] - b[1]).map(([id]) => byId.get(id))));
  const description = (!fields?.length || fields.includes('description')) && typeof board.description === 'string'
    ? plainMarkdown(board.description) : undefined;
  return { board: { name: board.name.trim(), ...(description ? { description } : {}) },
    columns: [...new Set([...columns.values(), ...tasks.map(task => task.column_name)])].map(title => ({ title })),
    swimlanes: [...new Set([...lanes.values(), ...tasks.map(task => task.swimlane_name)])].map(name => ({ name })), tasks: orderedTasks, warnings };
}
