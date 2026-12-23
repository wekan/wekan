// One control handle per live browser operation. No tokens or source data are
// returned to the browser or written to a job collection.
const operations = new Map();

function cancelled() {
  return Object.assign(new Error('cancelled'), { error: 'cancelled' });
}

class KanboardOperation {
  constructor() {
    this.controller = new AbortController();
    this.waiters = new Set();
    this.retries = new Map();
  }

  status() {
    const [retry] = [...this.retries.values()].sort((a, b) => b.until - a.until);
    return { file: this.file, card: this.card, cards: this.cards, paused: !!this.paused, cancelled: !!this.cancelled, manual: !!this.manual,
      attempt: retry?.attempt || 0, seconds: Math.max(0, Math.ceil(((retry?.until || 0) - Date.now()) / 1000)),
      bytes: this.bytes || 0, size: this.size || 0 };
  }

  control(action) {
    if (action === 'status' || this.cancelled) return this.status();
    if (action === 'cancel') {
      this.cancelled = true;
      this.controller.abort();
    }
    if (action === 'pause') this.paused = true;
    if (action === 'resume' || action === 'retry') this.paused = this.manual = false;
    if (action === 'retry') {
      for (const retry of this.retries.values()) if (!retry.limited) retry.until = 0;
    }
    if (this.paused || this.cancelled) this.interrupt?.();
    clearTimeout(this.expiry);
    if (this.paused && !this.cancelled) this.expiry = setTimeout(() => this.control('cancel'), 600000);
    for (const wake of [...this.waiters]) wake();
    return this.status();
  }

  async checkpoint(retry) {
    while (this.paused || retry?.until > Date.now()) {
      if (this.cancelled) throw cancelled();
      await new Promise(resolve => {
        const wake = () => {
          clearTimeout(timer);
          this.waiters.delete(wake);
          resolve();
        };
        const timer = this.paused ? null : setTimeout(wake, Math.max(1, retry.until - Date.now()));
        this.waiters.add(wake);
      });
    }
    if (this.cancelled) throw cancelled();
  }

  async retry(delay, attempt, manual = false, limited = false) {
    const key = {};
    const until = Date.now() + delay;
    this.retries.set(key, { until, attempt, limited });
    try {
      if (manual) {
        this.manual = true;
        this.control('pause');
      }
      await this.checkpoint(this.retries.get(key));
    } finally {
      this.retries.delete(key);
    }
  }
}

function lookup(userId, id) {
  const operation = operations.get(id);
  return operation && operation.userId === userId ? operation : undefined;
}

async function run(context, id, callback) {
  if (!id) return callback();
  if (!context.userId || !/^[a-zA-Z0-9]{17}$/.test(id) || operations.has(id)) {
    throw new Meteor.Error('invalid-import-format');
  }
  context.unblock?.();
  const operation = new KanboardOperation();
  operation.userId = context.userId;
  operations.set(id, operation);
  try {
    return await callback(operation);
  } catch (error) {
    if (operation.cancelled) throw new Meteor.Error('cancelled');
    throw error;
  } finally {
    operations.delete(id);
    operation.control('cancel');
  }
}

module.exports = { KanboardOperation, lookup, run };
