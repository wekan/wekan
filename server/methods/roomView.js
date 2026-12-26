import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { ReactiveCache } from '/imports/reactiveCache';
import { canReadBoard } from '/models/lib/boardVisibility';
import { isBoardViewShown } from '/models/lib/boardViewSettings';
import { requireFeature } from '/server/lib/assistGate';
import { LIMIT } from '/models/lib/boardRooms';

// Ephemeral, per server process. Never publish workspaces, profile fields,
// or the positions of users who no longer have an active membership.
const rooms = new Map();
const colors = ['#1975ce', '#e05a35', '#208663', '#9150c4', '#d9990d', '#df4387', '#0097ab', '#586779'];
function prune(room, now) {
  for (const [id, player] of room) if (now - player.time > 8000) room.delete(id);
}
Meteor.setInterval(() => {
  for (const [id, room] of rooms) {
    prune(room, Date.now());
    if (!room.size) rooms.delete(id);
  }
}, 8000);

Meteor.methods({
  async roomPosition(boardId, x, z, speech) {
    check(boardId, String);
    check(x, Number);
    check(z, Number);
    check(speech, Match.Optional(Match.OneOf({ text: String }, { close: String })));
    if (speech?.text !== undefined && (!speech.text.trim() || speech.text.length > 280)) {
      throw new Meteor.Error('invalid-message');
    }
    if (!this.userId || ![x, z].every(n => Number.isInteger(n) && Math.abs(n) <= LIMIT)) {
      throw new Meteor.Error('not-authorized');
    }
    await requireFeature(this.userId, 'views-3d', 'ddp:roomPosition');
    const board = await ReactiveCache.getBoard(boardId);
    const members = new Set(board?.members?.filter(m => m.isActive).map(m => m.userId));
    if (!members.has(this.userId) || board.archived || !canReadBoard(this.userId, board) ||
        !isBoardViewShown(board, 'board-view-3d', 'private')) throw new Meteor.Error('not-authorized');
    const room = rooms.get(boardId) || new Map();
    rooms.set(boardId, room);
    const time = Date.now();
    prune(room, time);
    for (const id of room.keys()) if (!members.has(id)) room.delete(id);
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
    room.set(this.userId, { slot, x, z, time, bubble });
    return Array.from(room, ([userId, p]) => ({
      userId, x: p.x, z: p.z, slot: p.slot, bubble: p.bubble,
      color: colors[p.slot] || 'hsl(' + (p.slot * 137.508 % 360) + ',66%,45%)',
    }));
  },
});
DDPRateLimiter.addRule({ type: 'method', name: 'roomPosition', userId: id => !!id }, 50, 10000);
