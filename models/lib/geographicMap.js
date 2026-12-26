'use strict';

const DEFAULT_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const MAX_POINTS = 50000;

function validStyle(style) {
  if (style === '') return true;
  if (typeof style !== 'string' || style.length > 2048) return false;
  try {
    const url = new URL(style);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

// GeoJSON, MapLibre and the routing service use longitude first.
function validPoint(point) {
  return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
    Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
}

function boardPoints(cards, lists, lanes, filters = {}) {
  const ranks = rows => new Map(rows.map((item, index) => [item._id, index]));
  const listOrder = ranks(lists);
  const laneOrder = ranks(lanes);
  const selected = cards.filter(card =>
    (!filters.list || card.listId === filters.list) &&
    (!filters.lane || card.swimlaneId === filters.lane) &&
    (!filters.label || card.labelIds?.includes(filters.label)) &&
    (!filters.member || card.members?.includes(filters.member) || card.assignees?.includes(filters.member)));
  selected.sort((a, b) =>
    (laneOrder.get(a.swimlaneId) ?? -1) - (laneOrder.get(b.swimlaneId) ?? -1) ||
    (listOrder.get(a.listId) ?? -1) - (listOrder.get(b.listId) ?? -1) ||
    a.sort - b.sort || a._id.localeCompare(b._id));
  const points = [];
  const unplaced = [];
  const query = (filters.search || '').trim().toLowerCase();
  for (const card of selected) {
    let placed = false;
    for (const location of card.getLocations()) {
      const coordinates = [location.longitude, location.latitude];
      if (!validPoint(coordinates)) continue;
      placed = true;
      const name = [card.title, location.name, location.address].filter(Boolean).join(' · ');
      if (!query || name.toLowerCase().includes(query)) {
        points.push({ name, cardId: card._id, locationId: location._id, coordinates });
      }
    }
    if (!placed && (!query || card.title.toLowerCase().includes(query))) unplaced.push(card);
  }
  return { points, unplaced };
}

function geoData(points, lines) {
  const features = points.map(({ name, coordinates }, index) => ({
    type: 'Feature', properties: { name, index }, geometry: { type: 'Point', coordinates },
  }));
  for (const coordinates of lines) {
    if (coordinates.length >= 2) features.push({
      type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates },
    });
  }
  return { type: 'FeatureCollection', features };
}

// Retain only coordinates and plain waypoint names. Never render imported
// markup, follow links, or evaluate styling properties from a file.
function readOverlay(text, Parser) {
  const points = [];
  const lines = [];
  let count = 0;
  function point(coords) {
    if (++count > MAX_POINTS || !validPoint(coords)) throw new Error('invalid-coordinate');
    return coords.slice(0, 2);
  }
  function line(coords) {
    if (!Array.isArray(coords) || coords.length < 2) throw new Error('invalid-line');
    lines.push(coords.map(point));
  }
  function waypoint(coords, name) {
    points.push({ coordinates: point(coords), name: typeof name === 'string' ? name.slice(0, 256) : '' });
  }
  if (text.trimStart().startsWith('<')) {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('invalid-gpx');
    const doc = new Parser().parseFromString(text, 'application/xml');
    if (doc.documentElement.localName !== 'gpx' || doc.querySelector('parsererror')) throw new Error('invalid-gpx');
    const coords = node => ['lon', 'lat'].map(key => {
      const value = node.getAttribute(key);
      return value?.trim() ? Number(value) : NaN;
    });
    for (const node of doc.querySelectorAll('wpt')) waypoint(coords(node), node.querySelector('name')?.textContent);
    for (const segment of doc.querySelectorAll('trkseg, rte')) {
      line(Array.from(segment.querySelectorAll('trkpt, rtept'), coords));
    }
  } else {
    const root = JSON.parse(text);
    for (const item of root.type === 'FeatureCollection' ? root.features : [root]) {
      const geometry = item.type === 'Feature' ? item.geometry : item;
      if (geometry?.type === 'Point') waypoint(geometry.coordinates, item.properties?.name);
      if (geometry?.type === 'LineString') line(geometry.coordinates);
      if (geometry?.type === 'MultiLineString') geometry.coordinates.forEach(line);
    }
  }
  if (!count) throw new Error('empty-map');
  return { points, lines };
}

function writeGpx(points, lines) {
  const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const attrs = ([lon, lat]) => `lat="${lat}" lon="${lon}"`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="WeKan" xmlns="http://www.topografix.com/GPX/1/1">',
    ...points.map(p => `<wpt ${attrs(p.coordinates)}><name>${escape(p.name)}</name></wpt>`),
    ...lines.map(line => '<trk><trkseg>' + line.map(p => `<trkpt ${attrs(p)}/>`).join('') + '</trkseg></trk>'),
    '</gpx>',
  ].join('\n');
}

module.exports = { DEFAULT_STYLE, validStyle, validPoint, boardPoints, geoData, readOverlay, writeGpx };
