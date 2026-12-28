// Earlier hourly jobs saved their actual start time, including scheduler
// latency. At a scheduled tick, ignore only the fractional second of a
// previous run. A first run must still wait the full interval from creation.
export function isHourlyScheduleDue(now, next, previousRun) {
  const tick = now.getTime();
  const due = next.getTime();
  if (tick >= due) return true;
  return Boolean(previousRun) && tick % 1000 === 0 && due - tick < 1000;
}
