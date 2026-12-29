'use strict';

const { DATE_FORMATS } = require('./dateFormatPolicy');
const { maxTimezoneLength } = require('./core/validation.json');

// The browser knows the reader's timezone and local date override. A saved
// language takes precedence over the browser's locale.
function exportPreferences({ query }, user) {
  const language = user?.profile?.language || query?.lang || 'en';
  const timezone = typeof query?.tz === 'string' && query.tz.length <= maxTimezoneLength
    ? query.tz : '';
  const dateFormat = DATE_FORMATS.includes(query?.dateFormat)
    ? query.dateFormat : user?.profile?.dateFormat || DATE_FORMATS[0];
  return { language, timezone, dateFormat };
}

async function exportLocale(req, user, i18n) {
  const options = exportPreferences(req, user);
  try {
    await i18n.loadLanguage(options.language);
  } catch {
    options.language = 'en';
  }
  return options;
}

module.exports = { exportPreferences, exportLocale };
