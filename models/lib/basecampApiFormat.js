// Basecamp, as models/lib/apiImport/basecamp.js fetches it, read into the
// normalized board the generalized importer creates (models/kanboardCreator.js).
//
// One project is one board:
//   each card table   -> a swimlane named after it; its columns (Triage,
//                        ordinary columns, Done, Not now) -> lists, titles kept
//   each card         -> a card: content as plain text, due_on, assignees,
//                        steps as a "Steps" checklist (each with its own due
//                        date and assignee), comments
//   the to-do lists   -> a swimlane "To-dos", each to-do list a list
//   each to-do        -> a card: description, starts_on, due_on, assignees,
//                        comments; a completed to-do is archived
// Basecamp writes rich text as HTML; it is read as plain text.

import { isCalendarDate } from './listSyncIssueDueDates.js';
import importAttachmentAuth from './importAttachmentAuth.js';

const { basecampAttachmentUrl } = importAttachmentAuth;

export const MAX_BASECAMP_TASKS = 20000;
const TODO_SWIMLANE = 'To-dos';
const STEPS_CHECKLIST = 'Steps';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');

function isoDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// Basecamp's rich text (HTML) as plain text: line breaks for <br>, the end of
// a paragraph, block or list item, every other tag dropped, the common
// entities decoded.
export function basecampText(html) {
  let out = text(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|pre)\s*>/gi, '\n');
  // Until nothing changes: removing one tag can splice the text around it
  // into another ("<<b>b>").
  let prev;
  do {
    prev = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== prev);
  return out
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === '#') {
        const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function matchesBasecampStepCounts(card, steps) {
  return (card.subtasks_count === undefined || card.subtasks_count === steps.length) &&
    (card.subtasks_completed_count === undefined ||
      card.subtasks_completed_count === steps.filter(step => step?.completed === true).length);
}

function hasUniqueStepPositions(steps) {
  const positions = steps.map(step => step?.position);
  return positions.every(position => Number.isSafeInteger(position) && position > 0) &&
    new Set(positions).size === positions.length;
}

function basecampCardSteps(card) {
  if (!Array.isArray(card.steps) || !matchesBasecampStepCounts(card, card.steps)) return undefined;
  const steps = card.steps.map((step, index) => {
    const id = text(step?.id);
    const title = typeof step?.title === 'string' && step.title.trim();
    if (!/^[1-9]\d{0,19}$/.test(id) || (typeof step.id === 'number' && !Number.isSafeInteger(step.id)) ||
        !title || typeof step.completed !== 'boolean' || (step.parent && text(step.parent.id) !== text(card.id))) return undefined;
    const due = isCalendarDate(step.due_on) ? isoDate(step.due_on) : step.due_on === null ? null : undefined;
    return { externalId: id, title, sort: index, isFinished: step.completed, ...(due !== undefined ? { dueAt: due } : {}) };
  });
  if (steps.some(step => !step) || new Set(steps.map(step => step.externalId)).size !== steps.length) return undefined;
  if (hasUniqueStepPositions(card.steps)) {
    steps.forEach((step, index) => { step.sort = card.steps[index].position; });
  }
  return steps;
}

function basecampFiles(item, bodyKey, comments, path, unsupported, account) {
  const sources = [{ row: item, body: bodyKey },
    ...(Array.isArray(comments) ? comments.filter(isObject).map(row => ({ row, body: 'content' })) : [])];
  let complete = Array.isArray(comments) && sources.length === comments.length + 1;
  const files = new Map();
  for (const { row, body } of sources) {
    if (!Array.isArray(row[body + '_attachments'])) complete = false;
    for (const key of ['content_attachments', 'description_attachments']) {
      if (!Array.isArray(row[key])) continue;
      for (const attachment of row[key]) {
        const id = text(attachment?.id);
        const validId = /^[1-9]\d{0,19}$/.test(id) &&
          (typeof attachment?.id !== 'number' || Number.isSafeInteger(attachment.id));
        const url = basecampAttachmentUrl(attachment?.download_url, account);
        const name = text(attachment?.filename).trim();
        const size = attachment?.byte_size;
        if (!validId || !url || !name || !Number.isSafeInteger(size) || size <= 0) {
          unsupported.push({ path: `${path}/${key}`, reason: 'Basecamp returned an incomplete file attachment.' });
          if (validId) files.set(id, null);
          complete = false;
          continue;
        }
        const revision = JSON.stringify([name, size, new URL(url).pathname]);
        const prior = files.get(id);
        if (prior === undefined) {
          files.set(id, { externalId: id, url, name, size, path: 'basecamp:' + id, revision });
        } else if (prior && prior.revision !== revision) {
          // A later matching copy cannot resolve contradictory metadata.
          files.set(id, null);
          unsupported.push({ path: `${path}/${key}`, reason: 'Basecamp returned conflicting metadata for an attachment ID.' });
          complete = false;
        }
      }
    }
  }
  return { attachments: [...files.values()].filter(Boolean), complete };
}

function readInput(input) {
  if (typeof input === 'string') {
    try { return JSON.parse(input); } catch (error) { throw new Error('Basecamp data is not valid JSON'); }
  }
  return input;
}

const personName = person => (isObject(person) ? text(person.name).trim() || text(person.email_address).trim() : '');

export function parseBasecampApi(input, fields, { linkedBasecamp = false } = {}) {
  const data = readInput(input);
  if (!isObject(data) || data.basecamp !== true) throw new Error('Basecamp data must be what the Basecamp import fetched');
  if (!isObject(data.project)) throw new Error('Basecamp data has no project');
  const cardTables = data.cardTables === undefined ? [] : data.cardTables;
  const todolists = data.todolists === undefined ? [] : data.todolists;
  if (!Array.isArray(cardTables) || !Array.isArray(todolists)) throw new Error('Basecamp data needs cardTables and todolists arrays');
  const count = cardTables.reduce((sum, table) => sum + (isObject(table) && Array.isArray(table.lists)
    ? table.lists.reduce((n, list) => n + (isObject(list) && Array.isArray(list.cards) ? list.cards.length : 0), 0) : 0), 0)
    + todolists.reduce((sum, list) => sum + (isObject(list) && Array.isArray(list.todos) ? list.todos.length : 0), 0);
  if (count > MAX_BASECAMP_TASKS) throw new Error(`Basecamp project has more than ${MAX_BASECAMP_TASKS} cards and to-dos`);

  const unsupported = [];
  const columns = [];
  const swimlanes = [];
  const swimlaneColumns = {};
  const tasks = [];
  const addLane = (base) => {
    let name = base;
    for (let n = 2; swimlanes.includes(name); n += 1) name = `${base} (${n})`;
    swimlanes.push(name);
    swimlaneColumns[name] = [];
    return name;
  };
  const targets = new Map();
  const addColumn = (lane, base, id, prefix = '') => {
    let title = base;
    const used = linkedBasecamp ? columns : swimlaneColumns[lane];
    for (let n = 2; used.includes(title); n += 1) title = `${base} (${n})`;
    if (linkedBasecamp && (typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,19}$/.test(id)) {
      const key = prefix + id;
      targets.set(key, targets.has(key) ? null : title);
    }
    swimlaneColumns[lane].push(title);
    if (!columns.includes(title)) columns.push(title);
    return title;
  };

  // What a card and a to-do share: people, dates, comments.
  const baseTask = (item, at, column, lane, description, bodyKey) => {
    const task = { title: text(item.title).trim() || 'Untitled', description, column_name: column, swimlane_name: lane, tags: [] };
    if (text(item.id)) task.ref = text(item.id);
    if (linkedBasecamp && typeof item.completed === 'boolean') task.due_complete = item.completed;
    if (data.basecampSync === true && typeof item.completed === 'boolean') task.dueComplete = item.completed;
    if ((typeof item.id !== 'number' || Number.isSafeInteger(item.id)) && /^[1-9]\d{0,19}$/.test(task.ref || '')) {
      task.externalId = task.ref;
    }
    const people = (Array.isArray(item.assignees) ? item.assignees : []).map(personName).filter(Boolean);
    if (people.length) {
      task.owner_name = people[0];
      if (people.length > 1) task.assignees = [...new Set(people.slice(1))];
    }
    for (const [field, target] of [['due_on', 'date_due'], ['starts_on', 'date_started'], ['created_at', 'date_creation']]) {
      const date = isoDate(item[field]);
      if (date) task[target] = date;
      const syncField = field === 'due_on' ? 'dueDate' : field === 'starts_on' ? 'startDate' : undefined;
      if (syncField && (date || item[field] === null)) task[syncField] = date ? date.slice(0, 10) : '';
      if (date === undefined) unsupported.push({ path: `${at}/${field}`, reason: `Basecamp ${field} "${text(item[field])}" is not a date` });
    }
    const comments = (Array.isArray(item.comments) ? item.comments : [])
      .filter(isObject)
      .map(comment => {
        const author = personName(comment.creator);
        const id = text(comment.id);
        const linked = linkedBasecamp && /^[1-9]\d{0,19}$/.test(id) &&
          (typeof comment.id === 'string' || Number.isSafeInteger(comment.id));
        return { ...(linked ? { externalId: 'basecamp:' + id } : {}),
          text: basecampText(comment.content), author, authorName: author, date: isoDate(comment.created_at) || undefined };
      })
      .filter(comment => comment.text);
    if (comments.length) task.comments = comments;
    if (item.commentsUnavailable === true) {
      unsupported.push({ path: `${at}/comments`, reason: 'Basecamp did not provide a complete comment list.' });
    }
    if (data.basecampSync !== true || data.syncBasecampAttachments === true) {
      const forSync = data.syncBasecampAttachments === true;
      const snapshot = basecampFiles(item, bodyKey, forSync ? item.syncComments : item.comments,
        at, unsupported, forSync ? data.basecampAccount : undefined);
      if (snapshot.attachments.length || (forSync && snapshot.complete)) task.attachments = snapshot.attachments;
      if (forSync) {
        task.basecampAttachmentsComplete = snapshot.complete;
        if (!snapshot.complete) unsupported.push({ path: `${at}/attachments`, reason: 'Basecamp did not provide a complete attachment inventory.' });
      }
    }
    if (data.syncBasecampComments === true && Array.isArray(item.syncComments)) {
      const mirrored = item.syncComments.map(comment => {
        const id = text(comment?.id);
        const body = basecampText(comment?.content);
        if (!/^[1-9]\d{0,19}$/.test(id) || (typeof comment.id === 'number' && !Number.isSafeInteger(comment.id)) || !body) return undefined;
        return { externalId: 'basecamp:' + id, text: body, author: text(comment.creator?.name).trim(),
          date: isoDate(comment.created_at) || undefined };
      });
      if (mirrored.every(Boolean) && new Set(mirrored.map(comment => comment.externalId)).size === mirrored.length) {
        task.comments = mirrored;
      } else {
        unsupported.push({ path: `${at}/comments`, reason: 'Basecamp returned comments without complete IDs or text.' });
      }
    } else if (data.syncBasecampComments === true && item.syncCommentsUnavailable === true) {
      unsupported.push({ path: `${at}/comments`, reason: 'Basecamp did not provide a complete comment list.' });
    }
    return task;
  };

  const addSteps = (recording, task, at) => {
    const rawSteps = Array.isArray(recording.steps) ? recording.steps : [];
    const ordered = hasUniqueStepPositions(rawSteps)
      ? [...rawSteps].sort((a, b) => a.position - b.position) : rawSteps;
    const items = ordered.filter(step => isObject(step) && text(step.title).trim())
      // A step's own due date and first assignee are its checklist item's.
      .map(step => {
        const due = isoDate(step.due_on);
        const person = (Array.isArray(step.assignees) ? step.assignees : []).map(personName).find(Boolean);
        return { title: text(step.title).trim(), done: step.completed === true, ...(due ? { due } : {}), ...(person ? { assignee: person } : {}) };
      });
    if (items.length) task.checklists = [{ title: STEPS_CHECKLIST, items }];
    if (data.basecampSync !== true && !matchesBasecampStepCounts(recording, rawSteps)) {
      unsupported.push({ path: `${at}/steps`, reason: 'Basecamp did not provide a complete step list.' });
    }
    if (linkedBasecamp && items.length) {
      const steps = basecampCardSteps(recording);
      if (steps) task.basecampSteps = steps.sort((a, b) => a.sort - b.sort);
    }
    if (data.syncCardSteps === true) {
      const steps = basecampCardSteps(recording);
      if (steps) task.basecampSteps = steps;
      else unsupported.push({ path: `${at}/steps`, reason: 'Basecamp did not provide a complete step list.' });
    }
  };

  cardTables.forEach((table, tableIndex) => {
    const at = `/cardTables/${tableIndex}`;
    if (!isObject(table)) { unsupported.push({ path: at, reason: 'a Basecamp card table that is not an object is not imported' }); return; }
    const lane = addLane(text(table.title).trim() || 'Card Table');
    (Array.isArray(table.lists) ? table.lists : []).forEach((list, listIndex) => {
      const listAt = `${at}/lists/${listIndex}`;
      if (!isObject(list)) { unsupported.push({ path: listAt, reason: 'a Basecamp column that is not an object is not imported' }); return; }
      const column = addColumn(lane, text(list.title).trim() || 'Untitled', list.id);
      (Array.isArray(list.cards) ? list.cards : []).forEach((card, cardIndex) => {
        const cardAt = `${listAt}/cards/${cardIndex}`;
        if (!isObject(card)) { unsupported.push({ path: cardAt, reason: 'a Basecamp card that is not an object is not imported' }); return; }
        const task = baseTask(card, cardAt, column, lane, basecampText(card.content ?? card.description), card.content == null && card.description != null ? 'description' : 'content');
        if (card.completed === true) task.due_complete = true;
        addSteps(card, task, cardAt);
        tasks.push(task);
      });
    });
  });

  if (todolists.length) {
    const lane = addLane(TODO_SWIMLANE);
    todolists.forEach((todolist, listIndex) => {
      const listAt = `/todolists/${listIndex}`;
      if (!isObject(todolist)) { unsupported.push({ path: listAt, reason: 'a Basecamp to-do list that is not an object is not imported' }); return; }
      const column = addColumn(lane, text(todolist.title).trim() || 'To-do list', todolist.id, 'todos/');
      (Array.isArray(todolist.todos) ? todolist.todos : []).forEach((todo, todoIndex) => {
        const todoAt = `${listAt}/todos/${todoIndex}`;
        if (!isObject(todo)) { unsupported.push({ path: todoAt, reason: 'a Basecamp to-do that is not an object is not imported' }); return; }
        // A to-do's name is its `content`; `title` is the same text.
        const task = baseTask({ ...todo, title: text(todo.title).trim() || basecampText(todo.content) }, todoAt, column, lane, basecampText(todo.description), 'description');
        if (data.basecampSync === true) task.basecampTodo = true;
        if (Object.hasOwn(todo, 'steps') || Object.hasOwn(todo, 'subtasks_count')) addSteps(todo, task, todoAt);
        if (todo.completed === true) {
          task.archived = true;
          task.due_complete = true;
        }
        tasks.push(task);
      });
    });
  }

  if (!swimlanes.length) throw new Error('Basecamp project has no card table and no to-do lists to import');
  return {
    board: { name: text(data.project.name).trim() || 'Imported Basecamp project' },
    ...(linkedBasecamp ? { importStatusIds: Object.fromEntries([...targets]
      .filter(([, title]) => title).map(([id, title]) => [title, id])) } : {}),
    columns: columns.map(title => ({ title })),
    swimlanes: swimlanes.map(name => ({ name })),
    swimlane_columns: swimlaneColumns,
    tasks,
    warnings: [],
    unsupported,
  };
}
