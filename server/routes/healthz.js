import { WebApp } from 'meteor/webapp';
import { getRawDb } from '/server/lib/mongoStartup';

let pingInFlight;

WebApp.handlers.get('/healthz', async (req, res) => {
  // Share the ping among concurrent probes, including while the driver waits
  // for server selection. Every response has its own short deadline.
  if (!pingInFlight) {
    pingInFlight = Promise.resolve()
      .then(() => getRawDb().command({ ping: 1 }))
      .then(result => result.ok === 1, () => false)
      .finally(() => { pingInFlight = undefined; });
  }

  let timer;
  const timedOut = new Promise(resolve => {
    timer = setTimeout(() => resolve(false), 2000);
  });
  const healthy = await Promise.race([pingInFlight, timedOut]);
  clearTimeout(timer);
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = healthy ? 200 : 503;
  res.end();
});
