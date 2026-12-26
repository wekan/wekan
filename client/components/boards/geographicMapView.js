import { Tracker } from 'meteor/tracker';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Random } from 'meteor/random';
import { ReactiveCache } from '/imports/reactiveCache';
import { TAPi18n } from '/imports/i18n';
import { Utils } from '/client/lib/utils';
import { Filter } from '/client/lib/filter';
import { allowBoardView } from '/client/lib/instanceFeatures';
import Cards from '/models/cards';
import './geographicMapView.jade';
import './geographicMapView.css';

const { DEFAULT_STYLE, validStyle, validPoint, boardPoints, geoData, readOverlay, writeGpx } =
  require('/models/lib/geographicMap');
const settings = () => ReactiveCache.getCurrentSetting() || {};
const options = () => settings().geographicMap || {};
const board = () => Utils.getCurrentBoard();
const enabled = () => board() && board().allowsLocation !== false && allowBoardView('board-view-geographic-map');
const lists = () => ReactiveCache.getLists({ boardId: board()?._id, archived: false }, { sort: { sort: 1 } });
const lanes = () => ReactiveCache.getSwimlanes({ boardId: board()?._id, archived: false }, { sort: { sort: 1 } });
const writableLists = () => enabled() ? lists().filter(list => !list.linkedListId &&
  Utils.currentUserCanInList('write', { listId: list._id })) : [];
const editable = card => card && card.boardId === board()?._id && card.type !== 'cardType-linkedCard' &&
  enabled() && Utils.canModifyCard(card);
const member = () => board()?.members?.some(m => m.userId === Meteor.userId() && m.isActive);
const external = key => enabled() && member() && options()[key] === true;
const tpl = () => Template.instance();
const empty = () => ({ points: [], lines: [] });
const fail = (t, error) => t.status.set(error?.error === 'OPENROUTESERVICE_API_KEY'
  ? error.error : TAPi18n.__('error'));

function openPoint(t, point) {
  if (point.cardId && !t.routeCardId) {
    t.find('.geo-view').classList.remove('is-full');
    Utils.goCardId(point.cardId);
  } else {
    t.renderer?.locate(point.coordinates);
  }
}

async function place(t, coordinates, point) {
  if (!validPoint(coordinates) || !enabled()) return;
  const [longitude, latitude] = coordinates;
  const id = point?.cardId || t.placing.get();
  if (!id) {
    if (writableLists().length) t.position.set(coordinates);
    return;
  }
  const card = ReactiveCache.getCard(id);
  if (!editable(card)) return;
  try {
    if (!point) {
      await card.addLocation({ longitude, latitude });
      t.placing.set(null);
    } else if (point.locationId === 'legacy') {
      await Cards.updateAsync(card._id, { $set: { locationLatitude: latitude, locationLongitude: longitude } });
    } else {
      const location = card.getLocations().find(l => l._id === point.locationId);
      if (location) await card.updateLocation(location._id, { ...location, longitude, latitude });
    }
  } catch (error) {
    fail(t, error);
  }
}

Template.geographicMapView.onCreated(function () {
  this.routeCardId = this.data?.routeCardId;
  this.filters = new ReactiveVar({});
  this.limit = new ReactiveVar(60);
  this.mapRows = new ReactiveVar({ ...empty(), unplaced: [] });
  this.position = new ReactiveVar(null);
  this.placing = new ReactiveVar(null);
  this.busy = new ReactiveVar(false);
  this.status = new ReactiveVar('');
  this.overlay = new ReactiveVar(null);
  this.route = new ReactiveVar(!!this.routeCardId);
  this.calculated = new ReactiveVar(null);
  this.results = new ReactiveVar([]);
  this.sequence = 0;
  this.autorun(() => {
    const b = board();
    if (!b || !enabled()) {
      this.mapRows.set({ ...empty(), unplaced: [] });
      return;
    }
    const selector = this.routeCardId
      ? { boardId: b._id, _id: this.routeCardId }
      : Filter.mongoSelector({
        boardId: b._id, archived: false, type: { $nin: ['template-card', 'cardType-linkedBoard'] },
      });
    const cards = ReactiveCache.getCards(selector);
    const data = boardPoints(cards, lists(), lanes(), this.filters.get());
    const byId = new Map(cards.map(c => [c._id, c]));
    const labels = new Map((b.labels || []).map(l => [l._id, l.color]));
    for (const [index, point] of data.points.entries()) {
      const card = byId.get(point.cardId);
      point.color = labels.get(card.labelIds?.[0]) || card.color;
      point.editable = !this.routeCardId && editable(card);
      point.number = this.routeCardId ? index + 1 : card.cardNumber;
    }
    data.unplaced = this.routeCardId ? [] : data.unplaced.filter(editable);
    this.mapRows.set(data);
  });
  this.autorun(() => {
    const data = this.mapRows.get();
    const overlay = this.overlay.get() || empty();
    const points = data.points.concat(overlay.points);
    const lines = overlay.lines.slice();
    const calculated = this.calculated.get();
    const coords = data.points.map(p => p.coordinates);
    if (this.route.get() && coords.length > 1) {
      lines.push(calculated && external('routing') && calculated.key === JSON.stringify(coords)
        ? calculated.line : coords);
    }
    this.display = { points, lines };
    this.renderer?.update(this.display);
  });
});

Template.geographicMapView.onRendered(function () {
  const activeStyle = new ReactiveVar(null);
  this.autorun(() => {
    const style = options().style;
    activeStyle.set(enabled() ? (validStyle(style) && style || DEFAULT_STYLE) : null);
  });
  this.autorun(() => {
    this.find('.geo-canvas').classList.toggle('is-placing', !!this.placing.get());
  });
  this.autorun(computation => {
    const style = activeStyle.get();
    if (!style) {
      this.status.set(TAPi18n.__('location') + ' · ' + TAPi18n.__('r-rule-disabled'));
      return;
    }
    if (!window.WebGL2RenderingContext) {
      this.status.set(TAPi18n.__('error') + ' · WebGL 2');
      return;
    }
    this.status.set(TAPi18n.__('loading'));
    import('./geographicMapRenderer').then(({ renderMap }) => {
      if (computation.stopped || computation.invalidated || this.view.isDestroyed) return;
      const renderer = renderMap(this.find('.geo-canvas'), style, {
        open: point => openPoint(this, point),
        place: (coords, point) => !this.routeCardId && place(this, coords, point),
        ready: () => this.status.set(''),
        error: () => fail(this),
      });
      this.renderer = renderer;
      renderer.update(this.display);
      computation.onInvalidate(() => {
        renderer.destroy();
        this.renderer = null;
      });
    }).catch(error => fail(this, error));
  });
});

Template.geographicMapView.helpers({
  status() { return tpl().status.get(); },
  filters() {
    const b = board();
    if (!b) return [];
    const members = (b.members || []).filter(m => m.isActive).map(m => {
      const user = ReactiveCache.getUser(m.userId);
      return { _id: m.userId, title: user?.profile?.fullname || user?.username || m.userId };
    });
    return [
      { key: 'list', title: TAPi18n.__('list'), choices: lists() },
      { key: 'lane', title: TAPi18n.__('swimlane'), choices: lanes() },
      { key: 'label', title: TAPi18n.__('labels'), choices: (b.labels || []).map(l => ({ _id: l._id, title: l.name || l.color })) },
      { key: 'member', title: TAPi18n.__('members'), choices: members },
    ];
  },
  pointCount() { return tpl().mapRows.get().points.length; },
  points() { return tpl().mapRows.get().points.slice(0, tpl().limit.get()); },
  more() {
    const { points, unplaced } = tpl().mapRows.get();
    return Math.max(points.length, unplaced.length) > tpl().limit.get();
  },
  unplaced() { return tpl().mapRows.get().unplaced.slice(0, tpl().limit.get()); },
  editing() { return !!tpl().position.get(); },
  placing() { return !!tpl().placing.get(); },
  coordinates() { return tpl().position.get()?.map(n => n.toFixed(5)).reverse().join(', '); },
  writableLists() { return tpl().routeCardId ? [] : writableLists(); }, lanes,
  busy() { return tpl().busy.get(); },
  overlay() { return !!tpl().overlay.get(); },
  showRoute() { return String(tpl().route.get()); },
  canImport() { return !tpl().routeCardId && !settings().disableAllImport; },
  canExport() { return !settings().disableAllExport; },
  externalRouting() { return external('routing'); },
  externalSearch() { return !tpl().routeCardId && external('search'); },
  externalServices() { return external('search') || external('routing'); },
  results() { return tpl().results.get(); },
  cannotRoute() {
    const n = tpl().mapRows.get().points.length;
    return n < 2 || n > 50 || tpl().busy.get();
  },
});

Template.geographicMapView.events({
  'input input.geo-filter, change select.geo-filter'(event, t) {
    const el = event.currentTarget;
    t.filters.set({ ...t.filters.get(), [el.dataset.filter]: el.value });
    t.limit.set(60);
    t.placing.set(null);
  },
  'click .geo-more'(event, t) { t.limit.set(t.limit.get() + 60); },
  'click .geo-open'(event, t) { openPoint(t, this); },
  'click .geo-locate'(event, t) { t.renderer?.locate(this.coordinates); },
  'click .geo-fit'(event, t) { t.renderer?.fit(); },
  'click .geo-full'(event, t) { t.find('.geo-view').classList.toggle('is-full'); },
  'dragstart .geo-place'(event, t) {
    t.dragCard = event.currentTarget.dataset.id;
    event.originalEvent.dataTransfer.setData('text/plain', t.dragCard);
  },
  'dragend .geo-place'(event, t) { t.dragCard = null; },
  'dragover .geo-canvas'(event, t) { if (t.dragCard) event.preventDefault(); },
  'drop .geo-canvas'(event, t) {
    if (!t.dragCard || !t.renderer) return;
    event.preventDefault();
    t.placing.set(t.dragCard);
    t.dragCard = null;
    place(t, t.renderer.at(event.originalEvent));
  },
  'click .geo-place'(event, t) {
    t.position.set(null);
    t.placing.set(event.currentTarget.dataset.id);
  },
  'click .geo-cancel'(event, t) {
    t.placing.set(null);
    t.position.set(null);
  },
  'click .geo-new'(event, t) { t.position.set(t.renderer?.center()); },
  async 'submit .geo-create'(event, t) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const title = fields.title.value.trim();
    const list = writableLists().find(l => l._id === fields.list.value);
    const b = board();
    if (!list || !title || t.busy.get() || !validPoint(t.position.get())) return;
    const [longitude, latitude] = t.position.get();
    const swimlaneId = list.swimlaneId || fields.lane.value || b.getDefaultSwimline()?._id;
    const last = ReactiveCache.getCards({ boardId: b._id, listId: list._id, archived: false },
      { sort: { sort: -1 }, limit: 1 })[0];
    t.busy.set(true);
    try {
      await Cards.insertAsync({
        boardId: b._id, title, listId: list._id, swimlaneId, sort: (last?.sort || 0) + 1,
        type: 'cardType-card', cardNumber: await b.getNextCardNumber(),
        members: [], labelIds: [], customFields: [],
        locations: [{ _id: Random.id(), longitude, latitude }],
      });
      t.position.set(null);
    } catch (error) { fail(t, error); }
    finally { t.busy.set(false); }
  },
  'click .geo-route'(event, t) {
    t.calculated.set(null);
    t.route.set(!t.route.get());
  },
  'click .geo-import'(event, t) { t.find('.geo-file').click(); },
  async 'change .geo-file'(event, t) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || settings().disableAllImport) return;
    try {
      if (file.size > Math.min(5, settings().importMaxMegabytes || 5) * 1024 * 1024) throw new Error('size');
      const overlay = readOverlay(await file.text(), DOMParser);
      if (t.view.isDestroyed || settings().disableAllImport) return;
      t.overlay.set(overlay);
      t.status.set('');
      Tracker.afterFlush(() => t.renderer?.fit());
    } catch (error) { fail(t, error); }
  },
  'click .geo-clear'(event, t) { t.overlay.set(null); },
  'click .geo-export'(event, t) {
    if (!enabled() || settings().disableAllExport) return;
    const { points, lines } = t.display;
    const gpx = t.find('.geo-format').value === 'gpx';
    const file = new Blob([gpx ? writeGpx(points, lines) : JSON.stringify(geoData(points, lines))],
      { type: gpx ? 'application/gpx+xml' : 'application/geo+json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = gpx ? 'map.gpx' : 'map.geojson';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  async 'submit .geo-address'(event, t) {
    event.preventDefault();
    const sequence = ++t.sequence;
    const query = event.currentTarget.querySelector('input').value;
    try {
      const results = await Meteor.callAsync('geographicMap.search', board()._id, query);
      if (sequence !== t.sequence || t.view.isDestroyed) return;
      t.results.set(results);
      t.status.set(results.length ? '' : TAPi18n.__('no-results'));
    } catch (error) { fail(t, error); }
  },
  'click .geo-result'(event, t) { t.renderer?.locate(this.coordinates); },
  async 'click .geo-calculate'(event, t) {
    const coords = t.mapRows.get().points.map(p => p.coordinates);
    t.busy.set(true);
    try {
      const mode = t.find('.geo-mode').value;
      const line = await Meteor.callAsync('geographicMap.route', board()._id, mode, coords);
      t.calculated.set({ key: JSON.stringify(coords), line });
      t.route.set(true);
      t.status.set('');
    } catch (error) { fail(t, error); }
    finally { t.busy.set(false); }
  },
});

// A card route uses the same renderer, with only this card's locations,
// numbered in their saved order. Opening it never changes the board view.
const maySavePosition = card => editable(card) && !card.archived && !ReactiveCache.getCurrentUser()?.isWorker();

Template.cardGeographicTools.onCreated(function () {
  this.showingRoute = new ReactiveVar(false);
  this.locating = new ReactiveVar(false);
  this.status = new ReactiveVar('');
});

Template.cardGeographicTools.helpers({
  maySave() { return maySavePosition(Template.currentData()); },
  locating() { return tpl().locating.get(); },
  status() { return tpl().status.get(); },
  showingRoute() { return tpl().showingRoute.get(); },
  hasRoute() {
    const card = Template.currentData();
    return enabled() && card?.getLocations?.().filter(l => validPoint([l.longitude, l.latitude])).length >= 2;
  },
});

Template.cardGeographicTools.events({
  'click .geo-card-route'(event, t) {
    if (!enabled()) return;
    t.showingRoute.set(true);
    Tracker.afterFlush(() => {
      if (t.view.isDestroyed) return;
      const dialog = t.find('.geo-dialog');
      dialog.addEventListener('close', () => t.showingRoute.set(false), { once: true });
      dialog.showModal();
    });
  },
  'click .geo-close-route'(event, t) { t.find('.geo-dialog').close(); },
  async 'click .geo-save-current'(event, t) {
    const card = Template.currentData();
    if (t.locating.get() || !maySavePosition(card)) return;
    t.locating.set(true);
    t.status.set(TAPi18n.__('loading'));
    try {
      const { coords } = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject,
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
      });
      if (t.view.isDestroyed || t.data?._id !== card._id) return;
      const current = ReactiveCache.getCard(card._id);
      if (!maySavePosition(current) || !validPoint([coords.longitude, coords.latitude])) {
        throw new Error('location');
      }
      await current.addLocation({ latitude: coords.latitude, longitude: coords.longitude });
      t.status.set('');
    } catch (error) {
      t.status.set(TAPi18n.__('geo-current') + ' · ' + TAPi18n.__('error') +
        (error.code === 1 ? ' · ' + TAPi18n.__('r-rule-disabled') : ''));
    } finally {
      t.locating.set(false);
    }
  },
});
