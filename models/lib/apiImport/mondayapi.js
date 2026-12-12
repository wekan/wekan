import { distinctTaskListTitles } from '../taskListTitles.js';
import { isMondayId } from '../mondayApiFormat.js';
import { assigneeEmailSnapshots, lookupAssigneeContacts } from '../notionSyncMembers.js';

const endpoint = 'https://api.monday.com/v2';
const pageSize = 100;
const maxPages = 200;

async function query({ token }, request, operation, variables) {
  const response = await request(endpoint, {
    method: 'POST', headers: { Authorization: token, 'API-Version': '2026-10' },
    body: { query: operation, variables },
  });
  if (!response?.data || (response.errors !== undefined &&
      (!Array.isArray(response.errors) || response.errors.length))) {
    throw new Error('monday.com did not return a complete API response');
  }
  return response.data;
}

export async function list(credentials, request) {
  const boards = [];
  const seen = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const data = await query(credentials, request,
      'query WeKanBoards($page: Int!, $limit: Int!) { boards(page: $page, limit: $limit, state: active) { id name } }',
      { page, limit: pageSize });
    if (!Array.isArray(data.boards) || data.boards.length > pageSize) throw new Error('Invalid monday.com board page');
    for (const board of data.boards) {
      if (!isMondayId(board?.id) || typeof board.name !== 'string' || seen.has(board.id)) {
        throw new Error('Invalid or repeated monday.com board');
      }
      seen.add(board.id);
      boards.push({ id: board.id, name: board.name });
    }
    if (data.boards.length < pageSize) return boards;
  }
  throw new Error('monday.com board pagination did not finish');
}

const PEOPLE_VALUE = '... on PeopleValue { persons_and_teams { id kind } }';

function mondayPeopleIds(item, columns) {
  if (!Array.isArray(columns) || columns.some(column => typeof column?.id !== 'string' || typeof column.type !== 'string')) {
    return undefined;
  }
  const peopleColumns = columns.filter(column => column.type === 'people');
  if (new Set(peopleColumns.map(column => column.id)).size !== peopleColumns.length) return undefined;
  const values = new Map();
  for (const value of Array.isArray(item.column_values) ? item.column_values : []) {
    if (value) values.set(value.id, values.has(value.id) ? undefined : value.persons_and_teams);
  }
  // An absent People value is incomplete. An empty array confirms no people.
  return peopleColumns.flatMap(column => {
    const entities = values.get(column.id);
    if (!Array.isArray(entities)) return [undefined];
    return entities.filter(entity => !['team', 'agent'].includes(entity?.kind))
      .map(entity => entity?.kind === 'person' && isMondayId(entity.id) ? entity.id : undefined);
  });
}

async function readMondayAssignees(credentials, request, board, items) {
  const assignments = new Map();
  for (const item of items) {
    assignments.set(item.id, mondayPeopleIds(item, board.columns));
    for (const subitem of Array.isArray(item.subitems) ? item.subitems : []) {
      if (subitem?.parent_item?.id === item.id && isMondayId(subitem.id)) {
        assignments.set(subitem.id, mondayPeopleIds(subitem, subitem.board?.columns));
      }
    }
  }
  const ids = [...assignments.values()].flatMap(list => (list || []).filter(isMondayId));
  const users = await lookupAssigneeContacts(ids, async ids => {
    const data = await query(credentials, request,
      'query WeKanAssignees($ids: [ID!]!, $limit: Int!) { users(ids: $ids, limit: $limit) { id email } }',
      { ids, limit: ids.length });
    return data.users;
  });
  return assigneeEmailSnapshots([...assignments.keys()].map(id => ({ id })), 'id',
    item => assignments.get(item.id)?.map(id => users.get(id)));
}

const isGroupId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

function confirmedBoard(boards, id) {
  if (!Array.isArray(boards) || boards.length !== 1 || boards[0]?.id !== id || typeof boards[0].name !== 'string') {
    throw new Error('monday.com did not return the selected board');
  }
  return boards[0];
}

export async function listSyncMondayGroups(credentials, id, request) {
  if (!isMondayId(id)) throw new Error('Choose a monday.com board');
  const { boards } = await query(credentials, request, `query WeKanGroups($ids: [ID!]!) {
    boards(ids: $ids, state: active) { id name groups { id title archived deleted } }
  }`, { ids: [id] });
  const { groups } = confirmedBoard(boards, id);
  if (!Array.isArray(groups) || groups.length > 20000 ||
      groups.some(group => !isGroupId(group?.id) || typeof group.title !== 'string' || !group.title.trim()) ||
      new Set(groups.map(group => group.id)).size !== groups.length) {
    throw new Error('monday.com returned an invalid group catalog');
  }
  const active = groups.filter(group => !group.archived && !group.deleted);
  const titles = distinctTaskListTitles(new Map(active.map(group => [group.id, group.title.trim()])));
  return [...titles].map(([key, name]) => ({ id: id + '/' + key, name }));
}

export async function fetchForSync(credentials, target, request, fields) {
  const [id, groupId, extra] = String(target || '').split('/');
  if (extra !== undefined || (groupId !== undefined && !isGroupId(groupId))) {
    throw new Error('Choose a monday.com board or board/group');
  }
  return fetch(credentials, id, request, fields, { forSync: true, groupId });
}

export async function fetch(credentials, id, request, fields, { forSync = false, groupId } = {}) {
  if (!isMondayId(id)) throw new Error('Choose a monday.com board');
  const people = forSync && fields?.includes('mondayPeople');
  const columns = !fields?.length || fields.some(field =>
    ['description', 'startDate', 'dueDate', 'dueComplete'].includes(field));
  const textValues = columns ? 'text ... on StatusValue { is_done } ... on DateValue { date }' : '';
  const values = columns || people ? `column_values { id ${textValues} ${people ? PEOPLE_VALUE : ''} }` : '';
  const subtasks = forSync || !fields?.length || fields.includes('subtasks');
  const subitemPeople = people ? `board { columns { id type } } column_values { id ${PEOPLE_VALUE} }` : '';
  const itemFields = `id name group { id } created_at ${values}
    ${subtasks ? `subitems { id name created_at parent_item { id } ${subitemPeople} }` : ''}`;
  const pageFields = `items_page(limit: $limit) { cursor items { ${itemFields} } }`;
  const { boards } = await query(credentials, request, `query WeKanBoard($ids: [ID!]!, $limit: Int!${groupId ? ', $group: String!' : ''}) {
    boards(ids: $ids, state: active) { id name groups { id title }
      ${columns || people ? 'columns { id title type }' : ''}
      ${groupId ? `selectedGroups: groups(ids: [$group]) { id archived deleted ${pageFields} }` : pageFields}
    }
  }`, { ids: [id], limit: pageSize, ...(groupId ? { group: groupId } : {}) });
  const { items_page: initial, selectedGroups, ...board } = confirmedBoard(boards, id);
  const selectedGroup = selectedGroups?.[0];
  if (groupId && (selectedGroups?.length !== 1 || selectedGroup?.id !== groupId || selectedGroup.archived || selectedGroup.deleted)) {
    throw new Error('monday.com did not confirm the selected active group');
  }
  const items = [];
  const seen = new Set();
  const cursors = new Set();
  let page = groupId ? selectedGroup.items_page : initial;
  for (let count = 0; count < maxPages; count++) {
    if (!Array.isArray(page?.items) || page.items.length > pageSize) throw new Error('Invalid monday.com item page');
    for (const item of page.items) {
      if (!isMondayId(item?.id) || seen.has(item.id)) throw new Error('Invalid or repeated monday.com item ID');
      seen.add(item.id);
      if (!groupId || item.group?.id === groupId) items.push(item);
    }
    const { cursor } = page;
    if (cursor === null) return { board, items,
      ...(people ? { memberSnapshots: await readMondayAssignees(credentials, request, board, items) } : {}) };
    if (typeof cursor !== 'string' || !cursor || cursor.length > 4096 || cursors.has(cursor) || !page.items.length) {
      throw new Error('Incomplete monday.com item pagination');
    }
    cursors.add(cursor);
    const data = await query(credentials, request, `query WeKanNextItems($cursor: String!, $limit: Int!) {
      next_items_page(cursor: $cursor, limit: $limit) { cursor items { ${itemFields} } }
    }`, { cursor, limit: pageSize });
    page = data.next_items_page;
  }
  throw new Error('monday.com item pagination did not finish');
}
