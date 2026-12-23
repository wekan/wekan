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
  }

  control(action) {
    if (action === 'cancel') this.cancelled = true;
    if (action === 'pause') this.paused = true;
    if (action === 'resume' || action === 'retry') this.paused = false;
    if (action === 'pause' || action === 'cancel') this.interrupt?.();
    if (action !== 'status') this.wake?.();
    return { paused: !!this.paused, cancelled: !!this.cancelled, attempt: this.attempt,
      seconds: this.until ? Math.max(0, Math.ceil((this.until - Date.now()) / 1000)) : 0,
      bytes: this.bytes, size: this.size, card: this.card, cards: this.cards, file: this.file };
  }

  wait(ms) {
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.wake = null; resolve(true); }, ms);
      this.wake = () => { clearTimeout(timer); this.wake = null; resolve(false); };
    });
  }

  async checkpoint() {
    while (this.paused && !this.cancelled) {
      // Do not retain an abandoned paused import forever.
      if (await this.wait(30 * 60 * 1000)) this.cancelled = true;
    }
    if (this.cancelled) throw new Meteor.Error('cancelled');
  }

  async retry(error, interrupted = false) {
    if (!interrupted && !this.cancelled) {
      if (!retryable(error)) throw error;
      if (this.attempt >= delays.length) {
        if (!this.interactive) throw error;
        this.paused = true;
      } else {
        const delay = delays[this.attempt++];
        this.until = Date.now() + delay;
        if (!this.paused) await this.wait(delay);
        this.until = 0;
      }
    }
    const reset = this.paused;
    await this.checkpoint();
    if (reset) this.attempt = 0;
  }

  request(send) {
    return async (url, options = {}) => {
      // Always allow session cleanup, even after cancellation.
      const login = options.method === 'POST' && url.endsWith('/api/access-tokens');
      if (options.method && options.method !== 'GET' && !login) return send(url, options);
      this.attempt = 0;
      for (;;) {
        await this.checkpoint();
        const controller = new AbortController();
        // Let login finish so its token can be revoked in the usual finally.
        if (!login) this.interrupt = () => controller.abort();
        try {
          const value = await send(url, { ...options, signal: controller.signal });
          this.attempt = 0;
          if (!login) await this.checkpoint();
          return value;
        } catch (error) {
          this.interrupt = null;
          await this.retry(error, controller.signal.aborted);
        } finally {
          this.interrupt = null;
        }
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
