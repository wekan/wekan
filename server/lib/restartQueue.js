'use strict';

const { randomUUID } = require('node:crypto');

const LEASE = 90000;

// Only server code chooses the handler and the selector. A job is inserted
// before its first side effect. Losing a lease never clears a successor's job.
function restartQueue(rows, handlers, timers, now = Date.now) {
  const expiry = () => new Date(now() + LEASE);
  async function execute(job) {
    const owner = { _id: job._id, worker: job.worker };
    let lost = false;
    async function save(fields = {}) {
      if (lost) throw new Error('lost-claim');
      const result = await rows.updateOne(owner, { $set: { ...fields, until: expiry() } });
      if (!result.matchedCount) {
        lost = true;
        throw new Error('lost-claim');
      }
    }
    const timer = timers.setInterval(() => save().catch(() => { lost = true; }), LEASE / 3);
    try {
      const result = await handlers[job.kind](job, {
        check() { if (lost) throw new Error('lost-claim'); },
        async checkpoint(progress) { await save({ progress }); job.progress = progress; },
      });
      await rows.deleteOne(owner);
      return result;
    } catch (error) {
      // A server failure leaves the row for takeover. A refused operation
      // must not wait until a later permission change and then run silently.
      if (!lost && error?.message !== 'lost-claim' && !/^Mongo(Network|ServerSelection)/.test(error?.name)) {
        await rows.deleteOne(owner);
      }
      throw error;
    } finally {
      timers.clearInterval(timer);
    }
  }
  async function start(kind, key, payload, userId, background = false) {
    const job = { _id: kind + ':' + key, kind, payload, userId, worker: randomUUID(), until: expiry() };
    await rows.insertOne(job);
    if (background) {
      timers.defer(() => execute(job).catch(() => console.warn('[restart] could not finish', kind)));
      return;
    }
    return execute(job);
  }
  async function recover() {
    const due = { kind: { $in: Object.keys(handlers) }, until: { $lte: new Date(now()) } };
    for await (const { _id } of rows.find(due, { projection: { _id: 1 }, limit: 50 })) {
      const worker = randomUUID();
      const claim = await rows.updateOne({ _id, ...due }, { $set: { worker, until: expiry() } });
      if (!claim.matchedCount) continue;
      const job = await rows.findOne({ _id, worker });
      if (job) await execute(job).catch(() => console.warn('[restart] could not finish', job.kind));
    }
  }
  return { start, recover };
}

module.exports = { restartQueue };
