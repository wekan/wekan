// One Trello list through Trello's REST API (models/lib/apiImportServices.js):
// what can be imported or synced is each open list of the member's open
// boards, and fetching one gives its cards, as models/lib/trelloListApiFormat.js
// reads them. A whole board is imported by server/trelloApiImport.js; this is
// for List Sync (models/lib/apiSyncSources.js) and a single list. Plain Node;
// `request` is passed in.
//
// The key and token go only into the Authorization header (Trello's
// documented OAuth form), never into a URL, and only to api.trello.com.
const API = 'https://api.trello.com/1';
export const MAX_TRELLO_LIST_CARDS = 5000;

function headersFor(credentials) {
  const key = credentials && typeof credentials.key === 'string' ? credentials.key.trim() : '';
  const token = credentials && typeof credentials.token === 'string' ? credentials.token.trim() : '';
  if (!key || !token) throw new Error('key and token are required');
  if (/["\\\r\n]/.test(key + token)) throw new Error('key or token has a character Trello does not use');
  return { Authorization: `OAuth oauth_consumer_key="${key}", oauth_token="${token}"`, Accept: 'application/json' };
}

const isId = id => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id);

export async function list(credentials, request) {
  const headers = headersFor(credentials);
  const boards = await request(`${API}/members/me/boards?filter=open&fields=name&lists=open&list_fields=name`,
    { method: 'GET', headers });
  if (!Array.isArray(boards)) throw new Error('Trello did not answer with a list of boards');
  const out = [];
  for (const board of boards) {
    for (const item of (board && Array.isArray(board.lists) ? board.lists : [])) {
      if (item && isId(item.id)) out.push({ id: item.id, name: `${board.name || ''} / ${item.name || ''}` });
    }
  }
  return out;
}

export async function fetch(credentials, id, request) {
  const headers = headersFor(credentials);
  if (!isId(id)) throw new Error('Choose a Trello list');
  const info = await request(`${API}/lists/${id}?fields=name,idBoard`, { method: 'GET', headers });
  // Every card of the list, archived ones too: an archived card is archived in WeKan.
  const cards = await request(`${API}/lists/${id}/cards?filter=all&fields=id,name,desc,due,dueComplete,closed,labels,pos`,
    { method: 'GET', headers });
  if (!info || typeof info !== 'object' || !Array.isArray(cards)) throw new Error('Trello did not answer with the list\'s cards');
  if (cards.length > MAX_TRELLO_LIST_CARDS) throw new Error(`The Trello list has more than ${MAX_TRELLO_LIST_CARDS} cards`);
  return { trello: true, list: { id, name: String(info.name || 'Trello') }, cards };
}
