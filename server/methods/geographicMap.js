import { Meteor } from 'meteor/meteor';
import { check } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { ReactiveCache } from '/imports/reactiveCache';
import { boardForCardHelper, featureOnFor } from '/server/lib/assistGate';
import { validPoint } from '/models/lib/geographicMap';

// Never send card text, board identifiers or credentials to a configurable
// URL. Only explicit searches and route requests leave the instance.
async function request(userId, boardId, option, path, body) {
  const board = await boardForCardHelper(userId, boardId, 'location', 'allowsLocation');
  if (!board ||
      !board.members?.some(m => m.userId === userId && m.isActive === true)) throw new Meteor.Error('not-authorized');
  if (!await featureOnFor(userId, 'views-geographic-map')) throw new Meteor.Error('feature-disabled');
  const settings = await ReactiveCache.getCurrentSetting();
  if (settings?.geographicMap?.[option] !== true) throw new Meteor.Error('feature-disabled');
  const key = process.env.OPENROUTESERVICE_API_KEY;
  if (!key) throw new Meteor.Error('OPENROUTESERVICE_API_KEY');
  try {
    const response = await fetch('https://api.openrouteservice.org/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: key, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (response.ok) return (await response.json()).features;
  } catch {
    // Don't reflect provider diagnostics or sensitive request details.
  }
  throw new Meteor.Error('map-service-error');
}

Meteor.methods({
  async 'geographicMap.search'(boardId, query) {
    check(boardId, String);
    check(query, String);
    if (!query.trim() || query.length > 200) throw new Meteor.Error('invalid-query');
    const rows = await request(this.userId, boardId, 'search',
      'geocode/search?size=5&text=' + encodeURIComponent(query.trim()));
    return rows.filter(row => validPoint(row.geometry?.coordinates)).slice(0, 5).map(row => ({
      name: String(row.properties?.label || '').slice(0, 256),
      coordinates: row.geometry.coordinates.slice(0, 2),
    }));
  },

  async 'geographicMap.route'(boardId, mode, coordinates) {
    check(boardId, String);
    check(mode, String);
    check(coordinates, [[Number]]);
    if (!['foot-walking', 'cycling-regular', 'driving-car'].includes(mode) ||
        coordinates.length < 2 || coordinates.length > 50 ||
        !coordinates.every(p => p.length === 2 && validPoint(p))) throw new Meteor.Error('invalid-route');
    const rows = await request(this.userId, boardId, 'routing',
      'v2/directions/' + mode + '/geojson', { coordinates, instructions: false });
    const line = rows[0]?.geometry?.coordinates;
    if (!Array.isArray(line) || line.length < 2 || line.length > 50000 || !line.every(validPoint)) {
      throw new Meteor.Error('invalid-route');
    }
    return line.map(p => p.slice(0, 2));
  },
});

for (const name of ['geographicMap.search', 'geographicMap.route']) {
  DDPRateLimiter.addRule({ type: 'method', name, userId: id => !!id }, 10, 60000);
}
