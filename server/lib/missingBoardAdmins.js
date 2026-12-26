'use strict';

const { createHash } = require('node:crypto');

const types = {
  board: { $in: ['board', null, ''] },
  template: { $in: ['template-board', 'template'] },
  templateContainer: { $in: ['template-container', 'templateContainer'] },
};
const eligible = { loginDisabled: { $ne: true }, deletedAt: null };
const projection = { username: 1, 'profile.fullname': 1, 'profile.avatarUrl': 1 };
const person = user => ({
  _id: user._id, username: user.username, name: user.profile?.fullname || user.username || user._id,
  avatar: user.profile?.avatarUrl,
});

async function searchPeople(db, search) {
  if (!search.trim()) return [];
  const pattern = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const results = await db.collection('users').find({ ...eligible,
    $or: [{ username: pattern }, { 'profile.fullname': pattern }] },
  { projection, sort: { username: 1, _id: 1 }, limit: 25 }).toArray();
  return results.map(person);
}

async function* missing(db, type, boardId, search = '') {
  if (!Object.hasOwn(types, type)) throw new Error('invalid-type');
  const query = { archived: { $ne: true }, deletedAt: null, type: types[type] };
  if (boardId) query._id = boardId;
  const cursor = db.collection('boards').find(query, {
    projection: { members: 1, title: 1, type: 1 }, sort: { title: 1, _id: 1 }, allowDiskUse: true,
  });
  const term = search.trim().toLowerCase();
  for await (const board of cursor) {
    if (term && !String(board.title).toLowerCase().includes(term)) continue;
    const active = (Array.isArray(board.members) ? board.members : []).filter(m => m?.isActive === true);
    const ids = active.map(m => m.userId).filter(id => typeof id === 'string');
    const users = ids.length ? await db.collection('users').find({ ...eligible, _id: { $in: ids } }, { projection }).toArray() : [];
    const admins = new Set(active.filter(m => m.isAdmin === true).map(m => m.userId));
    if (!users.some(u => admins.has(u._id))) yield { board, users: users.map(person) };
  }
}

// Bind a bulk confirmation to the exact set shown, across all pages.
async function boardPage(db, type, page, search, pageInfo) {
  const { skip, limit } = pageInfo(Number.MAX_SAFE_INTEGER, page);
  const docs = [];
  const hash = createHash('sha256');
  let total = 0;
  for await (const { board, users } of missing(db, type, null, search)) {
    hash.update(JSON.stringify([board._id]));
    if (total++ >= skip && docs.length < limit) docs.push({ _id: board._id, title: board.title,
      users: users.map(user => ({ ...user, boardId: board._id, title: board.title })) });
  }
  const info = pageInfo(total, page);
  if (info.page < page) return boardPage(db, type, info.page, search, pageInfo);
  return { ...info, docs, digest: hash.digest('hex') };
}

function promoted(members, userId) {
  const list = Array.isArray(members) ? [...members] : [];
  const index = list.findIndex(member => member?.userId === userId);
  const role = { ...list[index], userId, isAdmin: true, isActive: true, isNoComments: false,
    isCommentOnly: false, isWorker: false, isNormalAssignedOnly: false, isCommentAssignedOnly: false,
    isReadOnly: false, isReadAssignedOnly: false };
  delete role.customRoleId;
  if (index < 0) list.push(role);
  else list[index] = role;
  return list;
}

async function assign(db, type, userId, boardId, digest, authorize) {
  const ids = [];
  const hash = createHash('sha256');
  for await (const { board } of missing(db, type, boardId)) {
    ids.push(board._id);
    hash.update(JSON.stringify([board._id]));
  }
  if (!ids.length || (!boardId && hash.digest('hex') !== digest)) return { changed: 0, stale: true };
  let changed = 0;
  for (const id of ids) {
    await authorize();
    if (!await db.collection('users').findOne({ _id: userId, ...eligible }, { projection: { _id: 1 } })) break;
    for await (const { board } of missing(db, type, id)) {
      if (board.members != null && !Array.isArray(board.members)) continue;
      const result = await db.collection('boards').updateOne({ _id: id, type: types[type], deletedAt: null,
        archived: { $ne: true }, members: { $eq: board.members ?? null } },
      { $set: { members: promoted(board.members, userId), modifiedAt: new Date() } });
      changed += result.modifiedCount;
    }
  }
  return { changed, stale: changed !== ids.length };
}

module.exports = { searchPeople, boardPage, assign, promoted };
