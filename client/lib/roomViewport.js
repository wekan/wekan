'use strict';

// Desktop browsing on iPadOS reports a Mac with multitouch.
function roomDeviceClass({ userAgent, platform, maxTouchPoints }) {
  const ipad = /iPad/i.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1 && !/iPhone|iPod/i.test(userAgent));
  return ipad ? 'room-ipad' : '';
}

module.exports = { roomDeviceClass };
