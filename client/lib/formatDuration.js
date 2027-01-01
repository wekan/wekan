export function formatDuration(ms, { precise = false } = {}) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (precise) {
    if (ms > 0 && ms < 1000) return `${Math.ceil(ms)}ms`;
    const seconds = Math.round(ms / 100) / 10;
    if (seconds < 60) return `${seconds}s`;
  }
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h) return `${h}h ${m}m`;
  return m ? `${m}m ${sec}s` : `${sec}s`;
}
