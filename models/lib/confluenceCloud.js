'use strict';

// A pasted space or page link identifies the site, never an API endpoint.
function confluenceOrigin(value) {
  const site = new URL(value);
  if (site.protocol !== 'https:' || site.port || site.username || site.password ||
      !/^[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(site.hostname)) {
    throw new Error('Enter the HTTPS URL of your Confluence Cloud site.');
  }
  return site.origin;
}

const validId = id => typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id);

module.exports = { confluenceOrigin, validId };
