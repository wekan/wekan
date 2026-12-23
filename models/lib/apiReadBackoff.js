// Planka 2.3 returns 409 on login throttling, without Retry-After.
// Only repeat authentication and reads. Never replay a sync mutation.
export async function readWithBackoff(send, { plankaLogin = false } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await send();
    } catch (error) {
      if (attempt >= 2 || !(error?.status === 429 || (plankaLogin && error?.status === 409))) throw error;
      const delay = error.retryAfterMs ?? 61000;
      if (delay > 120000) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.max(1000, delay)));
    }
  }
}

// Share the server's cooldown across concurrent project workers, List Sync
// and file transfers. Never replay a mutation, even when it was throttled.
const kanboardCooldowns = new Map();

export function kanboardRetryDelay(headers) {
  const value = headers?.get?.('retry-after')?.trim();
  if (!value) return undefined;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(ms, 0) : undefined;
}

export function kanboardAttempts(endpoint, job, write = false) {
  const origin = new URL(endpoint).origin;
  let attempt = 0;
  const wait = (ms, manual, limited) => job ? job.retry(ms, Math.max(1, attempt), manual, limited)
    : new Promise(resolve => setTimeout(resolve, ms));
  return {
    async before() {
      await job?.checkpoint();
      let until = kanboardCooldowns.get(origin);
      while (until > Date.now()) {
        const delay = until - Date.now();
        if (delay > 120000) throw Object.assign(new Error('Kanboard rate limit'), { status: 429 });
        await wait(delay, false, true);
        const extended = kanboardCooldowns.get(origin);
        if (!extended || extended <= until) break;
        until = extended;
      }
    },
    async failed(error) {
      const rate = error?.status === 429;
      const transient = rate || [408, 502, 503, 504].includes(error?.status) || error?.transient ||
        ['TimeoutError', 'AbortError'].includes(error?.name) ||
        ['ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ERR_STREAM_PREMATURE_CLOSE', 'ETIMEDOUT', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']
          .includes(error?.cause?.code || error?.code) || /timed out/i.test(error?.message);
      if (!transient || job?.cancelled) throw error;
      const delay = Math.max(1000, error.retryAfterMs ?? (rate ? 61000 : 2000 * 2 ** attempt));
      let until;
      if (rate || error.retryAfterMs !== undefined) {
        until = Math.max(kanboardCooldowns.get(origin) || 0, Date.now() + delay);
        kanboardCooldowns.set(origin, until);
        for (const [host, expiry] of kanboardCooldowns) if (expiry <= Date.now()) kanboardCooldowns.delete(host);
      }
      if (write || delay > 120000) throw error;
      const manual = ++attempt > 2;
      if (manual && !job) throw error;
      await wait(until ? Math.max(delay, until - Date.now()) : delay, manual, !!until);
      if (manual) attempt = 0;
      if (until && kanboardCooldowns.get(origin) === until) kanboardCooldowns.delete(origin);
    },
  };
}
