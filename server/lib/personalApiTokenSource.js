'use strict';

const { isIP } = require('node:net');
const { locationFromHeaders, hasCoordinates } = require('../../models/lib/geoHeaders');
const { normaliseAddress } = require('../../models/lib/ipAddress');
const { resolveClientKey } = require('./loginAttemptThrottle');

function personalApiTokenSource(req, forwardedCount) {
  const raw = resolveClientKey({ headers: req.headers, socketAddress: req.socket?.remoteAddress, forwardedCount });
  const ip = isIP(raw) ? normaliseAddress(raw) : '';
  const incoming = forwardedCount > 0 ? locationFromHeaders(req.headers) : null;
  const country = /^[A-Z]{2}$/.test(incoming?.country || '') ? incoming.country : '';
  const location = country ? { country } : {};
  if (hasCoordinates(incoming) && Math.abs(incoming.latitude) <= 90 && Math.abs(incoming.longitude) <= 180) {
    location.latitude = incoming.latitude;
    location.longitude = incoming.longitude;
  }
  return { ip, location };
}

module.exports = { personalApiTokenSource };
