'use strict';

function ldapConnectionUrls(hosts, port, encryption) {
  const scheme = encryption === 'tls' ? 'ldaps' : 'ldap';
  const names = String(hosts || '').split(',').map(host => host.trim()).filter(Boolean);
  return [...new Set(names)].map(host => {
    const address = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    return `${scheme}://${address}:${port}`;
  });
}

async function connectToLdapHost(urls, open, onFailure) {
  let lastError;
  for (const url of urls) {
    try {
      return await open(url, urls.length > 1);
    } catch (error) {
      lastError = error;
      onFailure(url, error);
    }
  }
  throw lastError || new Error('LDAP_HOST is not set');
}

module.exports = { ldapConnectionUrls, connectToLdapHost };
