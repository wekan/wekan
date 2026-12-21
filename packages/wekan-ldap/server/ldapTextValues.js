function ldapTextValue(value) {
  if (value === undefined || value === null) return '';
  if (Buffer.isBuffer(value)) return value.toString('utf8').trim();
  if (value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data).toString('utf8').trim();
  }
  return String(value).trim();
}

function ldapTextValues(value) {
  const values = Array.isArray(value) ? value : [value];
  return values.map(ldapTextValue).filter(Boolean);
}

function ldapEmailAddresses(value) {
  const seen = new Set();
  return ldapTextValues(value).filter(address => {
    const normalizedAddress = address.toLowerCase();
    if (seen.has(normalizedAddress)) return false;
    seen.add(normalizedAddress);
    return true;
  });
}

function getLdapAttributeValue(object, property) {
  if (object === null || typeof object !== 'object') return undefined;
  const wanted = String(property).toLowerCase();
  for (const key of Object.keys(object)) {
    if (key.toLowerCase() === wanted) return object[key];
  }
  return undefined;
}

module.exports = {
  ldapTextValue,
  ldapTextValues,
  ldapEmailAddresses,
  getLdapAttributeValue,
};
