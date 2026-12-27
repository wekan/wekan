import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { ReactiveCache } from '/imports/reactiveCache';
import { canReadBoard } from '/models/lib/boardVisibility';
import { isBoardViewShown } from '/models/lib/boardViewSettings';
import { requireFeature } from '/server/lib/assistGate';
import { isFeatureAvailable } from '/models/lib/instanceFeatures';
import { LIMIT } from '/models/lib/boardRooms';

// Ephemeral, per server process. Never publish workspaces, profile fields,
// or the positions of users who no longer have an active membership.
const rooms = new Map();
const colors = ['#1975ce', '#e05a35', '#208663', '#9150c4', '#d9990d', '#df4387', '#0097ab', '#586779'];
function prune(meeting, now, members) {
  for (const [id, player] of meeting.players) {
    for (const [connection, time] of player.connections) {
      if (now - time > 8000) player.connections.delete(connection);
    }
    if (!player.connections.size || (members && !members.has(id))) meeting.players.delete(id);
  }
  if (!meeting.players.size) meeting.signal = 'green';
  for (const [id, at] of meeting.knocks) {
    if (now - at > 30000 || (id && members && !members.has(id))) meeting.knocks.delete(id);
  }
  if (meeting.signal !== 'red') meeting.knocks.clear();
}

// Check and claim a place synchronously. A rejected arrival must never
// return the room's member list, even via a normal position heartbeat.
function checkDoor(meeting, userId, knock) {
  if (meeting.signal !== 'red' || meeting.players.has(userId)) return;
  if (knock) meeting.knocks.set(userId, Date.now());
  throw new Meteor.Error('room-closed');
}
function activeMembers(board, userId) {
  const members = new Set(board?.members?.filter(m => m.isActive).map(m => m.userId));
  if (!members.has(userId) || board.archived || !canReadBoard(userId, board) ||
      !isBoardViewShown(board, 'board-view-3d', 'private')) return null;
  return members;
}
Meteor.setInterval(() => {
  for (const [id, meeting] of rooms) {
    prune(meeting, Date.now());
    if (!meeting.players.size) rooms.delete(id);
  }
}, 8000);

// Choose and claim the spot in one synchronous turn, after checking access.
// Prefer standing beside someone on their row, then try the rest of the floor.
function arrival(room, userId) {
  const others = Array.from(room, ([id, p]) => id !== userId && p).filter(Boolean);
  if (!others.length) return { x: 0, z: 0 };
  const free = (x, z) => Math.abs(x) <= LIMIT && Math.abs(z) <= LIMIT &&
    others.every(p => Math.hypot(p.x - x, p.z - z) >= 150);
  for (const p of others) {
    for (const dx of [190, -190]) {
      if (free(p.x + dx, p.z)) return { x: p.x + dx, z: p.z };
    }
  }
  for (let z = -LIMIT; z <= LIMIT; z += 85) {
    for (let x = -LIMIT; x <= LIMIT; x += 85) {
      if (free(x, z)) return { x, z };
    }
  }
  throw new Meteor.Error('room-full');
}

Meteor.methods({
  // Return only aggregate attendance, never avatars, positions or speech.
  async roomMeetings(boardIds) {
    check(boardIds, [String]);
    if (!this.userId || boardIds.length > 200) throw new Meteor.Error('not-authorized');
    await requireFeature(this.userId, 'views-3d', 'ddp:roomMeetings');
    const ids = boardIds.filter(id => rooms.has(id));
    if (!ids.length) return [];
    const boards = await ReactiveCache.getBoards({ _id: { $in: ids } }, {
      fields: { members: 1, archived: 1, permission: 1, boardViewSettings: 1 },
    });
    const result = [];
    for (const board of boards) {
      const meeting = rooms.get(board._id);
      const members = activeMembers(board, this.userId);
      if (!meeting || !members) continue;
      prune(meeting, Date.now(), members);
      const count = meeting.players.size;
      if (count) result.push({ boardId: board._id, count, signal: meeting.signal });
    }
    return result;
  },
  // Read-only public visitors have no player and cannot change the light.
  async roomVisitor(boardId, knock) {
    check(boardId, String);
    check(knock, Boolean);
    await requireFeature(this.userId, 'views-3d', 'ddp:roomVisitor');
    if (!this.userId && !isFeatureAvailable(await ReactiveCache.getCurrentSetting(), null, 'views-3d')) {
      throw new Meteor.Error('feature-disabled');
    }
    const board = await ReactiveCache.getBoard(boardId);
    if (!board || board.archived || !canReadBoard(this.userId, board) ||
        board.members?.some(m => m.isActive && m.userId === this.userId) ||
        !isBoardViewShown(board, 'board-view-3d', board.permission === 'public' ? 'public' : 'private')) {
      throw new Meteor.Error('not-authorized');
    }
    const meeting = rooms.get(boardId);
    if (meeting) {
      prune(meeting, Date.now(), new Set(board.members?.filter(m => m.isActive).map(m => m.userId)));
      checkDoor(meeting, null, knock);
    }
  },
  roomLeave(boardId) {
    check(boardId, String);
    if (!this.userId) throw new Meteor.Error('not-authorized');
    const meeting = rooms.get(boardId);
    if (!meeting) return;
    meeting.players.get(this.userId)?.connections.delete(this.connection?.id);
    prune(meeting, Date.now());
    if (!meeting.players.size) rooms.delete(boardId);
  },
  async roomPosition(boardId, x, z, speech) {
    check(boardId, String);
    check(x, Number);
    check(z, Number);
    check(speech, Match.Optional(Match.OneOf({ text: String }, { close: String }, { arrive: Boolean, knock: Match.Optional(Boolean) }, { signal: String })));
    if (speech?.text !== undefined && (!speech.text.trim() || speech.text.length > 280)) {
      throw new Meteor.Error('invalid-message');
    }
    if (!this.userId || ![x, z].every(n => Number.isInteger(n) && Math.abs(n) <= LIMIT)) {
      throw new Meteor.Error('not-authorized');
    }
    await requireFeature(this.userId, 'views-3d', 'ddp:roomPosition');
    const board = await ReactiveCache.getBoard(boardId);
    const members = activeMembers(board, this.userId);
    if (!members) throw new Meteor.Error('not-authorized');
    const meeting = rooms.get(boardId) || { players: new Map(), signal: 'green', knocks: new Map() };
    const room = meeting.players;
    const time = Date.now();
    prune(meeting, time, members);
    if (speech?.signal !== undefined) {
      if (!['red', 'yellow', 'green'].includes(speech.signal)) throw new Meteor.Error('invalid-signal');
      if (!room.get(this.userId)?.connections.has(this.connection?.id)) throw new Meteor.Error('not-authorized');
      meeting.signal = speech.signal;
    }
    checkDoor(meeting, this.userId, speech?.arrive && speech.knock !== false);
    if (meeting.signal !== 'red') meeting.knocks.clear();
    rooms.set(boardId, meeting);
    if (speech?.arrive) ({ x, z } = arrival(room, this.userId));
    let slot = room.get(this.userId)?.slot;
    if (slot === undefined) {
      const used = new Set(Array.from(room.values(), p => p.slot));
      slot = 0;
      while (used.has(slot)) slot++;
    }
    // Ordinary movement preserves the speaker's current bubble. A stale
    // close from another tab must not erase a newer message.
    let bubble = room.get(this.userId)?.bubble;
    if (speech?.text) bubble = { id: Random.id(), text: speech.text.trim() };
    else if (speech?.close === bubble?.id) bubble = undefined;
    const connections = room.get(this.userId)?.connections || new Map();
    connections.set(this.connection?.id, time);
    room.set(this.userId, { slot, x, z, connections, bubble });
    return Array.from(room, ([userId, p]) => ({
      knocks: userId === this.userId && meeting.knocks.size ? [...meeting.knocks.keys()] : undefined,
      userId, signal: meeting.signal, x: p.x, z: p.z, slot: p.slot, bubble: p.bubble,
      color: colors[p.slot] || 'hsl(' + (p.slot * 137.508 % 360) + ',66%,45%)',
    }));
  },
});
DDPRateLimiter.addRule({ type: 'method', name: 'roomPosition', userId: id => !!id }, 50, 10000);

for (const name of ['roomMeetings', 'roomLeave']) {
  DDPRateLimiter.addRule({ type: 'method', name, userId: id => !!id }, 20, 10000);
}
DDPRateLimiter.addRule({ type: 'method', name: 'roomVisitor', connectionId: () => true }, 20, 10000);
