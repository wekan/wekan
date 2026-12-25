// Planka, read from its REST API (models/lib/apiImport/planka.js): the board
// answer of GET /api/boards/:id and each card's comments, as the generalized
// importer's normalized board. Plain JavaScript without Meteor, so
// tests/plankaApiImport.test.cjs runs it in Node.
//
// input: { planka: { item: board, included: { users, labels, lists, cards,
//          cardMemberships, cardLabels, taskLists?, tasks, attachments, ... } },
//          comments: { [cardId]: [{ text, userId, createdAt }] },
//          commentUsers?: { [userId]: { username, name } } }
//
// Planka v1 and v2 differ in a few names, and both are read:
//   due done   v1 card.isDueDateCompleted     v2 card.isDueCompleted
//   tasks      v1 task.cardId                 v2 task.taskListId -> taskList.cardId
//   lists      v1 all shown                   v2 type active | closed | archive | trash
//   v2 custom fields (customFieldGroups, customFields, customFieldValues)
//              -> custom fields; the stopwatch total -> spent time
// Cards of the v2 archive list are imported archived, in the list they came
// from (prevListId) or the first list; cards in the trash are not imported.

import { assigneeEmailSnapshots } from './notionSyncMembers.js';

export const MAX_PLANKA_CARDS = 20000;
const DEFAULT_SWIMLANE = 'Default';
const SHOWN_LIST_TYPES = ['active', 'closed'];

// Planka's label colors (server/api/models/Label.js) and the WeKan color
// closest to each; the rest keep the hex Planka draws them with
// (client/src/styles.module.scss). silver-glint and pirate-gold are
// gradients there.
const PLANKA_LABEL_COLORS = {
  'muddy-grey': 'gray', 'autumn-leafs': 'gold', 'morning-sky': 'sky', 'antique-blue': '#6c99bb',
  'egg-yellow': 'yellow', 'desert-sand': '#fad371', 'dark-granite': 'gray', 'fresh-salad': '#ced85e',
  'lagoon-blue': 'blue', 'midnight-blue': 'blue', 'light-orange': 'orange', 'pumpkin-orange': 'orange',
  'light-concrete': 'silver', 'sunny-grass': '#beca02', 'navy-blue': 'blue', 'lilac-eyes': 'slateblue',
  'apricot-red': 'red', 'orange-peel': 'orange', 'silver-glint': 'silver', 'bright-moss': 'green',
  'deep-ocean': 'navy', 'summer-sky': 'sky', 'berry-red': 'red', 'light-cocoa': 'saddlebrown',
  'grey-stone': 'silver', 'tank-green': '#8aa177', 'coral-green': '#2b6a6c', 'sugar-plum': 'slateblue',
  'pink-tulip': 'pink', 'shady-rust': 'saddlebrown', 'wet-rock': '#83949b', 'wet-moss': 'darkgreen',
  'turquoise-sea': '#00858a', 'lavender-fields': 'plum', 'piggy-red': 'pink', 'light-mud': '#c7a57a',
  'gun-metal': 'black', 'modern-green': 'lime', 'french-coast': '#00b4b1', 'sweet-lilac': 'purple',
  'red-burgundy': 'crimson', 'pirate-gold': 'gold',
};

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
const id = value => text(value).trim();
const array = value => (Array.isArray(value) ? value.filter(isObject) : []);
const byPosition = (a, b) => (Number(a.position) || 0) - (Number(b.position) || 0);

function isoDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function addPlankaSyncDueDates(board, tasks) {
  const dates = new Map();
  for (const card of board.included.cards) {
    if (card?.dueDate === undefined) continue;
    const value = card.dueDate;
    const date = isoDate(value);
    if (date === undefined || (value !== null && (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)))) {
      throw new Error('Planka returned an invalid due date');
    }
    dates.set(id(card.id), date ?? '');
  }
  return tasks.map(task => dates.has(task.externalId) ? { ...task, dueDate: dates.get(task.externalId) } : task);
}

export function plankaDueCompleteField(card) {
  if (!card) return;
  if (Object.hasOwn(card, 'isDueCompleted')) return 'isDueCompleted';
  if (Object.hasOwn(card, 'isDueDateCompleted')) return 'isDueDateCompleted';
}

export function addPlankaSyncDueComplete(board, tasks) {
  const cards = new Map(board.included.cards.map(card => [id(card.id), card]));
  return tasks.map(task => {
    const card = cards.get(task.externalId);
    const field = card && plankaDueCompleteField(card);
    const value = field && card[field];
    return typeof value === 'boolean' || value === null ? { ...task, dueComplete: value === true } : task;
  });
}

export function plankaSyncLabelState(board) {
  const { labels, cardLabels, cards } = board.included;
  if (!Array.isArray(labels) || !Array.isArray(cardLabels) || !Array.isArray(cards)) return;
  const byId = new Map(labels.map(label => [id(label?.id), text(label?.name).trim() || text(label?.color).trim()]));
  const cardIds = new Set(cards.map(card => id(card?.id)));
  if (byId.has('') || byId.size !== labels.length || [...byId.values()].some(name => !name) ||
      cardIds.has('') || cardIds.size !== cards.length ||
      cardLabels.some(link => !byId.has(id(link?.labelId)) || !cardIds.has(id(link?.cardId)))) return;
  const catalog = [...byId].map(([id, name]) => ({ id, name }));
  const attached = new Map([...cardIds].map(cardId => [cardId, []]));
  for (const link of cardLabels) {
    const labelId = id(link.labelId);
    attached.get(id(link.cardId)).push({ id: labelId, name: byId.get(labelId) });
  }
  return { catalog, attached };
}

export function addPlankaSyncLabels(board, tasks) {
  const state = plankaSyncLabelState(board);
  if (!state) return tasks;
  return tasks.map(task => ({
    ...task, plankaLabelState: state.attached.get(task.externalId),
    plankaLabels: task.tags.map(tag => tag.name),
  }));
}

// A running stopwatch or an unrecognized response cannot serve as a
// comparison baseline for a local spent-time edit.
export function plankaStoppedSeconds(stopwatch) {
  if (stopwatch === null) return 0;
  if (!isObject(stopwatch) || stopwatch.startedAt !== null ||
      !Number.isSafeInteger(stopwatch.total) || stopwatch.total < 0) return undefined;
  return stopwatch.total;
}

export function addPlankaSyncSpentTime(board, tasks) {
  const values = new Map(board.included.cards.map(card => [id(card.id), plankaStoppedSeconds(card.stopwatch)]));
  return tasks.map(task => {
    const seconds = values.get(task.externalId);
    return seconds === undefined ? task : { ...task, spentTime: seconds / 3600 };
  });
}

export function plankaStopwatchForHours(local) {
  if (!Number.isFinite(local) || local < 0) return undefined;
  const total = Math.round(local * 3600);
  // Preserve the local value when this provider cannot represent it exactly
  // enough to reconcile the acknowledgement as the same edit.
  if (!Number.isSafeInteger(total) || total / 3600 !== local) return undefined;
  return { startedAt: null, total };
}

function readInput(input) {
  if (typeof input === 'string') {
    try { return JSON.parse(input); } catch (error) { throw new Error('Planka data is not valid JSON'); }
  }
  return input;
}

// A Planka label color as a WeKan label color, or undefined.
export function plankaLabelColor(value) {
  return PLANKA_LABEL_COLORS[text(value).trim().toLowerCase()];
}

export function plankaMemberSnapshots(raw, boardId) {
  const { item, included } = raw?.planka || {};
  if (id(item?.id) !== boardId || !Array.isArray(included?.cards) ||
      !Array.isArray(included.cardMemberships)) return undefined;
  const users = new Map();
  for (const user of array(included.users)) {
    const userId = id(user?.id);
    if (userId) users.set(userId, users.has(userId) ? undefined : user);
  }
  const membersByCard = new Map();
  for (const membership of included.cardMemberships) {
    const cardId = id(membership?.cardId);
    // Without a card ID the omitted association could belong to any card.
    if (!cardId) return undefined;
    if (!membersByCard.has(cardId)) membersByCard.set(cardId, []);
    membersByCard.get(cardId).push(users.get(id(membership.userId)));
  }
  const cards = included.cards.map(card => ({ id: id(card?.id) }));
  if (cards.some(card => !card.id) || new Set(cards.map(card => card.id)).size !== cards.length) return undefined;
  return assigneeEmailSnapshots(cards, 'id', card => membersByCard.get(card.id) || []);
}

export function parsePlankaApi(input, selection) {
  const selected = field => !Array.isArray(selection) || !selection.length || selection.includes(field);
  const data = readInput(input);
  if (!isObject(data) || !isObject(data.planka)) throw new Error('Planka data must be an object with the board answer as "planka"');
  const { item: board, included } = data.planka;
  if (!isObject(board) || !isObject(included)) throw new Error('Planka board answer needs "item" and "included"');
  if (!Array.isArray(included.lists) || !Array.isArray(included.cards)) throw new Error('Planka board answer needs lists and cards');
  if (included.cards.length > MAX_PLANKA_CARDS) throw new Error(`Planka board has more than ${MAX_PLANKA_CARDS} cards`);
  const unsupported = [];
  const comments = isObject(data.comments) ? data.comments : {};
  const commentUsers = isObject(data.commentUsers) ? data.commentUsers : {};

  const users = new Map(array(included.users).map(user => [id(user.id), user]));
  // The manual mapper can display a name or email when a login is
  // missing. Never use those fallbacks to match a local account.
  const unverifiedNames = new Set();
  const username = userId => {
    const user = users.get(id(userId)) || commentUsers[id(userId)];
    if (!user) return '';
    const login = text(user.username).trim();
    if (login) return login;
    const fallback = text(user.email).trim() || text(user.name).trim();
    if (fallback) unverifiedNames.add(fallback);
    return fallback;
  };
  const displayName = userId => {
    const user = users.get(id(userId)) || commentUsers[id(userId)];
    return user ? text(user.name).trim() : '';
  };

  // Lists: v2's archive and trash lists are not columns.
  const columns = [];
  const columnOf = new Map();
  const targets = new Map();
  const archiveIds = new Set();
  const trashIds = new Set();
  const lists = array(included.lists).slice().sort(byPosition);
  for (const list of lists) {
    const type = text(list.type);
    if (type === 'archive') { archiveIds.add(id(list.id)); continue; }
    if (type === 'trash') { trashIds.add(id(list.id)); continue; }
    if (type && !SHOWN_LIST_TYPES.includes(type)) {
      unsupported.push({ path: `/lists/${id(list.id)}`, reason: `Planka list type "${type}" is not known; it is imported as a list` });
    }
    const base = text(list.name).trim() || 'Untitled';
    let title = base;
    for (let n = 2; columns.includes(title); n += 1) title = `${base} (${n})`;
    if (title !== base) unsupported.push({ path: `/lists/${id(list.id)}/name`, reason: `Planka has two lists named "${base}"; this one is imported as "${title}"` });
    columns.push(title);
    const key = id(list.id);
    columnOf.set(key, title);
    if (/^[A-Za-z0-9_-]{1,64}$/.test(key) && (!type || SHOWN_LIST_TYPES.includes(type)) &&
        (list.boardId === undefined || id(list.boardId) === id(board.id))) {
      targets.set(key, targets.has(key) ? null : title);
    }
  }

  const labels = new Map(array(included.labels).map(label => [id(label.id), label]));
  const labelsOf = new Map();
  for (const link of array(included.cardLabels)) {
    const label = labels.get(id(link.labelId));
    if (!label) continue;
    if (!labelsOf.has(id(link.cardId))) labelsOf.set(id(link.cardId), []);
    labelsOf.get(id(link.cardId)).push(label);
  }
  const membersOf = new Map();
  for (const link of array(included.cardMemberships)) {
    const name = username(link.userId);
    if (!name) continue;
    if (!membersOf.has(id(link.cardId))) membersOf.set(id(link.cardId), []);
    membersOf.get(id(link.cardId)).push(name);
  }
  // Checklists: v2's task lists, or v1's tasks straight on the card as one.
  const checklistsOf = new Map();
  const taskLists = new Map(array(included.taskLists).filter(isObject).map(taskList => [id(taskList.id), taskList]));
  const tasksIn = new Map();
  for (const task of array(included.tasks).filter(isObject).sort(byPosition)) {
    const key = task.taskListId != null ? `list:${id(task.taskListId)}` : `card:${id(task.cardId)}`;
    if (!tasksIn.has(key)) tasksIn.set(key, []);
    const title = text(task.name).trim();
    const assignee = username(task.assigneeUserId);
    const linkedCard = id(task.linkedCardId);
    if (title) tasksIn.get(key).push({ title, done: task.isCompleted === true,
      ...(assignee && selected('people') ? { assignee } : {}), ...(linkedCard ? { linkedCard } : {}) });
  }
  const addChecklist = (cardId, title, items) => {
    if (!selected('checklists')) return;
    if (!checklistsOf.has(cardId)) checklistsOf.set(cardId, []);
    checklistsOf.get(cardId).push({ title, items: items || [] });
  };
  for (const taskList of [...taskLists.values()].sort(byPosition)) {
    addChecklist(id(taskList.cardId), text(taskList.name).trim() || 'Tasks', tasksIn.get(`list:${id(taskList.id)}`));
  }
  for (const [key, items] of tasksIn) {
    if (key.startsWith('card:')) addChecklist(key.slice(5), 'Tasks', items);
  }

  const tasks = [];
  let trashed = 0;
  let archivedWithoutList = false;
  const cards = array(included.cards).slice().sort(byPosition);
  // Planka 2's custom fields: a value names its field, and the field its
  // group. A value is the card's custom field of the field's name - "Group:
  // Field" when the board has fields of the same name in two groups.
  const groups = new Map(array(included.customFieldGroups).map(group => [id(group.id), text(group.name).trim()]));
  const fields = new Map(array(included.customFields).map(field => [id(field.id), field]));
  const nameCount = new Map();
  for (const field of fields.values()) {
    const name = text(field.name).trim();
    if (name) nameCount.set(name, (nameCount.get(name) || 0) + 1);
  }
  const fieldValuesOf = new Map();
  let unnamedValues = 0;
  for (const value of array(included.customFieldValues)) {
    const field = fields.get(id(value.customFieldId));
    const name = field && text(field.name).trim();
    const content = text(value.content).trim();
    if (!content) continue;
    if (!name) { unnamedValues += 1; continue; }
    const group = groups.get(id(value.customFieldGroupId || field.customFieldGroupId));
    const key = nameCount.get(name) > 1 && group ? `${group}: ${name}` : name;
    const card = id(value.cardId);
    if (!fieldValuesOf.has(card)) fieldValuesOf.set(card, {});
    fieldValuesOf.get(card)[key] = content;
  }

  for (const card of cards) {
    const cardId = id(card.id);
    const listId = id(card.listId);
    const at = `/cards/${cardId}`;
    if (trashIds.has(listId)) { trashed += 1; continue; }
    const archived = archiveIds.has(listId);
    let column = columnOf.get(archived ? id(card.prevListId) : listId);
    if (!column) {
      if (!archived) { unsupported.push({ path: at, reason: 'a Planka card whose list is not on the board is not imported' }); continue; }
      column = columns[0];
      if (!column) { archivedWithoutList = true; column = 'Archive'; }
    }
    const task = {
      title: text(card.name).trim(),
      description: text(card.description),
      column_name: column,
      swimlane_name: DEFAULT_SWIMLANE,
      tags: [],
    };
    // The card's id: what List Sync matches its card by (models/lib/apiSyncSources.js).
    if (cardId) { task.ref = cardId; task.externalId = cardId; }
    if (archived) task.archived = true;
    if (card.isSubscribed === true && selected('people')) task.plankaSubscribed = true;
    const due = isoDate(card.dueDate);
    if (due) task.date_due = due;
    else if (due === undefined) unsupported.push({ path: `${at}/dueDate`, reason: `Planka due date "${text(card.dueDate)}" is not a date` });
    if (due && (card.isDueCompleted === true || card.isDueDateCompleted === true)) task.due_complete = true;
    const created = isoDate(card.createdAt);
    if (created) task.date_creation = created;
    const owner = username(card.creatorUserId);
    if (owner) task.owner_username = owner;
    const assignees = membersOf.get(cardId);
    if (assignees && assignees.length) task.assignees = [...new Set(assignees)];
    for (const label of labelsOf.get(cardId) || []) {
      const name = text(label.name).trim() || text(label.color).trim();
      if (!name || task.tags.some(t => t.name === name)) continue;
      const color = plankaLabelColor(label.color);
      task.tags.push(color ? { name, color } : { name });
    }
    const checklists = checklistsOf.get(cardId);
    if (checklists) task.checklists = checklists;
    const notes = (Array.isArray(comments[cardId]) ? comments[cardId] : [])
      .filter(c => isObject(c) && text(c.text).trim())
      .map(c => {
        const comment = { text: text(c.text) };
        if (/^[A-Za-z0-9_-]{1,64}$/.test(c.id || '')) comment.externalId = `planka:${c.id}`;
        const author = username(c.userId);
        if (author) comment.author = author;
        const name = displayName(c.userId);
        if (name) comment.authorName = name;
        const date = isoDate(c.createdAt);
        if (date) comment.date = date;
        return comment;
      });
    if (notes.length || Array.isArray(comments[cardId])) task.comments = notes;
    // The stopwatch's total seconds are the card's spent time. A running
    // stopwatch (startedAt) counts what it had when the export was made.
    if (card.stopwatch && isObject(card.stopwatch) && Number(card.stopwatch.total) > 0) {
      task.spent_hours = Math.round(Number(card.stopwatch.total) / 36) / 100;
    }
    const values = fieldValuesOf.get(cardId);
    if (values) task.custom_fields = values;
    tasks.push(task);
  }
  if (archivedWithoutList) columns.push('Archive');
  if (trashed) unsupported.push({ path: '/lists/trash', reason: `${trashed} card(s) in the Planka trash are not imported` });

  const byCard = new Map(tasks.map(task => [task.externalId, task]));
  const activities = [];
  if (selected('activities')) {
    if (data.activitiesIncomplete) unsupported.push({ path: '/activities', reason: 'Incomplete Planka activity history' });
    for (const action of array(data.activities).filter(isObject)) {
      const task = byCard.get(id(action.cardId));
      const date = isoDate(action.createdAt);
      if (!task || !date || !/^[A-Za-z0-9_-]{1,64}$/.test(id(action.id))) continue;
      const details = action.data || {};
      const actor = selected('people') && username(action.userId);
      const member = selected('people') && username(details.user?.id);
      activities.push({ id: id(action.id), type: text(action.type), card: task.externalId, date,
        actor, member, list: columnOf.get(id(details.toList?.id || details.list?.id)),
        oldList: columnOf.get(id(details.fromList?.id)), item: id(details.task?.id) });
    }
  }
  if (data.backgroundMissing && selected('attachments')) {
    unsupported.push({ path: '/background', reason: 'Planka background image unavailable' });
  }
  const covers = new Map(cards.map(card => [id(card.id), id(card.coverAttachmentId)]));
  const seen = new Set();
  for (const row of selected('attachments') ? array(included.attachments) : []) {
    const task = byCard.get(id(row.cardId));
    const plankaId = id(row.id);
    if (!task || seen.has(plankaId)) continue;
    const name = text(row.name).trim() || 'attachment';
    const data = row.data || row;
    const link = row.type === 'link';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(plankaId) ||
        (row.type && !['link', 'file'].includes(row.type)) ||
        (link && !/^https?:\/\/[^\s]+$/i.test(text(data.url)))) {
      unsupported.push({ path: '/attachments', reason: name + ': invalid Planka attachment' });
      continue;
    }
    seen.add(plankaId);
    // Keep the display name and the original extension, even after a rename.
    const extension = text(data.url).match(/\.[a-z0-9]{1,12}$/i)?.[0] || '';
    const suffix = link ? '.txt' : extension;
    const file = { plankaId, name: name.toLowerCase().endsWith(suffix.toLowerCase()) ? name : name + suffix };
    if (link) file.link = data.url;
    else {
      if (Number.isSafeInteger(data.size)) file.size = data.size;
      if (data.mimeType) file.type = data.mimeType;
      if (covers.get(task.externalId) === plankaId) file.cover = true;
    }
    (task.attachments ||= []).push(file);
  }
  if (unnamedValues) unsupported.push({ path: '/customFieldValues', reason: `${unnamedValues} Planka custom field value(s) of a field the export does not name are not imported` });
  const skipped = Number(data.commentsSkipped) || 0;
  if (skipped) unsupported.push({ path: '/comments', reason: `the comments of ${skipped} card(s) were not fetched (too many cards)` });

  const project = array(included.projects).find(row => id(board.projectId) && id(row.id) === id(board.projectId));
  const description = [text(project?.name).trim(), text(project?.description).trim()].filter(Boolean).join('\n\n');
  return {
    board: {
      name: text(board.name).trim() || 'Imported Planka board',
      ...(selected('description') && description ? { description } : {}),
      ...(selected('people') && board.isSubscribed === true ? { subscribed: true } : {}),
      ...(typeof board.showCardCounter === 'boolean' ? { showCardCounter: board.showCardCounter } : {}),
      ...(selected('attachments') && typeof data.background === 'string' ? { background: data.background } : {}),
    },
    activities,
    ...(unverifiedNames.size ? { unverifiedNames: [...unverifiedNames] } : {}),
    boardLabels: [...labels.values()].map(label => ({
      name: text(label.name).trim() || text(label.color).trim(),
      color: plankaLabelColor(label.color) || 'black',
    })).filter(label => label.name),
    columns: columns.map(title => ({ title })),
    importStatusIds: Object.fromEntries([...targets].filter(([key, title]) =>
      title && !archiveIds.has(key) && !trashIds.has(key)).map(([key, title]) => [title, key])),
    swimlanes: [{ name: DEFAULT_SWIMLANE }],
    tasks,
    warnings: [],
    unsupported,
  };
}

// Keep task identities for List Sync without changing the file import shape.
export function addPlankaSyncChecklists(planka, tasks) {
  const included = planka?.included;
  if (!Array.isArray(included?.tasks)) return tasks;
  const listsByCard = new Map(tasks.map(task => [task.externalId, []]));
  const lists = new Map();
  const validId = value => /^[A-Za-z0-9_-]{1,64}$/.test(id(value));
  for (const row of array(included.taskLists).filter(isObject).sort(byPosition)) {
    if (!row || !validId(row.id) || !listsByCard.has(id(row.cardId))) continue;
    const externalId = id(row.id);
    if (lists.has(externalId)) continue;
    const list = { externalId, title: text(row.name).trim() || 'Tasks', items: [] };
    lists.set(externalId, list);
    listsByCard.get(id(row.cardId)).push(list);
  }
  const taskIds = new Set();
  for (const row of included.tasks.filter(Boolean).sort(byPosition)) {
    const title = text(row.name).trim();
    if (!validId(row.id) || !title || typeof row.isCompleted !== 'boolean') continue;
    const externalId = id(row.id);
    if (taskIds.has(externalId)) continue;
    let list = lists.get(id(row.taskListId));
    if (!list && row.taskListId == null && listsByCard.has(id(row.cardId))) {
      const cardLists = listsByCard.get(id(row.cardId));
      list = cardLists.find(entry => entry.externalId === 'legacy:tasks');
      if (!list) {
        list = { externalId: 'legacy:tasks', title: 'Tasks', items: [] };
        cardLists.push(list);
      }
    }
    if (!list) continue;
    list.items.push({ externalId, title, isFinished: row.isCompleted });
    taskIds.add(externalId);
  }
  // The documented board response supplies the full arrays in Planka v2.
  // An incomplete or malformed snapshot cannot establish a deletion.
  const sourceLists = array(included.taskLists);
  const knownLists = new Set(sourceLists.filter(Boolean).map(row => id(row.id)));
  const sourceTaskIds = new Set(included.tasks.filter(Boolean).map(row => id(row.id)));
  const complete = Array.isArray(included.taskLists) &&
    knownLists.size === sourceLists.length && sourceLists.every(row => row && validId(row.id) && validId(row.cardId)) &&
    sourceTaskIds.size === included.tasks.length && included.tasks.every(row =>
      row && validId(row.id) && knownLists.has(id(row.taskListId)) &&
      text(row.name).trim() && typeof row.isCompleted === 'boolean');
  return tasks.map(task => ({ ...task, plankaChecklists: listsByCard.get(task.externalId),
    plankaChecklistsComplete: complete }));
}
