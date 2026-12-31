import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { DDP } from 'meteor/ddp';
import { activeUserById } from './activeUser';

const { restartQueue } = require('./restartQueue');
const rows = new Mongo.Collection('restartOperations', { defineMutationMethods: false }).rawCollection();

async function asOwner(job, run) {
  if (!await activeUserById(job.userId, 'restartOperations')) throw new Meteor.Error('not-authorized');
  return DDP._CurrentMethodInvocation.withValue({ userId: job.userId, isSimulation: false, connection: null }, run);
}

const queue = restartQueue(rows, {
  storage: (job, control) => require('/server/attachmentBulkMove').resumeStorage(job, control),
  rss: (job, control) => asOwner(job, () => require('/server/rssFeeds').runFeed(job, control)),
  lane: (job, control) => asOwner(job, () => require('./resumeMove').moveLane(job, control)),
  list: (job, control) => asOwner(job, () => require('./resumeMove').moveList(job, control)),
  recurrence: job => require('/server/cardRecurrenceSchedule').resumeRecurrence(job.payload),
  rule: (job, control) => require('/server/scheduledRules').resumeScheduledRule(job, control),
}, Meteor);

export const startOperation = queue.start;
export const storagePending = () => rows.findOne({ _id: 'storage:bulk' }, { projection: { _id: 1 } });
export async function movingLanes(boardId) {
  return rows.distinct('payload.laneId', { kind: 'lane', 'payload.source': boardId });
}

Meteor.startup(async () => {
  const scan = () => queue.recover().catch(() => console.warn('[restart] recovery scan failed'));
  Meteor.setInterval(scan, 30000);
  Meteor.defer(scan);
  await rows.createIndex({ kind: 1, until: 1 }).catch(() => console.warn('[restart] index unavailable'));
});

// Advance the watermark only after the scan. A crash leaves the previous
// minute available to catch up once-only triggers on the next scan.
export async function scheduledTick(at, scan) {
  const selector = { _id: 'scheduled-rule-clock' };
  const previous = await rows.findOne(selector);
  await scan(previous?.at);
  await rows.updateOne(selector, { $max: { at } }, { upsert: true });
}
