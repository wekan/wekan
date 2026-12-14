import { DOMParser } from '@xmldom/xmldom';
import { createHash } from 'node:crypto';
import { taskToIcs } from '../icalExport.js';
import { plannerPlainDescription } from '../plannerApiFormat.js';

const DAV = 'DAV:';
const CALDAV = 'urn:ietf:params:xml:ns:caldav';

const children = (element, ns, name) => Array.from(element.childNodes || []).filter(node =>
  node.nodeType === 1 && node.namespaceURI === ns && node.localName === name);

export function readCalDavCalendarData(xml, collection) {
  if (typeof xml !== 'string' || /<!DOCTYPE/i.test(xml)) throw new Error('Invalid CalDAV report.');
  const invalidXml = () => { throw new Error('Invalid CalDAV report XML.'); };
  const doc = new DOMParser({ errorHandler: { warning: invalidXml, error: invalidXml, fatalError: invalidXml } })
    .parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root?.namespaceURI !== DAV || root.localName !== 'multistatus' || children(root, DAV, 'error').length) {
    throw new Error('CalDAV did not return a calendar report.');
  }
  const lastSlash = collection.pathname.endsWith('/') ? collection.pathname : collection.pathname + '/';
  const paths = new Set();
  return children(root, DAV, 'response').map(row => {
    const hrefs = children(row, DAV, 'href');
    if (hrefs.length !== 1 || children(row, DAV, 'status').length) {
      throw new Error('CalDAV did not return a complete calendar report.');
    }
    const raw = hrefs[0].textContent;
    const url = new URL(raw, collection);
    const child = url.pathname.slice(lastSlash.length);
    if (url.origin !== collection.origin || url.username || url.password || url.search || url.hash ||
        !url.pathname.startsWith(lastSlash) || !child || child.includes('/') || paths.has(url.pathname)) {
      throw new Error('CalDAV reported a duplicate or out-of-collection item.');
    }
    paths.add(url.pathname);
    const data = children(row, DAV, 'propstat').flatMap(propstat => {
      const status = children(propstat, DAV, 'status');
      if (status.length !== 1 || !/^HTTP\/\d(?:\.\d)? 200(?: |$)/.test(status[0].textContent.trim())) return [];
      return children(propstat, DAV, 'prop').flatMap(prop => children(prop, CALDAV, 'calendar-data'));
    });
    if (data.length !== 1 || Array.from(data[0].childNodes).some(node => node.nodeType === 1)) {
      throw new Error('CalDAV omitted task data from the calendar report.');
    }
    return data[0].textContent;
  });
}

const TASK_REPORT = '<C:calendar-query xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:D="DAV:">' +
  '<D:prop><C:calendar-data/></D:prop><C:filter><C:comp-filter name="VCALENDAR">' +
  '<C:comp-filter name="VTODO"/></C:comp-filter></C:filter></C:calendar-query>';

function collection(credentials) {
  const site = new URL(credentials.url);
  if (!['http:', 'https:'].includes(site.protocol) || site.username || site.password || site.search || site.hash ||
      site.pathname === '/') throw new Error('Enter the URL of a CalDAV task collection.');
  if (site.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname)) {
    throw new Error('Use HTTPS for the CalDAV connection.');
  }
  if (typeof credentials.username !== 'string' || !credentials.username.trim() || /[:\x00-\x1f\x7f]/.test(credentials.username) ||
      typeof credentials.token !== 'string' || !credentials.token) throw new Error('Enter a CalDAV username and password.');
  site.pathname = site.pathname.replace(/\/+$/, '') + '/';
  return site;
}

export async function list(credentials) {
  const site = collection(credentials);
  return [{ id: 'calendar', name: decodeURIComponent(site.pathname.split('/').at(-2)) }];
}

function authHeaders(credentials) {
  const authorization = Buffer.from(credentials.username + ':' + credentials.token, 'utf8').toString('base64');
  return { Authorization: 'Basic ' + authorization };
}

export async function fetch(credentials, id, request) {
  if (id !== 'calendar') throw new Error('Choose the configured CalDAV collection.');
  const site = collection(credentials);
  const response = await request(site.href, { method: 'REPORT', xmlReport: true, binary: true,
    body: TASK_REPORT, headers: { ...authHeaders(credentials), Accept: 'application/xml', Depth: '1' } });
  if (!Buffer.isBuffer(response?.buffer)) throw new Error('CalDAV did not return a calendar report.');
  return { name: decodeURIComponent(site.pathname.split('/').at(-2)),
    calendarData: readCalDavCalendarData(response.buffer.toString('utf8'), site) };
}

export const MAX_CALDAV_EXPORT_CARDS = 100;

export async function createTasks(credentials, id, cards, request, canSend) {
  if (id !== 'calendar') throw new Error('Choose the configured CalDAV collection.');
  if (!cards.length || cards.length > MAX_CALDAV_EXPORT_CARDS) {
    throw new Error('Select between 1 and 100 cards to export to CalDAV.');
  }
  const site = collection(credentials);
  const uids = new Map();
  for (const card of cards) {
    if (typeof card?.cardId !== 'string' || !card.cardId || uids.has(card.cardId) ||
        typeof card.title !== 'string' || !card.title.trim()) throw new Error('Invalid or repeated CalDAV export card.');
    uids.set(card.cardId, 'wekan-' + createHash('sha256').update(card.cardId).digest('hex') + '@wekan');
  }
  const now = new Date();
  const documents = cards.map(card => taskToIcs({ ...card, uid: uids.get(card.cardId),
    description: card.description ? plannerPlainDescription(card.description) : '',
    parentUid: uids.get(card.parentId),
  }, now));
  const created = [];
  const headers = { ...authHeaders(credentials), 'If-None-Match': '*' };
  for (const [index, card] of cards.entries()) {
    const stoppedAt = card.cardId;
    const failure = (status, outcome) => ({ created, stoppedAt, status, outcome, remaining: cards.length - index - 1 });
    if (!await canSend(card.cardId)) return failure(403, 'rejected');
    const uid = uids.get(card.cardId);
    try {
      await request(new URL(uid.replace('@wekan', '') + '.ics', site).href, {
        method: 'PUT', calendarCreate: true, emptyStatus: 201, headers, body: documents[index],
      });
    } catch (error) {
      const status = Number(error?.status) || 0;
      return failure(status, status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown');
    }
    created.push({ cardId: card.cardId, id: uid });
  }
  return { created };
}
