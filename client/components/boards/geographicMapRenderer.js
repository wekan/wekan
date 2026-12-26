// Loaded only while the geographic board view is open.
import maplibre from 'maplibre-gl';
import { TAPi18n } from '/imports/i18n';
import 'maplibre-gl/dist/maplibre-gl.css';
import { geoData } from '/models/lib/geographicMap';

export function renderMap(container, style, callbacks) {
  const map = new maplibre.Map({
    locale: {
      'GeolocateControl.FindMyLocation': TAPi18n.__('geo-current'),
      'GeolocateControl.LocationNotAvailable': TAPi18n.__('geo-current') + ' · ' + TAPi18n.__('r-rule-disabled'),
    },
    container, style, center: [0, 20], zoom: 1, maxZoom: 20,
    renderWorldCopies: false, attributionControl: { compact: false },
  });
  map.addControl(new maplibre.NavigationControl(), 'top-right');
  // Single fix only. The user's dot is never part of the card or export data.
  const geolocate = new maplibre.GeolocateControl({
    trackUserLocation: false,
    positionOptions: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  });
  geolocate.on('error', () => callbacks.error());
  map.addControl(geolocate, 'top-right');
  const resize = new ResizeObserver(() => map.resize());
  resize.observe(container);
  let data;
  let loaded = false;
  let destroyed = false;
  let fitted = false;
  let revision = 0;
  let source;
  let markers = new Map();

  function fit() {
    const bounds = new maplibre.LngLatBounds();
    for (const point of data.points) bounds.extend(point.coordinates);
    for (const line of data.lines) for (const coord of line) bounds.extend(coord);
    if (bounds.isEmpty()) return;
    fitted = true;
    map.fitBounds(bounds, { padding: Math.min(56, container.clientWidth / 5, container.clientHeight / 5),
      maxZoom: 15, duration: 0 });
  }

  function locate(center) {
    map.easeTo({ center, zoom: Math.max(15, map.getZoom()) });
  }

  async function expand(id, center) {
    const version = revision;
    try {
      const zoom = await source.getClusterExpansionZoom(id);
      if (destroyed || version !== revision) return;
      if (zoom <= map.getMaxZoom()) {
        map.easeTo({ center, zoom });
        return;
      }
      // Several cards may share the exact same location.
      const leaves = await source.getClusterLeaves(id, Infinity, 0);
      if (destroyed || version !== revision) return;
      const menu = document.createElement('div');
      menu.className = 'geo-choices';
      for (const leaf of leaves) {
        const point = data.points[leaf.properties.index];
        const link = document.createElement('button');
        link.type = 'button';
        link.textContent = point.name;
        link.onclick = () => callbacks.open(point);
        menu.appendChild(link);
      }
      new maplibre.Popup().setLngLat(center).setDOMContent(menu).addTo(map);
    } catch {
      if (!destroyed && version === revision) callbacks.error();
    }
  }

  function markerFor({ geometry, properties }) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'geo-pin';
    const point = properties.cluster ? null : data.points[properties.index];
    const marker = new maplibre.Marker({ element, draggable: !!point?.editable, clickTolerance: 4 })
      .setLngLat(geometry.coordinates);
    let dragged = false;
    element.addEventListener('pointerdown', () => { dragged = false; });
    element.addEventListener('click', event => {
      event.stopPropagation();
      if (dragged) return;
      if (point) callbacks.open(point);
      else expand(properties.cluster_id, geometry.coordinates);
    });
    if (point) {
      element.textContent = point.number || '●';
      element.title = point.name;
      element.setAttribute('aria-label', point.name);
      if (/^#[0-9a-f]{6}$/i.test(point.color)) element.style.backgroundColor = point.color;
      else if (point.color && /^[a-z0-9-]+$/.test(point.color)) element.classList.add('card-label-' + point.color);
      marker.on('dragstart', () => { dragged = true; });
      marker.on('dragend', async () => {
        await callbacks.place(marker.getLngLat().wrap().toArray(), point);
        marker.setLngLat(point.coordinates);
      });
    } else {
      element.classList.add('geo-cluster');
      element.textContent = properties.point_count;
    }
    return marker.addTo(map);
  }

  // MapLibre clusters on a worker. Only visible markers become DOM buttons.
  function sync() {
    if (!loaded || !map.isSourceLoaded('wekan-points')) return;
    const visible = new Map();
    const bounds = map.getBounds();
    for (const feature of map.querySourceFeatures('wekan-points')) {
      const p = feature.properties;
      if (p.revision !== revision || !bounds.contains(feature.geometry.coordinates)) continue;
      const key = p.cluster ? 'c' + p.cluster_id : 'p' + p.index;
      if (!visible.has(key)) visible.set(key, markers.get(key) || markerFor(feature));
    }
    for (const [key, marker] of markers) if (!visible.has(key)) marker.remove();
    markers = visible;
  }

  function update(next) {
    data = next;
    if (!loaded) return;
    revision++;
    for (const marker of markers.values()) marker.remove();
    markers.clear();
    const points = geoData(data.points, []);
    for (const feature of points.features) feature.properties.revision = revision;
    source.setData(points);
    map.getSource('wekan-lines').setData(geoData([], data.lines));
    if (!fitted) fit();
  }

  map.on('error', () => { if (!loaded) callbacks.error(); });
  map.on('click', event => {
    if (!event.originalEvent.target.closest('.maplibregl-marker, .maplibregl-popup')) {
      callbacks.place(event.lngLat.wrap().toArray());
    }
  });
  map.on('load', () => {
    if (destroyed) return;
    map.addSource('wekan-lines', { type: 'geojson', data: geoData([], []) });
    map.addLayer({ id: 'wekan-routes', type: 'line', source: 'wekan-lines',
      paint: { 'line-width': 4, 'line-color': '#2064d4', 'line-opacity': 0.85 } });
    map.addSource('wekan-points', {
      type: 'geojson', data: geoData([], []), cluster: true, clusterRadius: 40,
      maxzoom: 21, clusterMaxZoom: 20,
      clusterProperties: { revision: ['max', ['get', 'revision']] },
    });
    source = map.getSource('wekan-points');
    map.addLayer({ id: 'wekan-index', type: 'circle', source: 'wekan-points',
      paint: { 'circle-radius': 1, 'circle-opacity': 0 } });
    loaded = true;
    update(data);
    map.on('moveend', sync);
    map.on('idle', sync);
    map.on('sourcedata', event => { if (event.sourceId === 'wekan-points' && event.isSourceLoaded) sync(); });
    callbacks.ready();
  });

  return {
    fit, locate, update,
    at(event) {
      const box = container.getBoundingClientRect();
      return map.unproject([event.clientX - box.left, event.clientY - box.top]).wrap().toArray();
    },
    center: () => map.getCenter().wrap().toArray(),
    destroy() {
      destroyed = true;
      loaded = false;
      resize.disconnect();
      for (const marker of markers.values()) marker.remove();
      map.remove();
    },
  };
}
