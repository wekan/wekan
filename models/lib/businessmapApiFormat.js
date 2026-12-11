import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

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

export function parseBusinessmapApi(document) {
  const { board, tasks: rows } = document || {};
  if (document?.businessmapApi !== true || !Number.isSafeInteger(board?.board_id) ||
      typeof board.name !== 'string' || !Array.isArray(rows)) throw new Error('Invalid Businessmap document');
  const columns = placementNames(board.columns);
  const lanes = placementNames(board.lanes);
  const tags = new Map((Array.isArray(document.tags) ? document.tags : []).flatMap(tag =>
    Number.isSafeInteger(tag?.tag_id) && typeof tag.label === 'string' && tag.label.trim()
      ? [[tag.tag_id, { name: tag.label.trim(), ...(/^[a-f0-9]{6}$/i.test(tag.color) ? { color: '#' + tag.color.toLowerCase() } : {}) }]]
      : []));
  const warnings = [];
  const ids = new Set();
  const tasks = rows.map(row => {
    if (!Number.isSafeInteger(row?.card_id) || row.card_id <= 0 || ids.has(row.card_id) ||
        row.board_id !== board.board_id || typeof row.title !== 'string' || !row.title.trim()) {
      throw new Error('Invalid Businessmap card');
    }
    ids.add(row.card_id);
    const id = String(row.card_id);
    const due = businessmapDate(row.deadline);
    const created = businessmapDate(row.created_at);
    const complete = [4, 5].includes(row.section);
    const cardTags = Array.isArray(row.tag_ids) ? [...new Set(row.tag_ids)].map(id => tags.get(id)) : undefined;
    if (cardTags?.some(tag => !tag)) warnings.push({
      path: '/tasks/' + id + '/tag_ids', reason: 'One or more Businessmap tags were unavailable.',
    });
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
      column_name: columns.get(String(row.column_id)) || 'Imported',
      swimlane_name: lanes.get(String(row.lane_id)) || 'Default',
      ...(comments ? { comments } : {}),
      ...(cardTags?.every(Boolean) ? { tags: cardTags } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(due ? { date_due: due, dueDate: due } : row.deadline === null ? { dueDate: '' } : {}),
      ...(created ? { date_creation: created } : {}),
      ...([1, 2, 3, 4, 5].includes(row.section) ? { due_complete: complete, dueComplete: complete } : {}),
    };
  });
  return { board: { name: board.name.trim() },
    columns: [...new Set([...columns.values(), ...tasks.map(task => task.column_name)])].map(title => ({ title })),
    swimlanes: [...new Set([...lanes.values(), ...tasks.map(task => task.swimlane_name)])].map(name => ({ name })), tasks, warnings };
}
