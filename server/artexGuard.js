import { WebApp } from 'meteor/webapp';

// See the StopARTEX techniques and indicators linked in the Security Report guide.
// Require an identifiable agent token or a compound probe name. A pause,
// "nonexistent", an i-number or a board slug called "artex" alone is ordinary.
const agent = /(?:^|[^a-z0-9])art(?:ex|x)(?:verify|recon|fleet)?(?=$|[^a-z0-9])/i;
const step = /(?:^|\/)art(?:ex|x)[-_.]i[0-9]+(?=$|[-_./])/i;
const probe = /(?:^|\/)zz[-_.]art(?:ex|x)(?=$|[-_./])/i;

function indicator(req) {
  if (agent.test(req.headers['user-agent'] || '')) return 'User-Agent';
  // Decode ASCII escapes even if another segment contains malformed UTF-8.
  // Never inspect query values (search terms, return URLs, tokens).
  const path = req.url.split('?', 1)[0].replace(/%([0-9a-f]{2})/gi,
    (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  if (step.test(path)) return 'ARTEX step';
  if (probe.test(path)) return 'ARTEX probe';
  return '';
}

WebApp.rawHandlers.use((req, res, next) => {
  const source = indicator(req);
  if (!source) return next();

  // Keep the fold key bounded and raw request data out of the report.
  // The logger uses req for the client address and display location.
  try {
    require('/server/lib/securityLog').record({
      key: 'scan.artex', action: 'blocked', source, req,
    });
  } catch (e) { /* A logging failure must not let the request through. */ }
  res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: 'forbidden' }));
  return undefined;
});
