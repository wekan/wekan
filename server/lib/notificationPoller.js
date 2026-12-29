'use strict';

// #7083: each worker backs off independently. Schedule only after the
// previous scan settles, even if an enqueue wakes a busy worker.
function notificationPoller(timers, scan, onError, { interval = 1000, maxIdle = 30000 } = {}) {
  let timer, delay = interval, woken = false;

  async function run() {
    timer = undefined;
    woken = false;
    let idle = false;
    try {
      idle = !(await scan());
    } catch (error) {
      onError(error);
    } finally {
      delay = idle && !woken ? Math.min(delay * 2, maxIdle) : interval;
      timer = timers.setTimeout(run, delay);
    }
  }

  function wake() {
    woken = true;
    if (timer !== undefined && delay > interval) {
      timers.clearTimeout(timer);
      delay = interval;
      timer = timers.setTimeout(run, interval);
    }
  }

  return { run, wake };
}

module.exports = { notificationPoller };
