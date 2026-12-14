const zoneFormats = new Map();
function zoneFormat(timeZone) {
  if (zoneFormats.has(timeZone)) return zoneFormats.get(timeZone);
  const format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
  if (zoneFormats.size < 256) zoneFormats.set(timeZone, format);
  return format;
}

// Resolve an unqualified wall-clock time using all offsets around the day.
// A skipped spring-forward time has no match, while a fall-back time has two.
export function zonedWallTime(raw, timeZone, { resolveTransitions = false } = {}) {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?$/.exec(raw);
  if (!match) return undefined;
  const wall = `${match[1]}:${match[2] || '00'}.${(match[3] || '').padEnd(3, '0').slice(0, 3)}Z`;
  const local = new Date(wall);
  if (!Number.isFinite(local.getTime()) || local.toISOString() !== wall) return undefined;
  const assumed = local.getTime();
  const day = 86400000;
  try {
    const format = zoneFormat(timeZone);
    const offset = instant => {
      const name = format.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value;
      if (name === 'GMT') return 0;
      const value = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(name);
      if (!value) return NaN;
      return (value[1] === '+' ? 1 : -1) * (+value[2] * 3600 + +value[3] * 60 + +(value[4] || 0)) * 1000;
    };
    const before = offset(assumed - 2 * day);
    const after = offset(assumed + 2 * day);
    const offsets = new Set([before, offset(assumed), after]);
    const candidates = [...offsets].map(value => assumed - value)
      .filter(instant => Number.isFinite(instant) && instant + offset(instant) === assumed);
    if (candidates.length === 1) return new Date(candidates[0]).toISOString();
    if (!resolveTransitions) return undefined;
    if (candidates.length > 1) return new Date(Math.min(...candidates)).toISOString();
    // RFC 5545 uses the earlier UTC offset when a clock jumps forward.
    if (after > before && offset(assumed - before) === after && offset(assumed - after) === before) {
      return new Date(assumed - before).toISOString();
    }
    return undefined;
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}
