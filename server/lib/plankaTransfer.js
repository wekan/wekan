// One live import per ID. Only the authenticated owner can control it.
// No credentials, source URLs or file contents are returned to the browser.
const active = new Map();
const delays = [2000, 5000, 10000];
const retryable = error => [408, 502, 503, 504].includes(error?.status) ||
  error?.transient || ['AbortError', 'TimeoutError'].includes(error?.name) ||
  ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_SOCKET',
    'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'ERR_STREAM_PREMATURE_CLOSE']
    .includes(error?.code || error?.cause?.code) || /timed out|deadline exceeded/i.test(error?.message);

class PlankaTransfer {
  constructor(interactive = false) {
    this.interactive = interactive;
    this.attempt = 0;
    this.bytes = 0;
    this.waiters = new Set();
    this.reads = new Set();
  }

  control(action) {
    if (action === 'cancel') this.cancelled = true;
    if (action === 'pause') this.paused = true;
    if (action === 'resume' || action === 'retry') this.paused = false;
    if (action === 'pause' || action === 'cancel') {
      this.interrupt?.();
      for (const read of this.reads) read.controller?.abort();
    }
    if (action !== 'status') for (const wake of this.waiters) wake();
    let attempt = this.attempt, until = this.until || 0;
    for (const read of this.reads) {
      attempt = Math.max(attempt, read.attempt);
      until = Math.max(until, read.until || 0);
    }
    return { paused: !!this.paused, cancelled: !!this.cancelled, attempt,
      seconds: Math.max(0, Math.ceil((until - Date.now()) / 1000)),
      bytes: this.bytes, size: this.size, card: this.card, cards: this.cards, file: this.file };
  }

  wait(ms) {
    return new Promise(resolve => {
      const wake = (expired = false) => {
        clearTimeout(timer);
        this.waiters.delete(wake);
        resolve(expired);
      };
      const timer = setTimeout(() => wake(true), ms);
      this.waiters.add(wake);
    });
  }

  async checkpoint() {
    while (this.paused && !this.cancelled) {
      // Do not retain an abandoned paused import forever.
      if (await this.wait(30 * 60 * 1000)) this.cancelled = true;
    }
    if (this.cancelled) throw new Meteor.Error('cancelled');
  }

  async retry(error, interrupted = false, state = this) {
    if (!interrupted && !this.cancelled) {
      if (!retryable(error)) throw error;
      if (state.attempt >= delays.length) {
        if (!this.interactive) throw error;
        this.paused = true;
      } else {
        const delay = delays[state.attempt++];
        state.until = Date.now() + delay;
        if (!this.paused) await this.wait(delay);
        state.until = 0;
      }
    }
    const reset = this.paused;
    await this.checkpoint();
    if (reset) state.attempt = 0;
  }

  request(send) {
    return async (url, options = {}) => {
      // Always allow session cleanup, even after cancellation.
      const login = options.method === 'POST' && url.endsWith('/api/access-tokens');
      if (options.method && options.method !== 'GET' && !login) return send(url, options);
      // Adapters fetch journals and other details concurrently. Each read
      // needs its own retry budget and every blocked read must wake on resume.
      const state = { attempt: 0 };
      this.reads.add(state);
      try {
        for (;;) {
          await this.checkpoint();
          const controller = new AbortController();
          // Let login finish so its token can be revoked in the usual finally.
          if (!login) state.controller = controller;
          try {
            const value = await send(url, { ...options, signal: controller.signal });
            if (!login) await this.checkpoint();
            return value;
          } catch (error) {
            state.controller = null;
            await this.retry(error, controller.signal.aborted, state);
          }
        }
      } finally {
        this.reads.delete(state);
      }
    };
  }
}

function lookup(userId, id) {
  const job = active.get(id);
  if (!userId || !job || job.userId !== userId) return null;
  return job;
}

async function run(invocation, id, execute) {
  if (!invocation.userId || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{16,64}$/.test(id) || active.has(id)) {
    throw new Meteor.Error('error-notAuthorized');
  }
  invocation.unblock();
  const job = new PlankaTransfer(true);
  job.userId = invocation.userId;
  active.set(id, job);
  try {
    const result = await execute(job);
    await job.checkpoint();
    return result;
  } catch (error) {
    if (job.cancelled) throw new Meteor.Error('cancelled');
    throw error;
  } finally {
    active.delete(id);
  }
}

module.exports = { PlankaTransfer, lookup, run, retryable };
