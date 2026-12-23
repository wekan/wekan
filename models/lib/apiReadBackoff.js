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
